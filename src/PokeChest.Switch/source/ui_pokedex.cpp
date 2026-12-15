// PokeChest: a Pokédex, no desenho da do app de PC (web/src/Dex.tsx, DexPanel.tsx e DexTabs.tsx).
//
// À esquerda, os contadores (vistos, capturados, em posse), os filtros e a grade de cards tingidos pelo
// tipo; à direita, o painel da espécie sob o cursor com as abas Sobre, Atributos, Golpes e Jornada.
// Os dados vêm do pacote gerado no PC (dex_pack.h); vistos e capturados, da Pokédex do save (save_dex.h).
//
// Botões (rótulos do Switch): direcional e analógico esquerdo movem; L/R pulam uma página; ZL/ZR e A trocam
// a aba; analógico direito rola o painel; X troca o filtro de situação, Y o de tipo; + busca; B volta.

#include "ui.h"
#include "assets.h"
#include "ui_util.h"
#include "i18n.h"
#include "species_converter.h"
#include "met_info.h"
#include "form_names.h"
#include "save_dex.h"
#include "bank_manager.h"
#include <switch.h>
#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdio>
#include <cstdlib>

namespace {

// Layout, 1280x720: a grade à esquerda, o painel à direita, o rodapé a partir de UI::FOOTER_Y.
constexpr int DX_X = 32, DX_W = 748;
constexpr int DX_COUNT_Y = 82, DX_COUNT_H = 62;
constexpr int DX_FILTER_Y = 158, DX_FILTER_H = 40;
constexpr int DX_GRID_Y = 214, DX_COLS = 4, DX_ROWS = 3;
constexpr int DX_CARD_W = 176, DX_CARD_H = 138, DX_GAP = 14;
constexpr int DP_X = 800, DP_Y = 82, DP_W = 448, DP_HERO_H = 214;
constexpr int DP_TABS_Y = DP_Y + DP_HERO_H + 12, DP_TABS_H = 38;
constexpr int DP_BODY_Y = DP_TABS_Y + DP_TABS_H + 10, DP_BODY_BOTTOM = 656;
constexpr int DP_SCROLL_STEP = 24;

constexpr int STATUS_FILTERS = 5;
const char* const STATUS_KEYS[STATUS_FILTERS] = {
    "dex_filter_all", "dex_filter_seen", "dex_filter_caught", "dex_filter_owned", "dex_filter_unseen"};
const char* const TAB_KEYS[4] = {"dex_tab_about", "dex_tab_stats", "dex_tab_moves", "dex_tab_journey"};

int baselineTop(TTF_Font* f, int baseline) { return baseline - TTF_FontAscent(f); }

// 17 -> "1,7" (ou "1.7" nos idiomas que usam ponto).
std::string decimal(int tenths) {
    const std::string& lang = i18n::currentLang();
    const bool dot = lang == "en" || lang == "ja" || lang == "ko" || lang.rfind("zh", 0) == 0;
    return std::to_string(tenths / 10) + (dot ? "." : ",") + std::to_string(tenths % 10);
}

std::string lower(std::string s) {
    for (char& c : s) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    return s;
}

// Proporção de fêmeas do byte de gênero (0 só macho, 254 só fêmea, 255 sem gênero), em décimos de %.
int femaleTenths(uint8_t g) {
    switch (g) {
        case 31:  return 125;
        case 63:  return 250;
        case 127: return 500;
        case 191: return 750;
        case 225: return 875;
        default:  return static_cast<int>(std::lround(g * 1000.0 / 254.0));
    }
}

} // namespace

// --- Dados ------------------------------------------------------------------------------

const DexPack::Entry* UI::dexCurrent() const {
    if (dexList_.empty() || dexCursor_ < 0 || dexCursor_ >= (int)dexList_.size()) return nullptr;
    return &dexPack_.entries[dexList_[dexCursor_]];
}

std::string UI::dexEntryName(const DexPack::Entry& e) const {
    std::string name = SpeciesName::get(e.species);
    if (e.form != 0)
        if (const char* form = getFormName(e.species, e.form); form && form[0])
            name += std::string(" (") + form + ")";
    return name;
}

void UI::openPokedex(bool all) {
    showWorking(i18n::get("dex_loading"));
    const std::string family = all ? "national" : DexPack::familyOf(selectedGame_);
    if (!dexPack_.loaded || dexPack_.family != family) {
        if (!DexPack::loadNamed(family, i18n::currentLang(), dexPack_)) {
            showMessageAndWait(i18n::get("dex_missing_title"), i18n::get("dex_missing_body"));
            return;
        }
    }
    dexAll_ = all;
    const size_t n = dexPack_.entries.size();
    if (all) {
        loadAllDexStates();
    } else {

    // Vistos e capturados: a Pokédex do save, quando há save aberto e o jogo é lido.
    dexState_.assign(n, SaveDex::Unseen);
    dexSavesRead_ = 0;
    dexSaveKnown_ = !isDualBankMode() && save_.isLoaded() && SaveDex::supported(selectedGame_);
    for (size_t i = 0; dexSaveKnown_ && i < n; i++) {
        const auto& e = dexPack_.entries[i];
        if (!SaveDex::read(save_, selectedGame_, e.species, e.form, dexState_[i]))
            dexSaveKnown_ = false;
    }

    // Em posse: as boxes do save e todos os bancos desta família (os abertos como estão na memória).
    dexOwned_.assign(n, 0);
    auto mark = [&](const Pokemon& p) {
        if (p.isEmpty() || p.isEgg()) return;
        if (const DexPack::Entry* e = dexPack_.find(p.species(), p.form()))
            dexOwned_[e - dexPack_.entries.data()] = 1;
    };
    auto markBank = [&](const Bank& b) {
        for (int box = 0; box < b.boxCount(); box++)
            for (int slot = 0; slot < maxSlots(); slot++)
                if (!b.isSlotEmpty(box, slot)) mark(b.getSlot(box, slot));
    };
    if (!isDualBankMode() && save_.isLoaded())
        for (int box = 0; box < save_.boxCount(); box++)
            for (int slot = 0; slot < maxSlots(); slot++)
                mark(save_.getBoxSlot(box, slot));
    const std::string dir = basePath_ + "banks/" + bankFolderNameOf(selectedGame_) + "/";
    for (const auto& name : BankManager::bankNames(basePath_, selectedGame_)) {
        if (name == activeBankName_)                        { markBank(bank_); continue; }
        if (isDualBankMode() && name == leftBankName_)      { markBank(bankLeft_); continue; }
        Bank b;
        b.setGameType(selectedGame_);
        if (b.load(dir + name + ".bin")) markBank(b);
    }
    }   // fim da Pokédex de um jogo

    dexCursor_ = dexScroll_ = 0;
    dexTab_ = 0;
    dexDetailScroll_ = 0;
    dexStatusFilter_ = 0;
    dexTypeFilter_ = -1;
    dexQuery_.clear();
    rebuildDexList();
    showDex_ = true;
    markDirty();
}

// Pokédex geral: vistos e capturados somados de todos os saves do perfil (cada um montado, lido e desmontado,
// sem gravar nada); em posse, as boxes desses saves e todos os bancos de todas as famílias.
// Só monta saves quando nenhum está aberto: na escolha de jogo ou no modo de dois bancos.
void UI::loadAllDexStates() {
    const size_t n = dexPack_.entries.size();
    dexState_.assign(n, SaveDex::Unseen);
    dexOwned_.assign(n, 0);
    dexSaveKnown_ = false;
    dexSavesRead_ = 0;

    auto mark = [&](const Pokemon& p) {
        if (p.isEmpty() || p.isEgg()) return;
        if (const DexPack::Entry* e = dexPack_.find(p.species(), p.form()))
            dexOwned_[e - dexPack_.entries.data()] = 1;
    };

    // Na escolha de jogo e no modo de dois bancos nenhum save está montado (trocar de jogo desmonta o anterior,
    // mesmo que ele continue na memória).
    const bool canMount = selectedProfile_ >= 0 && !appletMode_
                          && (screen_ == AppScreen::GameSelector || isDualBankMode());
    if (canMount) {
        for (GameType g : ALL_GAMES) {
            if (!account_.hasSaveData(selectedProfile_, g)) continue;
            showWorking(i18n::fmt("dex_reading_save", gameDisplayNameOf(g)));
            const std::string mount = account_.mountSave(selectedProfile_, g);
            if (mount.empty()) continue;
            SaveFile other;
            other.setGameType(g);
            const bool ok = other.load(mount + saveFileNameOf(g));
            account_.unmountSave();   // o save já está todo na memória
            if (!ok) continue;
            dexSavesRead_++;
            if (SaveDex::supported(g)) {
                for (size_t i = 0; i < n; i++) {
                    const auto& e = dexPack_.entries[i];
                    uint8_t st = SaveDex::Unseen;
                    if (SaveDex::read(other, g, e.species, e.form, st)) {
                        dexSaveKnown_ = true;
                        dexState_[i] = std::max(dexState_[i], st);
                    }
                }
            }
            const int slots = gameInfo(g).slotsPerBox;
            for (int box = 0; box < other.boxCount(); box++)
                for (int slot = 0; slot < slots; slot++)
                    mark(other.getBoxSlot(box, slot));
        }
    }

    // Saves de emulador do perfil (GBA do Tico): arquivos no SD, sem montar nada. Os escondidos ficam de fora.
    if (selectedProfile_ >= 0) {
        if (emuSaves_.empty()) loadEmuSaves();
        for (const auto& emu : emuSaves_) {
            if (emu.hidden) continue;
            showWorking(i18n::fmt("dex_reading_save", emu.name));
            SaveFile other;
            other.setGameType(emu.game);
            if (!other.load(emu.path)) continue;
            dexSavesRead_++;
            for (size_t i = 0; i < n; i++) {
                const auto& e = dexPack_.entries[i];
                uint8_t st = SaveDex::Unseen;
                if (SaveDex::read(other, emu.game, e.species, e.form, st)) {
                    dexSaveKnown_ = true;
                    dexState_[i] = std::max(dexState_[i], st);
                }
            }
            const int slots = gameInfo(emu.game).slotsPerBox;
            for (int box = 0; box < other.boxCount(); box++)
                for (int slot = 0; slot < slots; slot++)
                    mark(other.getBoxSlot(box, slot));
        }
    }

    // Bancos de todas as famílias (uma pasta por família); os abertos agora, como estão na memória.
    showWorking(i18n::get("dex_reading_banks"));
    std::vector<std::string> seenFolders;
    for (GameType g : ALL_GAMES) {
        const std::string folder = bankFolderNameOf(g);
        if (std::find(seenFolders.begin(), seenFolders.end(), folder) != seenFolders.end()) continue;
        seenFolders.push_back(folder);
        const bool openFamily = std::string(bankFolderNameOf(selectedGame_)) == folder;
        const int slots = gameInfo(g).slotsPerBox;
        auto markBank = [&](const Bank& b) {
            for (int box = 0; box < b.boxCount(); box++)
                for (int slot = 0; slot < slots; slot++)
                    if (!b.isSlotEmpty(box, slot)) mark(b.getSlot(box, slot));
        };
        const std::string dir = basePath_ + "banks/" + folder + "/";
        for (const auto& name : BankManager::bankNames(basePath_, g)) {
            if (openFamily && screen_ == AppScreen::MainView) {
                if (name == activeBankName_)                   { markBank(bank_); continue; }
                if (isDualBankMode() && name == leftBankName_) { markBank(bankLeft_); continue; }
            }
            Bank b;
            b.setGameType(g);
            if (b.load(dir + name + ".bin")) markBank(b);
        }
    }
}

void UI::rebuildDexList() {
    const DexPack::Entry* before = dexCurrent();
    dexList_.clear();
    const std::string q = lower(dexQuery_);
    const bool number = !q.empty() && std::all_of(q.begin(), q.end(), [](char c) { return c >= '0' && c <= '9'; });
    for (int i = 0; i < (int)dexPack_.entries.size(); i++) {
        const auto& e = dexPack_.entries[i];
        const uint8_t st = dexState_.empty() ? 0 : dexState_[i];
        switch (dexStatusFilter_) {
            case 1: if (st < SaveDex::Seen) continue; break;
            case 2: if (st < SaveDex::Caught) continue; break;
            case 3: if (!dexOwned_[i]) continue; break;
            case 4: if (st != SaveDex::Unseen) continue; break;
            default: break;
        }
        if (dexTypeFilter_ >= 0 && e.type1 != dexTypeFilter_ && e.type2 != dexTypeFilter_) continue;
        if (!q.empty()) {
            if (number) { if (e.species != std::atoi(q.c_str())) continue; }
            else if (lower(dexEntryName(e)).find(q) == std::string::npos) continue;
        }
        dexList_.push_back(i);
    }
    // O cursor fica na mesma espécie quando ela continua na lista.
    dexCursor_ = 0;
    if (before)
        for (int k = 0; k < (int)dexList_.size(); k++)
            if (&dexPack_.entries[dexList_[k]] == before) { dexCursor_ = k; break; }
    dexScroll_ = std::max(0, dexCursor_ / DX_COLS - (DX_ROWS - 1));
    if (dexCurrent() != before) dexDetailScroll_ = 0;
}

// --- Entrada ----------------------------------------------------------------------------

void UI::moveDexCursor(int dx, int dy) {
    const int n = static_cast<int>(dexList_.size());
    if (n == 0) return;
    const int next = std::clamp(dexCursor_ + dx + dy * DX_COLS, 0, n - 1);
    if (next == dexCursor_) return;
    dexCursor_ = next;
    dexDetailScroll_ = 0;
    const int row = dexCursor_ / DX_COLS;
    if (row < dexScroll_) dexScroll_ = row;
    if (row >= dexScroll_ + DX_ROWS) dexScroll_ = row - DX_ROWS + 1;
}

void UI::stepDexFilter(bool type, int dir) {
    if (type) {
        dexTypeFilter_ += dir;
        if (dexTypeFilter_ > 17) dexTypeFilter_ = -1;
        if (dexTypeFilter_ < -1) dexTypeFilter_ = 17;
    } else {
        // Sem a Pokédex do save, só "todos" e "em posse" fazem sentido.
        do {
            dexStatusFilter_ = (dexStatusFilter_ + dir + STATUS_FILTERS) % STATUS_FILTERS;
        } while (!dexSaveKnown_ && dexStatusFilter_ != 0 && dexStatusFilter_ != 3);
    }
    rebuildDexList();
}

void UI::promptDexSearch() {
    SwkbdConfig kbd;
    if (R_FAILED(swkbdCreate(&kbd, 0))) return;
    swkbdConfigMakePresetDefault(&kbd);
    swkbdConfigSetStringLenMax(&kbd, 24);
    swkbdConfigSetHeaderText(&kbd, i18n::get("dex_search_header").c_str());
    if (!dexQuery_.empty()) swkbdConfigSetInitialText(&kbd, dexQuery_.c_str());
    char result[64] = {};
    const Result rc = swkbdShow(&kbd, result, sizeof(result));
    swkbdClose(&kbd);
    if (R_SUCCEEDED(rc)) {   // confirmar vazio limpa a busca
        dexQuery_ = result;
        rebuildDexList();
    }
}

void UI::handleDexInput(const SDL_Event& event) {
    if (event.type == SDL_CONTROLLERAXISMOTION) {
        const auto axis = event.caxis.axis;
        if (axis == SDL_CONTROLLER_AXIS_LEFTX || axis == SDL_CONTROLLER_AXIS_LEFTY) {
            updateStick(SDL_GameControllerGetAxis(pad_, SDL_CONTROLLER_AXIS_LEFTX),
                        SDL_GameControllerGetAxis(pad_, SDL_CONTROLLER_AXIS_LEFTY));
        } else if (axis == SDL_CONTROLLER_AXIS_RIGHTY) {
            const int v = event.caxis.value;
            dexScrollDir_ = v > STICK_DEADZONE ? 1 : v < -STICK_DEADZONE ? -1 : 0;
        } else if (axis == SDL_CONTROLLER_AXIS_TRIGGERLEFT || axis == SDL_CONTROLLER_AXIS_TRIGGERRIGHT) {
            const bool left = axis == SDL_CONTROLLER_AXIS_TRIGGERLEFT;
            const bool pressed = event.caxis.value > TRIGGER_DEADZONE;
            bool& was = left ? zlPressed_ : zrPressed_;
            if (pressed && !was) {
                dexTab_ = (dexTab_ + (left ? 3 : 1)) % 4;
                dexDetailScroll_ = 0;
                markDirty();
            }
            was = pressed;
        }
        return;
    }
    if (event.type != SDL_CONTROLLERBUTTONDOWN) return;

    // SDL nomeia os botões pela posição do Xbox: A é o B do Switch, X é o Y, e assim por diante.
    switch (event.cbutton.button) {
        case SDL_CONTROLLER_BUTTON_DPAD_LEFT:  moveDexCursor(-1, 0); break;
        case SDL_CONTROLLER_BUTTON_DPAD_RIGHT: moveDexCursor(1, 0);  break;
        case SDL_CONTROLLER_BUTTON_DPAD_UP:    moveDexCursor(0, -1); break;
        case SDL_CONTROLLER_BUTTON_DPAD_DOWN:  moveDexCursor(0, 1);  break;
        case SDL_CONTROLLER_BUTTON_LEFTSHOULDER:  moveDexCursor(0, -DX_ROWS); break;
        case SDL_CONTROLLER_BUTTON_RIGHTSHOULDER: moveDexCursor(0, DX_ROWS);  break;
        case SDL_CONTROLLER_BUTTON_B:   // A do Switch: próxima aba
            dexTab_ = (dexTab_ + 1) % 4;
            dexDetailScroll_ = 0;
            break;
        case SDL_CONTROLLER_BUTTON_Y: stepDexFilter(false, 1); break;   // X do Switch: situação
        case SDL_CONTROLLER_BUTTON_X: stepDexFilter(true, 1);  break;   // Y do Switch: tipo
        case SDL_CONTROLLER_BUTTON_START: promptDexSearch();   break;   // +
        case SDL_CONTROLLER_BUTTON_A:                                   // B do Switch: volta às boxes
            showDex_ = false;
            dexScrollDir_ = 0;
            break;
        default: break;
    }
    markDirty();
}

// Chamado a cada volta do laço: o analógico direito rola o painel enquanto está inclinado.
void UI::handleDexRepeat() {
    if (dexScrollDir_ == 0) return;
    const uint32_t now = SDL_GetTicks();
    if (now - dexScrollAt_ < 30) return;
    dexScrollAt_ = now;
    const int maxScroll = std::max(0, dexDetailContentH_ - (DP_BODY_BOTTOM - DP_BODY_Y));
    const int next = std::clamp(dexDetailScroll_ + dexScrollDir_ * DP_SCROLL_STEP, 0, maxScroll);
    if (next != dexDetailScroll_) {
        dexDetailScroll_ = next;
        markDirty();
    }
}

// --- Desenho ----------------------------------------------------------------------------

void UI::drawDexScreen() {
    // Topo: a marca, "Pokédex" e o jogo.
    {
        const int cy = 40;
        int x = drawLogo(32, cy) + 16;
        drawRect(x, cy - 14, 1, 28, T().divider);
        x += 17;
        TTF_Font* fTitle = titleFont(16);
        const std::string title = i18n::get(dexAll_ ? "dex_title_all" : "dex_title");
        drawText(title, x, baselineTop(fTitle, cy + 7), T().text, fTitle);
        x += textWidth(title, fTitle) + 14;
        TTF_Font* fGame = uiFont(15);
        const std::string sub = !dexAll_ ? gameDisplayNameOf(selectedGame_)
                              : dexSavesRead_ > 0 ? i18n::fmt("dex_all_sub", std::to_string(dexSavesRead_))
                              : i18n::get("dex_all_banks_only");
        drawText(fitText(sub, fGame, SCREEN_W - 32 - x), x, baselineTop(fGame, cy + 7), T().textDim, fGame);
    }

    drawDexCounters();
    drawDexFilters();

    // Grade.
    if (dexList_.empty()) {
        TTF_Font* f = uiFont(16);
        drawTextCentered(i18n::get("dex_empty"), DX_X + DX_W / 2, DX_GRID_Y + 140, T().textDim, f);
    }
    for (int row = 0; row < DX_ROWS; row++) {
        for (int col = 0; col < DX_COLS; col++) {
            const int k = (dexScroll_ + row) * DX_COLS + col;
            if (k >= (int)dexList_.size()) break;
            const SDL_Rect r = {DX_X + col * (DX_CARD_W + DX_GAP), DX_GRID_Y + row * (DX_CARD_H + DX_GAP),
                                DX_CARD_W, DX_CARD_H};
            drawDexCard(dexList_[k], r, k == dexCursor_);
        }
    }
    // Barra de rolagem da grade.
    {
        const int rows = (static_cast<int>(dexList_.size()) + DX_COLS - 1) / DX_COLS;
        if (rows > DX_ROWS) {
            const int trackY = DX_GRID_Y, trackH = DX_ROWS * DX_CARD_H + (DX_ROWS - 1) * DX_GAP;
            const int thumbH = std::max(24, trackH * DX_ROWS / rows);
            const int thumbY = trackY + (trackH - thumbH) * dexScroll_ / std::max(1, rows - DX_ROWS);
            fillRounded(DX_X + DX_W + 6, trackY, 5, trackH, 2, T().buttonBg);
            fillRounded(DX_X + DX_W + 6, thumbY, 5, thumbH, 2, T().textMuted);
        }
    }

    drawDexDetail();

    const ButtonHint hints[] = {
        {HINT_DPAD, "hint_dex_move"},
        {"L R",     "hint_dex_page"},
        {"ZL ZR",   "hint_dex_tab"},
        {"X",       "hint_dex_filter"},
        {"Y",       "hint_dex_type"},
        {"+",       "hint_dex_search"},
        {"B",       StrKey::HintClose},
    };
    drawFooterBar(hints, 7);
}

void UI::drawDexCounters() {
    const int n = static_cast<int>(dexPack_.entries.size());
    int seen = 0, caught = 0, owned = 0;
    for (int i = 0; i < n; i++) {
        if (dexState_[i] >= SaveDex::Seen) seen++;
        if (dexState_[i] >= SaveDex::Caught) caught++;
        if (dexOwned_[i]) owned++;
    }
    struct Counter { const char* key; int value; bool known; SDL_Color color; };
    const Counter counters[3] = {
        {"dex_seen",   seen,   dexSaveKnown_, SDL_Color{84, 160, 236, 255}},
        {"dex_caught", caught, dexSaveKnown_, SDL_Color{162, 166, 189, 255}},
        {"dex_owned",  owned,  true,          T().accent},
    };
    const int tw = (DX_W - 2 * DX_GAP) / 3;
    for (int i = 0; i < 3; i++) {
        const int x = DX_X + i * (tw + DX_GAP), y = DX_COUNT_Y;
        fillRounded(x, y, tw, DX_COUNT_H, 20, T().panelBg);
        strokeRounded(x, y, tw, DX_COUNT_H, 20, 1, T().panelBorder);

        // O anel de progresso do PC: discos ao longo do círculo, do topo no sentido horário.
        const int cx = x + 36, cy = y + DX_COUNT_H / 2, rad = 19;
        const float frac = counters[i].known && n > 0 ? static_cast<float>(counters[i].value) / n : 0.0f;
        constexpr int STEPS = 90;
        for (int s = 0; s < STEPS; s++) {
            const float a = (s / static_cast<float>(STEPS)) * 6.2831853f - 1.5707963f;
            const bool on = s < static_cast<int>(frac * STEPS + 0.5f);
            fillDisc(cx + static_cast<int>(std::lround(std::cos(a) * rad)),
                     cy + static_cast<int>(std::lround(std::sin(a) * rad)), 3,
                     on ? counters[i].color : T().buttonBg);
        }

        TTF_Font* fVal = uiFont(22, true);
        TTF_Font* fTot = uiFont(14);
        TTF_Font* fLbl = uiFont(13);
        const std::string v = counters[i].known ? std::to_string(counters[i].value) : "\xe2\x80\x94";
        const int vx = x + 70;
        drawText(v, vx, y + 9, T().text, fVal);
        drawText(" / " + std::to_string(n), vx + textWidth(v, fVal), y + 9 + TTF_FontAscent(fVal) - TTF_FontAscent(fTot),
                 T().textDim, fTot);
        drawText(fitText(i18n::get(counters[i].key), fLbl, tw - 80), vx, y + 36, T().textDim, fLbl);
    }
}

void UI::drawDexFilters() {
    const int cy = DX_FILTER_Y + DX_FILTER_H / 2;
    TTF_Font* f = uiFont(14, true);
    int x = DX_X;
    // Um chip por filtro, com a tecla que o troca.
    auto chip = [&](const char* key, const std::string& label, SDL_Color dot, bool active) {
        const int kw = drawFooterKey(0, -100, key, true);
        const int w = 12 + kw + 10 + (dot.a ? 18 : 0) + textWidth(label, f) + 16;
        if (active) {
            const SDL_Color a = T().accent;
            fillRounded(x, DX_FILTER_Y, w, DX_FILTER_H, DX_FILTER_H / 2, SDL_Color{a.r, a.g, a.b, 46});
            strokeRounded(x, DX_FILTER_Y, w, DX_FILTER_H, DX_FILTER_H / 2, 1, SDL_Color{a.r, a.g, a.b, 140});
        } else {
            fillRounded(x, DX_FILTER_Y, w, DX_FILTER_H, DX_FILTER_H / 2, T().panelBg);
            strokeRounded(x, DX_FILTER_Y, w, DX_FILTER_H, DX_FILTER_H / 2, 1, T().panelBorder);
        }
        int ix = x + 12;
        ix += drawFooterKey(ix, cy, key, false) + 10;
        if (dot.a) { fillDisc(ix + 6, cy, 6, dot); ix += 18; }
        drawText(label, ix, cy - TTF_FontHeight(f) / 2, T().text, f);
        x += w + 10;
    };
    chip("X", i18n::get(STATUS_KEYS[dexStatusFilter_]), SDL_Color{0, 0, 0, 0}, dexStatusFilter_ != 0);
    chip("Y", dexTypeFilter_ < 0 ? i18n::get("dex_all_types") : std::string(TypeName::get(dexTypeFilter_)),
         dexTypeFilter_ < 0 ? SDL_Color{0, 0, 0, 0} : typeColor(dexTypeFilter_), dexTypeFilter_ >= 0);
    chip("+", dexQuery_.empty() ? i18n::get("hint_dex_search") : "\xe2\x80\x9c" + dexQuery_ + "\xe2\x80\x9d",
         SDL_Color{0, 0, 0, 0}, !dexQuery_.empty());

    TTF_Font* fInfo = uiFont(13);
    const std::string info = i18n::fmt("dex_count", std::to_string(dexList_.size()),
                                       std::to_string(dexPack_.entries.size()));
    drawText(info, DX_X + DX_W - textWidth(info, fInfo), cy - TTF_FontHeight(fInfo) / 2, T().textDim, fInfo);
}

void UI::drawDexCard(int entryIdx, const SDL_Rect& r, bool cur) {
    const auto& e = dexPack_.entries[entryIdx];
    const SDL_Color c1 = typeColor(e.type1), c2 = typeColor(e.type2);
    if (cur) {
        strokeRounded(r.x - 6, r.y - 6, r.w + 12, r.h + 12, 26, 3, T().accent);
        drawTintedCard(r.x, r.y, r.w, r.h, 20, c1, c2);
    } else {
        fillRounded(r.x, r.y, r.w, r.h, 20, T().panelBg);
        fillRounded(r.x, r.y, r.w, r.h, 20, SDL_Color{c1.r, c1.g, c1.b, 26});
        strokeRounded(r.x, r.y, r.w, r.h, 20, 1, SDL_Color{c1.r, c1.g, c1.b, 70});
    }

    // Número grande e apagado no canto, como nos cards do PC.
    drawText(std::to_string(e.species), r.x + 12, r.y + 6, SDL_Color{255, 255, 255, 36}, titleFont(20));

    // Sprite; sem a espécie vista (quando o save diz), só a silhueta.
    const uint8_t st = dexState_[entryIdx];
    const bool silhouette = dexSaveKnown_ && st == SaveDex::Unseen;
    if (SDL_Texture* tex = spriteFor(e.species, e.form, false, false)) {
        if (silhouette) SDL_SetTextureColorMod(tex, 0, 0, 0);
        drawSpriteFit(tex, r.x + r.w / 2, r.y + 58, 78, silhouette ? 150 : 255);
        if (silhouette) SDL_SetTextureColorMod(tex, 255, 255, 255);
    }

    TTF_Font* fName = uiFont(14, true);
    drawTextCentered(fitText(dexEntryName(e), fName, r.w - 16), r.x + r.w / 2, r.y + 106,
                     silhouette ? T().textDim : T().text, fName);

    // Ícones dos tipos.
    {
        constexpr int R = 9;
        const bool two = e.type2 != e.type1 && e.type2 < 18;
        const int total = two ? R * 4 + 6 : R * 2;
        int ix = r.x + r.w / 2 - total / 2 + R;
        for (uint8_t t : {e.type1, e.type2}) {
            if (t >= 18) continue;
            if (SDL_Texture* tex = getTypeSprite(t)) blitDisc(renderer_, tex, ix, r.y + 124, R, T().panelBg);
            ix += R * 2 + 6;
            if (!two) break;
        }
    }

    // Situação no canto: estrela em posse, ✓ capturado, anel visto.
    const int bx = r.x + r.w - 20, by = r.y + 18;
    if (dexOwned_[entryIdx] && iconShiny_) {
        SDL_SetTextureColorMod(iconShiny_, T().accent.r, T().accent.g, T().accent.b);
        const SDL_Rect dst = {bx - 9, by - 9, 18, 18};
        SDL_RenderCopy(renderer_, iconShiny_, nullptr, &dst);
        SDL_SetTextureColorMod(iconShiny_, 255, 255, 255);
    } else if (st == SaveDex::Caught) {
        if (SDL_Texture* t = uiIcon("check")) {
            SDL_SetTextureColorMod(t, T().statusOk.r, T().statusOk.g, T().statusOk.b);
            const SDL_Rect dst = {bx - 9, by - 9, 18, 18};
            SDL_RenderCopy(renderer_, t, nullptr, &dst);
            SDL_SetTextureColorMod(t, 255, 255, 255);
        }
    } else if (st == SaveDex::Seen) {
        fillDisc(bx, by, 7, SDL_Color{84, 160, 236, 255});
        fillDisc(bx, by, 4, T().panelBg);
    }
}

void UI::drawDexDetail() {
    const DexPack::Entry* e = dexCurrent();
    if (!e) {
        fillRounded(DP_X, DP_Y, DP_W, DP_BODY_BOTTOM - DP_Y, 24, T().panelBg);
        strokeRounded(DP_X, DP_Y, DP_W, DP_BODY_BOTTOM - DP_Y, 24, 1, T().panelBorder);
        return;
    }
    const int idx = static_cast<int>(e - dexPack_.entries.data());
    const SDL_Color c1 = typeColor(e->type1), c2 = typeColor(e->type2);

    // --- Topo: a espécie sobre as cores dos tipos, como o habitat do PC ---------------------
    drawTintedCard(DP_X, DP_Y, DP_W, DP_HERO_H, 24, c1, c2);
    {
        const SDL_Rect clip = {DP_X + 1, DP_Y + 1, DP_W - 2, DP_HERO_H - 2};
        SDL_RenderSetClipRect(renderer_, &clip);
        // O nome grande e apagado atrás, como "Charizard" no topo do painel do PC.
        TTF_Font* fMark = titleFont(44);
        drawText(SpeciesName::get(e->species), DP_X + 18, DP_Y + 14, SDL_Color{255, 255, 255, 22}, fMark);
        SDL_RenderSetClipRect(renderer_, nullptr);
    }
    const int sx = DP_X + DP_W - 112, sy = DP_Y + 96;
    if (glowTex_) {
        SDL_SetTextureColorMod(glowTex_, 255, 255, 255);
        SDL_SetTextureAlphaMod(glowTex_, 40);
        const SDL_Rect g = {sx - 110, sy - 110, 220, 220};
        SDL_RenderCopy(renderer_, glowTex_, nullptr, &g);
    }
    drawAnimSprite(e->apiId, false, spriteFor(e->species, e->form, false, false), sx, sy, 156);   // animado

    {
        char num[16];
        std::snprintf(num, sizeof(num), "#%04u", static_cast<unsigned>(e->species));
        TTF_Font* fNum = titleFont(13);
        drawText(num, DP_X + 20, DP_Y + 82, T().textDim, fNum);
        TTF_Font* fName = titleFont(21);
        drawText(fitText(SpeciesName::get(e->species), fName, 230), DP_X + 20, DP_Y + 102, T().text, fName);
        if (e->form != 0)
            if (const char* form = getFormName(e->species, e->form); form && form[0]) {
                TTF_Font* fForm = uiFont(14);
                drawText(fitText(form, fForm, 230), DP_X + 20, DP_Y + 134, T().textDim, fForm);
            }
    }
    // Chips dos tipos, embaixo à esquerda.
    {
        constexpr int CHIP_H = 30, ICON_R = 9;
        TTF_Font* f = uiFont(12, true);
        int cx = DP_X + 20;
        const int cy = DP_Y + DP_HERO_H - CHIP_H - 16;
        for (uint8_t t : {e->type1, e->type2}) {
            if (t >= 18) continue;
            if (t == e->type2 && e->type2 == e->type1 && cx != DP_X + 20) continue;
            const char* label = TypeName::get(t);
            const SDL_Color tc = typeColor(t);
            const int chipW = 6 + ICON_R * 2 + 8 + measureTextTracked(label, f, 1) + 14;
            fillRounded(cx, cy, chipW, CHIP_H, CHIP_H / 2, SDL_Color{tc.r, tc.g, tc.b, 90});
            strokeRounded(cx, cy, chipW, CHIP_H, CHIP_H / 2, 1, tc);
            if (SDL_Texture* tex = getTypeSprite(t))
                blitDisc(renderer_, tex, cx + 6 + ICON_R, cy + CHIP_H / 2, ICON_R, T().bg);
            drawTextTracked(label, cx + 6 + ICON_R * 2 + 8, cy + CHIP_H / 2 - TTF_FontHeight(f) / 2, T().text, f, 1);
            cx += chipW + 8;
        }
        // A situação ao lado dos tipos: em posse, capturado ou visto.
        const char* key = dexOwned_[idx] ? "dex_owned" : dexState_[idx] == SaveDex::Caught ? "dex_caught"
                        : dexState_[idx] == SaveDex::Seen ? "dex_seen" : nullptr;
        if (key && (dexOwned_[idx] || dexSaveKnown_)) {
            TTF_Font* fs = uiFont(12, true);
            const std::string s = i18n::get(key);
            const int w = textWidth(s, fs) + 20;
            const SDL_Color a = T().accent;
            fillRounded(cx, cy, w, CHIP_H, CHIP_H / 2, SDL_Color{0, 0, 0, 80});
            drawText(s, cx + 10, cy + CHIP_H / 2 - TTF_FontHeight(fs) / 2, dexOwned_[idx] ? a : T().text, fs);
        }
    }

    // --- Abas, como as do painel do PC ------------------------------------------------------
    {
        const int cy = DP_TABS_Y + DP_TABS_H / 2;
        const int zlW = drawFooterKey(0, -100, "ZL", true), zrW = drawFooterKey(0, -100, "ZR", true);
        drawFooterKey(DP_X, cy, "ZL", false);
        drawFooterKey(DP_X + DP_W - zrW, cy, "ZR", false);
        const int tx0 = DP_X + zlW + 10, tw = (DP_W - zlW - zrW - 20) / 4;
        fillRounded(tx0, DP_TABS_Y, tw * 4, DP_TABS_H, DP_TABS_H / 2, T().panelBg);
        strokeRounded(tx0, DP_TABS_Y, tw * 4, DP_TABS_H, DP_TABS_H / 2, 1, T().panelBorder);
        TTF_Font* f = uiFont(14, true);
        for (int i = 0; i < 4; i++) {
            const int x = tx0 + i * tw;
            if (i == dexTab_) {
                fillRounded(x + 3, DP_TABS_Y + 3, tw - 6, DP_TABS_H - 6, (DP_TABS_H - 6) / 2,
                            SDL_Color{c1.r, c1.g, c1.b, 110});
                strokeRounded(x + 3, DP_TABS_Y + 3, tw - 6, DP_TABS_H - 6, (DP_TABS_H - 6) / 2, 1, c1);
            }
            drawTextCentered(fitText(i18n::get(TAB_KEYS[i]), f, tw - 12), x + tw / 2, cy,
                             i == dexTab_ ? T().text : T().textDim, f);
        }
    }

    // --- Conteúdo da aba, rolável -----------------------------------------------------------
    const SDL_Rect body = {DP_X, DP_BODY_Y, DP_W, DP_BODY_BOTTOM - DP_BODY_Y};
    SDL_RenderSetClipRect(renderer_, &body);
    const int y0 = DP_BODY_Y - dexDetailScroll_;
    int h = 0;
    if (dexAll_ && e->source.empty() && dexTab_ != 0) {
        // Na geral, uma espécie que nenhum jogo de Switch tem só tem a aba Sobre.
        TTF_Font* f = uiFont(14);
        drawText(i18n::get("dex_not_on_switch"), DP_X + 16, y0 + 12, T().textDim, f);
        h = 40;
    } else
    switch (dexTab_) {
        case 0:  h = drawDexTabAbout(*e, DP_X, y0, DP_W);   break;
        case 1:  h = drawDexTabStats(*e, DP_X, y0, DP_W);   break;
        case 2:  h = drawDexTabMoves(*e, DP_X, y0, DP_W);   break;
        default: h = drawDexTabJourney(*e, DP_X, y0, DP_W); break;
    }
    SDL_RenderSetClipRect(renderer_, nullptr);
    dexDetailContentH_ = h;

    // Rolagem do painel: a barra aparece quando o conteúdo passa da altura.
    if (h > body.h) {
        const int thumbH = std::max(24, body.h * body.h / h);
        const int thumbY = body.y + (body.h - thumbH) * dexDetailScroll_ / std::max(1, h - body.h);
        fillRounded(DP_X + DP_W + 6, body.y, 5, body.h, 2, T().buttonBg);
        fillRounded(DP_X + DP_W + 6, thumbY, 5, thumbH, 2, T().textMuted);
    }
}

// Cada seção da aba é um card como os do PC; devolvem a altura usada.
namespace {
constexpr int SEC_PAD = 16, SEC_HEAD = 34, SEC_GAP = 10;
}

// Na versão publicada as descrições não vêm no app: chegam da internet, uma a uma, e ficam no SD.
std::string UI::dexText(char kind, int id) {
    bool pending = false;
    const std::string text = Assets::text(kind, id, i18n::currentLang(), dexPack_.family, pending);
    if (pending) animWanted_ = true;   // volta a perguntar no próximo quadro
    return pending ? "\xe2\x80\xa6" : text;
}

int UI::drawDexTabAbout(const DexPack::Entry& e, int x, int y, int w) {
    const int top = y;
    TTF_Font* fHead = uiFont(15, true);
    TTF_Font* fBody = uiFont(14);
    TTF_Font* fSmall = uiFont(13);

    // Registro de campo.
    {
        const auto it = dexPack_.speciesText.find(e.species);
        std::string text = it != dexPack_.speciesText.end() ? it->second : dexText('s', e.species);
        if (text.empty()) text = i18n::get("dex_no_text");
        const auto lines = wrapText(text, fBody, w - 2 * SEC_PAD, 12);
        const int h = SEC_HEAD + static_cast<int>(lines.size()) * 20 + SEC_PAD;
        fillRounded(x, y, w, h, 18, T().panelBg);
        strokeRounded(x, y, w, h, 18, 1, T().panelBorder);
        drawText(i18n::get("dex_field_record"), x + SEC_PAD, y + 12, T().accent, fHead);
        for (size_t i = 0; i < lines.size(); i++)
            drawText(lines[i], x + SEC_PAD, y + SEC_HEAD + static_cast<int>(i) * 20, T().text, fBody);
        y += h + SEC_GAP;
    }

    // Altura, peso e captura.
    {
        const int tw = (w - 2 * SEC_GAP) / 3, th = 68;
        const std::string values[3] = {
            e.height >= 0 ? decimal(e.height) + " m" : "\xe2\x80\x94",
            e.weight >= 0 ? decimal(e.weight) + " kg" : "\xe2\x80\x94",
            std::to_string(e.catchRate),
        };
        const char* labels[3] = {"dex_height", "dex_weight", "dex_catch"};
        TTF_Font* fVal = uiFont(18, true);
        for (int i = 0; i < 3; i++) {
            const int tx = x + i * (tw + SEC_GAP);
            fillRounded(tx, y, tw, th, 18, T().panelBg);
            strokeRounded(tx, y, tw, th, 18, 1, T().panelBorder);
            drawTextCentered(values[i], tx + tw / 2, y + 26, T().text, fVal);
            drawTextCentered(i18n::get(labels[i]), tx + tw / 2, y + 50, T().textDim, fSmall);
        }
        y += th + SEC_GAP;
    }

    // Habilidades, com a descrição e a oculta destacada em ouro.
    if (!e.abilities.empty()) {
        struct Block { std::string name; bool hidden; std::vector<std::string> lines; };
        std::vector<Block> blocks;
        int h = SEC_HEAD;
        for (const auto& [id, hidden] : e.abilities) {
            Block b{AbilityName::get(id), hidden, {}};
            const auto it = dexPack_.abilityText.find(id);
            const std::string about = it != dexPack_.abilityText.end() ? it->second : dexText('a', id);
            if (!about.empty()) b.lines = wrapText(about, fSmall, w - 2 * SEC_PAD - 24, 3);
            h += 14 + 20 + static_cast<int>(b.lines.size()) * 18 + 10 + 8;
            blocks.push_back(std::move(b));
        }
        h += SEC_PAD - 8;
        fillRounded(x, y, w, h, 18, T().panelBg);
        strokeRounded(x, y, w, h, 18, 1, T().panelBorder);
        drawText(i18n::get("dex_abilities"), x + SEC_PAD, y + 12, T().accent, fHead);
        int by = y + SEC_HEAD;
        for (const auto& b : blocks) {
            const int bh = 14 + 20 + static_cast<int>(b.lines.size()) * 18 + 10;
            const int bx = x + SEC_PAD, bw = w - 2 * SEC_PAD;
            fillRounded(bx, by, bw, bh, 14, SDL_Color{0, 0, 0, 60});
            strokeRounded(bx, by, bw, bh, 14, 1, b.hidden ? T().accent : SDL_Color{255, 255, 255, 22});
            TTF_Font* fName = uiFont(15, true);
            drawText(b.name, bx + 12, by + 10, T().text, fName);
            if (b.hidden)
                drawText(i18n::get("dex_hidden"), bx + 12 + textWidth(b.name, fName) + 8, by + 12, T().accent, fSmall);
            for (size_t i = 0; i < b.lines.size(); i++)
                drawText(b.lines[i], bx + 12, by + 34 + static_cast<int>(i) * 18, T().textDim, fSmall);
            by += bh + 8;
        }
        y += h + SEC_GAP;
    }
    return y - top;
}

int UI::drawDexTabStats(const DexPack::Entry& e, int x, int y, int w) {
    const int top = y;
    TTF_Font* fHead = uiFont(15, true);
    TTF_Font* fLabel = uiFont(13, true);
    TTF_Font* fVal = uiFont(14, true);
    TTF_Font* fBody = uiFont(14);
    const SDL_Color c1 = typeColor(e.type1);
    const char* statKeys[6] = {StrKey::StatHP, StrKey::StatAtk, StrKey::StatDef,
                               StrKey::StatSpA, StrKey::StatSpD, StrKey::StatSpe};

    // Atributos base, em barras na cor do tipo.
    {
        const int rowH = 28;
        const int h = SEC_HEAD + 7 * rowH + SEC_PAD - 6;
        fillRounded(x, y, w, h, 18, T().panelBg);
        strokeRounded(x, y, w, h, 18, 1, T().panelBorder);
        drawText(i18n::get("dex_base_stats"), x + SEC_PAD, y + 12, T().accent, fHead);
        int labelW = 0;
        for (const char* k : statKeys) labelW = std::max(labelW, textWidth(toUpperUtf8(i18n::get(k)), fLabel));
        labelW = std::max(labelW, textWidth(toUpperUtf8(i18n::get("dex_total")), fLabel));
        const int valX = x + SEC_PAD + labelW + 12, barX = valX + 44, barW = x + w - SEC_PAD - barX;
        int total = 0;
        for (int i = 0; i < 7; i++) {
            const int cy = y + SEC_HEAD + i * rowH + rowH / 2;
            const bool sum = i == 6;
            const int v = sum ? total : e.stats[i];
            if (!sum) total += v;
            drawText(toUpperUtf8(i18n::get(sum ? "dex_total" : statKeys[i])), x + SEC_PAD,
                     cy - TTF_FontHeight(fLabel) / 2, sum ? T().textDim : T().text, fLabel);
            drawText(std::to_string(v), valX, cy - TTF_FontHeight(fVal) / 2, T().text, fVal);
            if (!sum) {
                fillRounded(barX, cy - 4, barW, 8, 4, T().buttonBg);
                const int fill = v > 0 ? std::max(8, barW * std::min(v, 200) / 200) : 0;
                if (fill) fillRounded(barX, cy - 4, fill, 8, 4, c1);
            }
        }
        y += h + SEC_GAP;
    }

    // Linhas "rótulo ... valor" de um card.
    auto rows = [&](const char* head, const std::vector<std::pair<std::string, std::string>>& items) {
        const int rowH = 28;
        const int h = SEC_HEAD + static_cast<int>(items.size()) * rowH + SEC_PAD - 6;
        fillRounded(x, y, w, h, 18, T().panelBg);
        strokeRounded(x, y, w, h, 18, 1, T().panelBorder);
        drawText(i18n::get(head), x + SEC_PAD, y + 12, T().accent, fHead);
        for (size_t i = 0; i < items.size(); i++) {
            const int cy = y + SEC_HEAD + static_cast<int>(i) * rowH + rowH / 2;
            const int lw = textWidth(items[i].first, fBody);
            drawText(items[i].first, x + SEC_PAD, cy - TTF_FontHeight(fBody) / 2, T().textDim, fBody);
            const std::string v = fitText(items[i].second, fVal, w - 2 * SEC_PAD - lw - 16);
            drawText(v, x + w - SEC_PAD - textWidth(v, fVal), cy - TTF_FontHeight(fVal) / 2, T().text, fVal);
        }
        y += h + SEC_GAP;
    };

    // Treino: EVs ao derrotar, amizade, experiência, crescimento.
    {
        std::string evs;
        for (int i = 0; i < 6; i++)
            if (e.evYield[i]) {
                if (!evs.empty()) evs += " \xc2\xb7 ";
                evs += std::to_string(e.evYield[i]) + " " + i18n::get(statKeys[i]);
            }
        char growthKey[24];
        std::snprintf(growthKey, sizeof(growthKey), "dex_growth_%u", static_cast<unsigned>(e.growth));
        rows("dex_training", {
            {i18n::get("dex_ev_yield"), evs.empty() ? "\xe2\x80\x94" : evs},
            {i18n::get("dex_friendship"), std::to_string(e.friendship)},
            {i18n::get("dex_base_exp"), std::to_string(e.baseExp)},
            {i18n::get("dex_growth"), i18n::get(growthKey)},
        });
    }

    // Criação, nos jogos que têm ovos.
    if (e.hasBreeding) {
        std::string groups;
        for (uint8_t g : e.eggGroups) {
            char key[24];
            std::snprintf(key, sizeof(key), "dex_egg_%u", static_cast<unsigned>(g));
            if (!groups.empty()) groups += " \xc2\xb7 ";
            groups += i18n::get(key);
        }
        std::string gender;
        if (e.gender == 255)      gender = i18n::get("dex_genderless");
        else if (e.gender == 0)   gender = "\xe2\x99\x82 100%";
        else if (e.gender == 254) gender = "\xe2\x99\x80 100%";
        else {
            const int f = femaleTenths(e.gender), m = 1000 - f;
            auto pct = [](int t) { return t % 10 ? decimal(t) : std::to_string(t / 10); };
            gender = "\xe2\x99\x82 " + pct(m) + "% \xc2\xb7 \xe2\x99\x80 " + pct(f) + "%";
        }
        rows("dex_breeding", {
            {i18n::get("dex_egg_groups"), groups.empty() ? "\xe2\x80\x94" : groups},
            {i18n::get("dex_gender"), gender},
            {i18n::get("dex_hatch"), std::to_string(e.hatchCycles)},
        });
    }
    return y - top;
}

int UI::drawDexTabMoves(const DexPack::Entry& e, int x, int y, int w) {
    const int top = y;
    TTF_Font* fHead = uiFont(15, true);
    TTF_Font* fName = uiFont(14);
    TTF_Font* fSmall = uiFont(12);
    TTF_Font* fLv = uiFont(12, true);
    constexpr int ROW_H = 30, ICON_R = 9;

    // Uma seção por fonte; o nível vai na frente nos golpes por nível.
    auto section = [&](const char* head, const std::vector<std::pair<uint16_t, int>>& moves) {
        if (moves.empty()) return;
        const int h = SEC_HEAD + static_cast<int>(moves.size()) * ROW_H + SEC_PAD - 8;
        fillRounded(x, y, w, h, 18, T().panelBg);
        strokeRounded(x, y, w, h, 18, 1, T().panelBorder);
        drawText(i18n::get(head) + "  (" + std::to_string(moves.size()) + ")", x + SEC_PAD, y + 12, T().accent, fHead);
        for (size_t i = 0; i < moves.size(); i++) {
            const int cy = y + SEC_HEAD + static_cast<int>(i) * ROW_H + ROW_H / 2;
            if (cy < DP_BODY_Y - ROW_H || cy > DP_BODY_BOTTOM + ROW_H) continue;   // fora da janela
            const auto [id, level] = moves[i];
            int nx = x + SEC_PAD;
            if (level >= 0) {
                const std::string lv = level > 0 ? i18n::get(StrKey::LvPrefix) + " " + std::to_string(level) : "\xe2\x80\x94";
                drawText(lv, nx, cy - TTF_FontHeight(fLv) / 2, T().textDim, fLv);
                nx += 50;
            }
            const auto info = dexPack_.moves.find(id);
            const uint8_t type = info != dexPack_.moves.end() ? info->second.type : 0xFF;
            if (type < 18) {
                const SDL_Color tc = typeColor(type);
                fillRounded(nx - 2, cy - 12, w - SEC_PAD - (nx - 2 - x), 24, 12, SDL_Color{tc.r, tc.g, tc.b, 34});
                if (SDL_Texture* tex = getTypeSprite(type)) blitDisc(renderer_, tex, nx + ICON_R + 4, cy, ICON_R, T().panelBg);
            }
            std::string right = "\xe2\x80\x94";
            if (info != dexPack_.moves.end() && info->second.power)
                right = std::to_string(info->second.power) + " \xc2\xb7 " +
                        (info->second.accuracy ? std::to_string(info->second.accuracy) + "%" : "\xe2\x80\x94");
            const int rw = textWidth(right, fSmall);
            drawText(right, x + w - SEC_PAD - 10 - rw, cy - TTF_FontHeight(fSmall) / 2, T().textDim, fSmall);
            const int tx = nx + ICON_R * 2 + 12;
            drawText(fitText(MoveName::get(id), fName, x + w - SEC_PAD - 22 - rw - tx), tx,
                     cy - TTF_FontHeight(fName) / 2, T().text, fName);
        }
        y += h + SEC_GAP;
    };

    std::vector<std::pair<uint16_t, int>> list;
    for (const auto& lm : e.levelMoves) list.emplace_back(lm.move, lm.level);
    section("dex_moves_level", list);
    auto plain = [](const std::vector<uint16_t>& ids) {
        std::vector<std::pair<uint16_t, int>> out;
        for (uint16_t id : ids) out.emplace_back(id, -1);
        return out;
    };
    section("dex_moves_machine", plain(e.machineMoves));
    section("dex_moves_tutor", plain(e.tutorMoves));
    section("dex_moves_egg", plain(e.eggMoves));

    if (y == top) {
        TTF_Font* f = uiFont(14);
        drawText(i18n::get("dex_no_moves"), x + SEC_PAD, y + 12, T().textDim, f);
        y += 40;
    }
    return y - top;
}

int UI::drawDexTabJourney(const DexPack::Entry& e, int x, int y, int w) {
    const int top = y;
    TTF_Font* fHead = uiFont(15, true);
    TTF_Font* fName = uiFont(14, true);
    TTF_Font* fSmall = uiFont(13);

    // Evolução: de -> para, com o que faz evoluir embaixo.
    {
        constexpr int ROW_H = 74;
        const int n = static_cast<int>(e.evolutions.size());
        const int h = SEC_HEAD + (n ? n * ROW_H : 30) + SEC_PAD - 6;
        fillRounded(x, y, w, h, 18, T().panelBg);
        strokeRounded(x, y, w, h, 18, 1, T().panelBorder);
        drawText(i18n::get("dex_evolution"), x + SEC_PAD, y + 12, T().accent, fHead);
        if (!n)
            drawText(i18n::get("dex_no_evolution"), x + SEC_PAD, y + SEC_HEAD + 4, T().textDim, fSmall);
        for (int i = 0; i < n; i++) {
            const auto& ev = e.evolutions[i];
            const int ry = y + SEC_HEAD + i * ROW_H;
            const int bx = x + SEC_PAD, bw = w - 2 * SEC_PAD;
            const bool here = (ev.fromSpecies == e.species && ev.fromForm == e.form) ||
                              (ev.toSpecies == e.species && ev.toForm == e.form);
            fillRounded(bx, ry, bw, ROW_H - 8, 14, SDL_Color{0, 0, 0, 60});
            if (here) strokeRounded(bx, ry, bw, ROW_H - 8, 14, 1, SDL_Color{255, 255, 255, 40});
            const int half = bw / 2;
            auto node = [&](uint16_t sp, uint8_t form, int nx) {
                drawSpriteFit(spriteFor(sp, form, false, false), nx + 22, ry + 22, 40);
                drawText(fitText(SpeciesName::get(sp), fName, half - 70), nx + 48, ry + 12, T().text, fName);
            };
            node(ev.fromSpecies, ev.fromForm, bx + 6);
            fillArrow(static_cast<float>(bx + half - 8), ry + 22, 6, ArrowDir::Right, T().textDim);
            node(ev.toSpecies, ev.toForm, bx + half + 6);
            drawText(fitText(ev.how, fSmall, bw - 24), bx + 12, ry + 44, T().textDim, fSmall);
        }
        y += h + SEC_GAP;
    }

    // Onde encontrar neste jogo.
    {
        constexpr int ROW_H = 28;
        const int n = static_cast<int>(e.places.size());
        const int h = SEC_HEAD + (n ? n * ROW_H : 30) + SEC_PAD - 6;
        fillRounded(x, y, w, h, 18, T().panelBg);
        strokeRounded(x, y, w, h, 18, 1, T().panelBorder);
        std::string placesTitle = i18n::get("dex_places");
        if (dexAll_ && !e.source.empty()) placesTitle += " \xc2\xb7 " + e.source;   // de qual jogo são os locais
        drawText(fitText(placesTitle, fHead, w - 2 * SEC_PAD), x + SEC_PAD, y + 12, T().accent, fHead);
        if (!n)
            drawText(i18n::get("dex_no_places"), x + SEC_PAD, y + SEC_HEAD + 4, T().textDim, fSmall);
        TTF_Font* fPlace = uiFont(14);
        TTF_Font* fLv = uiFont(13, true);
        for (int i = 0; i < n; i++) {
            const auto& p = e.places[i];
            const int cy = y + SEC_HEAD + i * ROW_H + ROW_H / 2;
            if (cy < DP_BODY_Y - ROW_H || cy > DP_BODY_BOTTOM + ROW_H) continue;
            std::string lv = i18n::get(StrKey::LvPrefix) + " " + std::to_string(p.levelMin);
            if (p.levelMax != p.levelMin) lv += "\xe2\x80\x93" + std::to_string(p.levelMax);
            const int lw = textWidth(lv, fLv);
            drawText(lv, x + w - SEC_PAD - lw, cy - TTF_FontHeight(fLv) / 2, T().textDim, fLv);
            drawText(fitText(p.name, fPlace, w - 2 * SEC_PAD - lw - 16), x + SEC_PAD, cy - TTF_FontHeight(fPlace) / 2,
                     T().text, fPlace);
        }
        y += h + SEC_GAP;
    }
    return y - top;
}
