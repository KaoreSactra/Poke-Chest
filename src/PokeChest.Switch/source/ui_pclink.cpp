// PokeChest: "Conectar ao PC". Enquanto esta tela está aberta, o console responde ao app de PC, que mostra o save
// aberto e todos os bancos como lugares na tela de Boxes dele e move Pokémon nos dois sentidos.
//
// Protocolo (versão 1, ver decisoes/2026-12-14-versao-switch.md no vault):
//   descoberta  UDP 8122: "POKECHEST?1" -> {"app","v","name","port"}
//   HTTP 8121   POST /pair   {"code","name"} -> {"token"}
//               GET  /places?t=
//               GET  /place?t=&id=
//               POST /apply?t=  {"id","changes":[{"box","slot","old","new"}]}
//
// Nada se perde: /apply confere que cada espaço ainda tem o que o PC viu, grava no arquivo (ou no save, com
// commit), relê o arquivo e só então responde. O PC apaga a origem dele só depois dessa resposta.
// Tudo roda no laço desta tela, sem thread: o save e os bancos abertos são os da memória.

#include "ui.h"
#include "i18n.h"
#include "gts.h"
#include "json.hpp"

#include <switch.h>
#include <arpa/inet.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>
#include <algorithm>
#include <cstdio>
#include <cstring>

using json = nlohmann::json;

namespace {

constexpr uint16_t LINK_PORT = 8121;
constexpr uint16_t DISCOVERY_PORT = 8122;
constexpr size_t MAX_BODY = 1024 * 1024;   // uma box inteira ida e volta, com folga
constexpr int MAX_TRIES = 5;
const char* const ASK = "POKECHEST?";

const char B64[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

void b64Append(std::string& out, const uint8_t* d, size_t n) {
    for (size_t i = 0; i < n; i += 3) {
        const uint32_t v = (uint32_t(d[i]) << 16) | (i + 1 < n ? uint32_t(d[i + 1]) << 8 : 0) | (i + 2 < n ? d[i + 2] : 0);
        out += B64[(v >> 18) & 63];
        out += B64[(v >> 12) & 63];
        out += i + 1 < n ? B64[(v >> 6) & 63] : '=';
        out += i + 2 < n ? B64[v & 63] : '=';
    }
}

bool b64Decode(const std::string& in, std::vector<uint8_t>& out) {
    out.clear();
    uint32_t v = 0;
    int bits = 0;
    for (char c : in) {
        int x;
        if (c >= 'A' && c <= 'Z') x = c - 'A';
        else if (c >= 'a' && c <= 'z') x = c - 'a' + 26;
        else if (c >= '0' && c <= '9') x = c - '0' + 52;
        else if (c == '+') x = 62;
        else if (c == '/') x = 63;
        else if (c == '=') break;
        else return false;
        v = (v << 6) | static_cast<uint32_t>(x);
        bits += 6;
        if (bits >= 8) { bits -= 8; out.push_back(static_cast<uint8_t>(v >> bits)); }
    }
    return true;
}

std::string randomDigits(int n) {
    std::string s;
    for (int i = 0; i < n; i++) s += static_cast<char>('0' + randomGet64() % 10);
    return s;
}

std::string randomToken() {
    char buf[40];
    std::snprintf(buf, sizeof(buf), "%016lx%016lx", randomGet64(), randomGet64());
    return buf;
}

// O jogo em texto estável para o PC (não o índice do enum, que pode mudar).
const char* gameKey(GameType g) {
    switch (g) {
        case GameType::ZA: return "ZA";
        case GameType::S:  return "SL";
        case GameType::V:  return "VL";
        case GameType::Sw: return "SW";
        case GameType::Sh: return "SH";
        case GameType::BD: return "BD";
        case GameType::SP: return "SP";
        case GameType::LA: return "PLA";
        case GameType::GP: return "GP";
        case GameType::GE: return "GE";
        case GameType::Ru: return "R";
        case GameType::Sa: return "S";
        case GameType::Em: return "E";
        case GameType::LG: case GameType::LG_ES: case GameType::LG_DE: case GameType::LG_IT:
        case GameType::LG_FR: case GameType::LG_JA: return "LG";
        default: return "FR";
    }
}

size_t slotBytes(GameType g) { return static_cast<size_t>(gameInfo(g).bankSlotSize); }

WebServer::Response jsonOut(const json& j, int status = 200) {
    WebServer::Response r;
    r.status = status;
    r.body = j.dump(-1, ' ', false, json::error_handler_t::replace);
    return r;
}

// Leitura de JSON que nunca lança: o build não tem exceções, e o que chega da rede pode ser qualquer coisa.
std::string textOf(const json& j, const char* key) {
    const auto it = j.is_object() ? j.find(key) : j.end();
    return j.is_object() && it != j.end() && it->is_string() ? it->get<std::string>() : std::string();
}
int numberOf(const json& j, const char* key) {
    const auto it = j.is_object() ? j.find(key) : j.end();
    return j.is_object() && it != j.end() && it->is_number_integer() ? static_cast<int>(it->get<int64_t>()) : -1;
}

WebServer::Response fail(int status, const char* error) { return jsonOut({{"error", error}}, status); }

std::string slotB64(const Pokemon& p, size_t n) {
    std::string s;
    if (!p.isEmpty()) b64Append(s, p.data.data(), n);
    return s;
}

// O mesmo endereço que a visão no celular mostra.
std::string consoleIp() {
    u32 ip = 0;
    if (R_FAILED(nifmInitialize(NifmServiceType_User))) return "";
    const Result rc = nifmGetCurrentIpAddress(&ip);
    nifmExit();
    if (R_FAILED(rc) || ip == 0 || (ip & 0xFF) == 127) return "";
    char buf[16];
    std::snprintf(buf, sizeof(buf), "%u.%u.%u.%u", ip & 0xFF, (ip >> 8) & 0xFF, (ip >> 16) & 0xFF, ip >> 24);
    return buf;
}

int openDiscovery() {
    const int fd = socket(AF_INET, SOCK_DGRAM, 0);
    if (fd < 0) return -1;
    const int yes = 1;
    setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes));
    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_ANY);
    addr.sin_port = htons(DISCOVERY_PORT);
    const int flags = fcntl(fd, F_GETFL, 0);
    if (bind(fd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) != 0 || flags < 0
        || fcntl(fd, F_SETFL, flags | O_NONBLOCK) != 0) {
        close(fd);
        return -1;
    }
    return fd;
}

// Responde a quem perguntar na rede.
void answerDiscovery(int fd, const std::string& name, uint16_t port) {
    if (fd < 0) return;
    for (int i = 0; i < 8; i++) {
        char buf[64];
        sockaddr_in from{};
        socklen_t len = sizeof(from);
        const ssize_t n = recvfrom(fd, buf, sizeof(buf) - 1, 0, reinterpret_cast<sockaddr*>(&from), &len);
        if (n <= 0) return;
        buf[n] = '\0';
        if (std::strncmp(buf, ASK, std::strlen(ASK)) != 0) continue;
        const std::string reply = json({{"app", "PokeChest"}, {"v", 1}, {"name", name}, {"port", port}}).dump();
        sendto(fd, reply.data(), reply.size(), 0, reinterpret_cast<sockaddr*>(&from), len);
    }
}

} // namespace

// --- Lugares ------------------------------------------------------------------------------

std::vector<UI::PcLinkPlace> UI::pcLinkPlaces(const PcLinkState& st) {
    std::vector<PcLinkPlace> out;
    if (st.inSession && !isDualBankMode() && save_.isLoaded()) {
        PcLinkPlace p;
        p.id = "save";
        p.game = selectedGame_;
        p.kind = PcLinkPlace::Kind::Save;
        p.name = gameDisplayNameOf(selectedGame_);
        const TrainerInfo ti = save_.getTrainerInfo();
        if (ti.valid) {
            std::string ot;
            for (char16_t c : ti.otName) {
                if (c < 0x80) ot += static_cast<char>(c);
                else if (c < 0x800) { ot += static_cast<char>(0xC0 | (c >> 6)); ot += static_cast<char>(0x80 | (c & 0x3F)); }
                else { ot += static_cast<char>(0xE0 | (c >> 12)); ot += static_cast<char>(0x80 | ((c >> 6) & 0x3F)); ot += static_cast<char>(0x80 | (c & 0x3F)); }
            }
            p.name += " \xc2\xb7 " + ot;
        }
        out.push_back(p);
    }
    for (GameType family : BankManager::FAMILY_GAMES) {
        const std::string folder = bankFolderNameOf(family), dir = basePath_ + "banks/" + folder + "/";
        for (const auto& name : BankManager::bankNames(basePath_, family)) {
            PcLinkPlace p;
            p.id = "bank:" + folder + "/" + name;
            p.name = name;
            p.path = dir + name + ".bin";
            p.game = family;
            if (st.inSession && !activeBankPath_.empty() && p.path == activeBankPath_)
                p.kind = PcLinkPlace::Kind::RightBank;
            else if (st.inSession && isDualBankMode() && !leftBankPath_.empty() && p.path == leftBankPath_)
                p.kind = PcLinkPlace::Kind::LeftBank;
            out.push_back(std::move(p));
        }
    }
    return out;
}

// --- Rotas --------------------------------------------------------------------------------

WebServer::Response UI::pcLinkRoute(PcLinkState& st, const WebServer::Request& r) {
    if (r.path == "/hello")
        return jsonOut({{"app", "PokeChest"}, {"v", 1}, {"paired", !st.token.empty()}});

    if (r.path == "/pair" && r.method == "POST") {
        const json j = json::parse(r.body, nullptr, false);
        const std::string code = textOf(j, "code");
        if (code != st.code) {
            // Um código errado demais vira outro: ninguém fica tentando adivinhar.
            if (++st.tries >= MAX_TRIES) { st.code = randomDigits(6); st.tries = 0; }
            st.redraw = true;
            return fail(403, "wrong-code");
        }
        st.tries = 0;
        st.token = randomToken();
        st.pcName = textOf(j, "name");
        if (st.pcName.empty()) st.pcName = "PC";
        if (st.pcName.size() > 40) st.pcName.resize(40);
        st.redraw = true;
        return jsonOut({{"token", st.token}});
    }

    if (st.token.empty() || r.param("t") != st.token) return fail(403, "unpaired");

    if (r.path == "/places") {
        json list = json::array();
        for (const auto& p : pcLinkPlaces(st)) {
            const Bank* open = p.kind == PcLinkPlace::Kind::RightBank ? &bank_
                             : p.kind == PcLinkPlace::Kind::LeftBank ? &bankLeft_ : nullptr;
            Bank blank;
            blank.setGameType(p.game);
            const bool save = p.kind == PcLinkPlace::Kind::Save;
            list.push_back({{"id", p.id}, {"kind", save ? "save" : "bank"}, {"name", p.name},
                            {"game", gameKey(p.game)}, {"family", bankGroupNameOf(p.game)},
                            {"boxes", save ? save_.boxCount() : open ? open->boxCount() : blank.boxCount()},
                            {"slots", save ? save_.slotsPerBox() : open ? open->slotsPerBox() : blank.slotsPerBox()},
                            {"slotSize", slotBytes(p.game)}});
        }
        return jsonOut(list);
    }

    if (r.path == "/place") {
        const std::string want = r.param("id");
        for (const auto& p : pcLinkPlaces(st)) {
            // O id vem codificado na URL; o PC manda o mesmo texto que recebeu, com %XX.
            std::string id;
            for (size_t i = 0; i < want.size(); i++) {
                if (want[i] == '%' && i + 2 < want.size()) {
                    id += static_cast<char>(std::strtol(want.substr(i + 1, 2).c_str(), nullptr, 16));
                    i += 2;
                } else id += want[i] == '+' ? ' ' : want[i];
            }
            if (p.id != id) continue;

            const size_t n = slotBytes(p.game);
            Bank file;
            const Bank* bank = p.kind == PcLinkPlace::Kind::RightBank ? &bank_
                             : p.kind == PcLinkPlace::Kind::LeftBank ? &bankLeft_ : &file;
            if (p.kind == PcLinkPlace::Kind::File) {
                file.setGameType(p.game);
                if (!file.load(p.path)) return fail(500, "read-failed");
            }
            const bool save = p.kind == PcLinkPlace::Kind::Save;
            const int boxes = save ? save_.boxCount() : bank->boxCount();
            const int slots = save ? save_.slotsPerBox() : bank->slotsPerBox();
            json names = json::array(), filled = json::array();
            for (int b = 0; b < boxes; b++) {
                names.push_back(save ? save_.getBoxName(b) : bank->getBoxName(b));
                for (int s = 0; s < slots; s++) {
                    const Pokemon pk = save ? save_.getBoxSlot(b, s) : bank->getSlot(b, s);
                    if (!pk.isEmpty()) filled.push_back({b, s, slotB64(pk, n)});
                }
            }
            return jsonOut({{"id", p.id}, {"boxes", names}, {"slots", slots}, {"pokemon", filled}});
        }
        return fail(404, "no-such-place");
    }

    if (r.path == "/apply" && r.method == "POST") return pcLinkApply(st, r.body);
    return fail(404, "not-found");
}

WebServer::Response UI::pcLinkApply(PcLinkState& st, const std::string& body) {
    const json j = json::parse(body, nullptr, false);
    if (!j.is_object() || !j.contains("changes") || !j["changes"].is_array()) return fail(400, "bad-request");
    const std::string id = textOf(j, "id");

    for (const auto& p : pcLinkPlaces(st)) {
        if (p.id != id) continue;
        const size_t n = slotBytes(p.game);
        const bool isSave = p.kind == PcLinkPlace::Kind::Save;
        Bank file;
        Bank* bank = p.kind == PcLinkPlace::Kind::RightBank ? &bank_
                   : p.kind == PcLinkPlace::Kind::LeftBank ? &bankLeft_ : &file;
        if (p.kind == PcLinkPlace::Kind::File) {
            file.setGameType(p.game);
            if (!file.load(p.path)) return fail(500, "read-failed");
        }
        const int boxes = isSave ? save_.boxCount() : bank->boxCount();
        const int slots = isSave ? save_.slotsPerBox() : bank->slotsPerBox();
        auto get = [&](int b, int s) { return isSave ? save_.getBoxSlot(b, s) : bank->getSlot(b, s); };

        // Confere tudo antes de mudar qualquer coisa.
        struct Change { int box, slot; Pokemon before, after; bool clear; };
        std::vector<Change> changes;
        for (const auto& c : j["changes"]) {
            if (!c.is_object()) return fail(400, "bad-request");
            Change ch;
            ch.box = numberOf(c, "box");
            ch.slot = numberOf(c, "slot");
            if (ch.box < 0 || ch.box >= boxes || ch.slot < 0 || ch.slot >= slots) return fail(400, "bad-slot");
            ch.before = get(ch.box, ch.slot);
            if (slotB64(ch.before, n) != textOf(c, "old")) return fail(409, "changed");
            const std::string now = textOf(c, "new");
            ch.clear = now.empty();
            if (!ch.clear) {
                std::vector<uint8_t> bytes;
                if (!b64Decode(now, bytes) || bytes.size() != n || n > ch.after.data.size()) return fail(400, "bad-pokemon");
                std::copy(bytes.begin(), bytes.end(), ch.after.data.begin());
                ch.after.gameType_ = p.game;
                if (ch.after.isEmpty()) return fail(400, "bad-pokemon");
            }
            changes.push_back(std::move(ch));
        }
        if (changes.empty()) return jsonOut({{"ok", true}});

        auto put = [&](const Change& c, bool undo) {
            const bool clear = undo ? c.before.isEmpty() : c.clear;
            const Pokemon& pk = undo ? c.before : c.after;
            if (isSave) { if (clear) save_.clearBoxSlot(c.box, c.slot); else save_.setBoxSlot(c.box, c.slot, pk); }
            else        { if (clear) bank->clearSlot(c.box, c.slot);   else bank->setSlot(c.box, c.slot, pk); }
        };
        for (const auto& c : changes) put(c, false);

        // Grava, relê do disco e compara: só assim conta como feito.
        bool ok;
        if (isSave) {
            ok = save_.save(savePath_);
            account_.commitSave();
            if (ok) {
                SaveFile check;
                check.setGameType(p.game);
                ok = check.load(savePath_);
                for (const auto& c : changes)
                    ok = ok && slotB64(check.getBoxSlot(c.box, c.slot), n) == slotB64(save_.getBoxSlot(c.box, c.slot), n);
            }
        } else {
            ok = bank->save(p.path);
            if (ok) {
                Bank check;
                check.setGameType(p.game);
                ok = check.load(p.path);
                for (const auto& c : changes)
                    ok = ok && slotB64(check.getSlot(c.box, c.slot), n) == slotB64(bank->getSlot(c.box, c.slot), n);
            }
        }
        if (!ok) {
            // Desfaz na memória e no arquivo: o PC mantém a origem.
            for (const auto& c : changes) put(c, true);
            if (isSave) { save_.save(savePath_); account_.commitSave(); }
            else bank->save(p.path);
            invalidateAllSlotDisplays();
            return fail(500, "write-failed");
        }
        invalidateAllSlotDisplays();
        st.changes += static_cast<int>(changes.size());
        st.redraw = true;
        return jsonOut({{"ok", true}});
    }
    return fail(404, "no-such-place");
}

// --- A tela ---------------------------------------------------------------------------------

void UI::showPcLink() {
    PcLinkState st;
    st.inSession = screen_ == AppScreen::MainView;

    // O PC grava na hora; as mudanças que ainda estão só na memória iriam junto sem o usuário pedir.
    if (st.inSession && unsavedChanges_) {
        ConfirmStyle cs;
        cs.confirmKey = "pclink_save";
        if (!showConfirmDialog(i18n::get("pclink_save_title"), i18n::get("pclink_save_body"), cs)) return;
        saveBankFiles();
        if (!isDualBankMode() && save_.isLoaded()) {
            save_.save(savePath_);
            account_.commitSave();
        }
    }

    showWorking(i18n::get("pclink_preparing"));
    if (!Gts::startNetwork(basePath_)) {
        showMessageAndWait(i18n::get(StrKey::PhoneFailedTitle), i18n::fmt(StrKey::PhoneFailedBody, Gts::lastError()));
        return;
    }
    const std::string ip = consoleIp();
    if (ip.empty()) {
        showMessageAndWait(i18n::get(StrKey::PhoneNoNetworkTitle), i18n::get(StrKey::PhoneNoNetworkBody));
        return;
    }
    WebServer server;
    if (!server.start(LINK_PORT, [&](const WebServer::Request& r) { return pcLinkRoute(st, r); }, true, MAX_BODY)) {
        showMessageAndWait(i18n::get(StrKey::PhoneFailedTitle), i18n::fmt(StrKey::PhoneFailedBody, server.error()));
        return;
    }
    const int discovery = openDiscovery();   // sem ela, o endereço digitado no PC ainda serve
    const std::string name = selectedProfile_ >= 0 && selectedProfile_ < account_.profileCount()
        ? account_.profiles()[selectedProfile_].nickname : std::string("Switch");
    const std::string address = ip + ":" + std::to_string(server.port());
    st.code = randomDigits(6);

    appletSetMediaPlaybackState(true);   // a tela não apaga nem dorme: a rede cairia no meio
    updateStick(0, 0);
    bool open = true;
    while (open) {
        SDL_Event event;
        while (SDL_PollEvent(&event)) {
            if (event.type == SDL_QUIT) { open = false; break; }
            if (event.type == SDL_CONTROLLERBUTTONDOWN && event.cbutton.button == SDL_CONTROLLER_BUTTON_A)
                open = false;   // B do Switch: encerra
        }
        if (!open) break;
        answerDiscovery(discovery, name, server.port());
        const bool busy = server.tick();
        if (st.redraw) {
            st.redraw = false;
            drawPcLink(st, address);
            SDL_RenderPresent(renderer_);
        }
        SDL_Delay(busy ? 1 : 16);
    }
    server.stop();
    if (discovery >= 0) close(discovery);
    appletSetMediaPlaybackState(false);
    updateStick(0, 0);
    if (st.inSession) unsavedChanges_ = false;   // tudo o que o PC mudou já está gravado
    invalidateAllSlotDisplays();
    markDirty();
}

void UI::drawPcLink(const PcLinkState& st, const std::string& address) {
    drawCurrentScreen();
    drawRect(0, 0, SCREEN_W, SCREEN_H, SDL_Color{T().bg.r, T().bg.g, T().bg.b, 200});
    constexpr int W = 760, H = 460;
    const int x = (SCREEN_W - W) / 2, y = (SCREEN_H - H) / 2, cx = x + W / 2;
    fillRounded(x, y, W, H, 24, T().panelBg);
    strokeRounded(x, y, W, H, 24, 1, T().panelBorder);
    const bool paired = !st.token.empty();

    drawTextCentered(i18n::get("pclink_title"), cx, y + 50, T().text, titleFont(22));
    TTF_Font* fText = uiFont(16);
    if (!paired) {
        drawTextCentered(i18n::get("pclink_step"), cx, y + 92, T().textDim, fText);
        // O código, grande, um algarismo por quadrado.
        TTF_Font* fCode = titleFont(44);
        constexpr int CW = 84, GAP = 12;
        int dx = cx - (CW * 6 + GAP * 5) / 2;
        for (char c : st.code) {
            fillRounded(dx, y + 128, CW, 104, 18, T().buttonBg);
            strokeRounded(dx, y + 128, CW, 104, 18, 1, T().buttonBorder);
            drawTextCentered(std::string(1, c), dx + CW / 2, y + 180, T().accent, fCode);
            dx += CW + GAP;
        }
        drawTextCentered(i18n::fmt("pclink_address", address), cx, y + 270, T().textDim, fText);
        drawTextCentered(i18n::get("pclink_waiting"), cx, y + 320, T().textMuted, fText);
    } else {
        const SDL_Color ok = T().statusOk;
        fillDisc(cx, y + 170, 44, SDL_Color{ok.r, ok.g, ok.b, 40});
        fillDisc(cx, y + 170, 12, ok);
        drawTextCentered(i18n::fmt("pclink_connected", st.pcName), cx, y + 250, T().text, uiFont(22, true));
        drawTextCentered(i18n::get("pclink_connected_body"), cx, y + 288, T().textDim, fText);
        drawTextCentered(i18n::fmt(st.changes == 1 ? "pclink_change_one" : "pclink_changes", std::to_string(st.changes)),
                         cx, y + 326, T().textMuted, fText);
    }
    drawRect(x, y + H - 62, W, 1, T().panelBorder);
    TTF_Font* fHint = uiFont(15, true);
    const std::string stop = i18n::get("pclink_stop");
    const int kw = drawFooterKey(0, -100, "B", true);
    int hx = cx - (kw + 8 + textWidth(stop, fHint)) / 2;
    hx += drawFooterKey(hx, y + H - 31, "B", false) + 8;
    drawText(stop, hx, y + H - 31 - TTF_FontHeight(fHint) / 2, T().text, fHint);
}
