#include "emu_saves.h"
#include "binary_io.h"
#include <dirent.h>
#include <sys/stat.h>
#include <algorithm>
#include <cctype>
#include <cstdio>
#include <cstring>

namespace EmuSaves {

namespace {

const char* const TICO_USERS = "sdmc:/tico/saves/users/";
const char* const HIDDEN_FILE = "sdmc:/config/PokeChest/ocultos.txt";
const char* const TICO_COVERS_GBA = "sdmc:/tico/assets/covers/gba/";

constexpr size_t GBA_SAVE = 0x20000;         // 128 KB: o flash de 1 Mbit da geração 3
constexpr size_t SECTOR = 0x1000;
constexpr uint32_t SECTOR_SIGNATURE = 0x08012025;

std::string lower(std::string s) {
    for (char& c : s) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    return s;
}

// Curinga simples: * qualquer sequência, ? um caractere; sem diferença de maiúsculas.
bool matches(const char* pat, const char* s) {
    if (*pat == '\0') return *s == '\0';
    if (*pat == '*') return matches(pat + 1, s) || (*s && matches(pat, s + 1));
    if (*s && (*pat == '?' || std::tolower(static_cast<unsigned char>(*pat)) ==
                              std::tolower(static_cast<unsigned char>(*s))))
        return matches(pat + 1, s + 1);
    return false;
}

std::vector<std::string> readHidden() {
    std::vector<std::string> out;
    FILE* f = std::fopen(HIDDEN_FILE, "r");
    if (!f) return out;
    char line[512];
    while (std::fgets(line, sizeof(line), f)) {
        std::string s = line;
        while (!s.empty() && (s.back() == '\n' || s.back() == '\r' || s.back() == ' ')) s.pop_back();
        if (!s.empty() && s[0] != '#') out.push_back(s);
    }
    std::fclose(f);
    return out;
}

bool isHidden(const std::vector<std::string>& patterns, const std::string& file) {
    for (const auto& p : patterns)
        if (matches(p.c_str(), file.c_str())) return true;
    return false;
}

// O identificador da conta como o Tico escreve a pasta. Não há documentação: aceita as formas comuns de
// escrever os 128 bits (as duas metades em qualquer ordem, e os bytes na ordem da memória).
std::vector<std::string> uidForms(const AccountUid& uid) {
    char a[40], b[40], c[40];
    std::snprintf(a, sizeof(a), "%016lx%016lx", uid.uid[0], uid.uid[1]);
    std::snprintf(b, sizeof(b), "%016lx%016lx", uid.uid[1], uid.uid[0]);
    const uint8_t* bytes = reinterpret_cast<const uint8_t*>(&uid);
    for (int i = 0; i < 16; i++) std::snprintf(c + i * 2, 3, "%02x", bytes[i]);
    return {a, b, c};
}

bool sameUser(const std::string& folder, const AccountUid& uid) {
    const std::string f = lower(folder);
    for (const auto& form : uidForms(uid))
        if (f == form) return true;
    return false;
}

// O jogo da geração 3 pelo save: a seção 0 do slot mais recente guarda o código do jogo em 0xAC
// (0 Ruby/Sapphire, 1 FireRed/LeafGreen; Emerald guarda ali a chave de segurança, outro valor).
bool detectGen3(const std::vector<uint8_t>& d, const std::string& file, GameType& game) {
    if (d.size() < GBA_SAVE) return false;
    int bestSlot = -1;
    uint32_t bestCounter = 0;
    size_t section0 = 0;
    for (int slot = 0; slot < 2; slot++) {
        for (int i = 0; i < 14; i++) {
            const size_t ofs = static_cast<size_t>(slot) * 14 * SECTOR + static_cast<size_t>(i) * SECTOR;
            if (readU32LE(d.data() + ofs + 0xFF8) != SECTOR_SIGNATURE) continue;
            if (readU16LE(d.data() + ofs + 0xFF4) != 0) continue;
            const uint32_t counter = readU32LE(d.data() + ofs + 0xFFC);
            if (bestSlot < 0 || counter > bestCounter) { bestSlot = slot; bestCounter = counter; section0 = ofs; }
        }
    }
    if (bestSlot < 0) return false;
    const uint32_t code = readU32LE(d.data() + section0 + 0xAC);
    const std::string f = lower(file);
    if (code == 0)
        game = f.find("sapph") != std::string::npos || f.find("safira") != std::string::npos ? GameType::Sa : GameType::Ru;
    else if (code == 1)
        game = f.find("leaf") != std::string::npos || f.find("verde") != std::string::npos ? GameType::LG : GameType::FR;
    else
        game = GameType::Em;
    return true;
}

// As capas do Tico, pelo nome da ROM: a do save é a de mesmo nome (sem extensão); senão, a mais parecida
// (um nome contém o outro), para "Pokemon - Emerald" achar "Pokemon - Emerald Version" e vice-versa.
std::vector<std::string> listCovers() {
    std::vector<std::string> out;
    if (DIR* d = opendir(TICO_COVERS_GBA)) {
        while (dirent* e = readdir(d)) {
            const std::string f = e->d_name;
            const size_t dot = f.find_last_of('.');
            if (f[0] == '.' || dot == std::string::npos) continue;
            const std::string ext = lower(f.substr(dot));
            if (ext == ".png" || ext == ".jpg" || ext == ".jpeg" || ext == ".webp") out.push_back(f);
        }
        closedir(d);
    }
    return out;
}

std::string coverFor(const std::vector<std::string>& covers, const std::string& name) {
    const std::string want = lower(name);
    std::string best;
    for (const auto& f : covers) {
        const std::string stem = lower(f.substr(0, f.find_last_of('.')));
        if (stem == want) return std::string(TICO_COVERS_GBA) + f;
        if (best.empty() && (stem.find(want) != std::string::npos || want.find(stem) != std::string::npos))
            best = std::string(TICO_COVERS_GBA) + f;
    }
    return best;
}

bool readHead(const std::string& path, std::vector<uint8_t>& out) {
    FILE* f = std::fopen(path.c_str(), "rb");
    if (!f) return false;
    out.resize(GBA_SAVE);
    const bool ok = std::fread(out.data(), 1, GBA_SAVE, f) == GBA_SAVE;
    std::fclose(f);
    return ok;
}

void scanFolder(const std::string& dir, const std::vector<std::string>& hidden, bool withHidden,
                const std::vector<std::string>& covers, std::vector<EmuSave>& out) {
    DIR* d = opendir(dir.c_str());
    if (!d) return;
    while (dirent* e = readdir(d)) {
        const std::string file = e->d_name;
        const std::string ext = file.size() > 4 ? lower(file.substr(file.size() - 4)) : "";
        if (ext != ".sav" && ext != ".srm") continue;
        const std::string path = dir + file;
        struct stat st;
        if (stat(path.c_str(), &st) != 0 || static_cast<size_t>(st.st_size) < GBA_SAVE) continue;
        EmuSave s;
        s.hidden = isHidden(hidden, file);
        if (s.hidden && !withHidden) continue;
        std::vector<uint8_t> head;
        if (!readHead(path, head) || !detectGen3(head, file, s.game)) continue;
        s.path = path;
        s.file = file;
        s.name = file.substr(0, file.size() - 4);
        s.mtime = st.st_mtime;
        s.cover = coverFor(covers, s.name);
        out.push_back(std::move(s));
    }
    closedir(d);
}

bool mkdirs(const std::string& dir) {
    std::string partial;
    for (size_t i = 0; i < dir.size(); i++) {
        partial += dir[i];
        if (dir[i] == '/' && partial.size() > 6) mkdir(partial.c_str(), 0755);   // depois de "sdmc:/"
    }
    struct stat st;
    return stat(dir.c_str(), &st) == 0;
}

} // namespace

std::vector<EmuSave> scan(const AccountUid& uid, const std::vector<AccountUid>& allUids, bool withHidden) {
    std::vector<EmuSave> out;
    const auto hidden = readHidden();
    const auto covers = listCovers();
    std::vector<std::string> folders;
    if (DIR* d = opendir(TICO_USERS)) {
        while (dirent* e = readdir(d))
            if (e->d_name[0] != '.') folders.push_back(e->d_name);
        closedir(d);
    }
    // Alguma pasta é de um perfil do console? Então separa por jogador; senão, não dá para saber de quem é.
    bool anyKnown = false;
    for (const auto& f : folders)
        for (const auto& u : allUids)
            if (sameUser(f, u)) anyKnown = true;
    for (const auto& f : folders)
        if (!anyKnown || sameUser(f, uid))
            scanFolder(std::string(TICO_USERS) + f + "/gba/", hidden, withHidden, covers, out);
    std::sort(out.begin(), out.end(), [](const EmuSave& a, const EmuSave& b) { return a.name < b.name; });
    return out;
}

bool setHidden(const std::string& file, bool hide) {
    auto lines = readHidden();
    lines.erase(std::remove(lines.begin(), lines.end(), file), lines.end());
    if (hide) lines.push_back(file);
    mkdir("sdmc:/config", 0755);
    mkdir("sdmc:/config/PokeChest", 0755);
    FILE* f = std::fopen(HIDDEN_FILE, "w");
    if (!f) return false;
    std::fputs("# Saves de emulador que o PokeChest nao mostra: um nome de arquivo por linha (* e ? valem).\n", f);
    for (const auto& l : lines) { std::fputs(l.c_str(), f); std::fputc('\n', f); }
    return std::fclose(f) == 0;
}

bool backup(const std::string& path, const std::string& dstDir) {
    std::string dir = dstDir;
    if (!dir.empty() && dir.back() != '/') dir += '/';
    if (!mkdirs(dir)) return false;
    const std::string file = path.substr(path.find_last_of('/') + 1);
    FILE* in = std::fopen(path.c_str(), "rb");
    if (!in) return false;
    FILE* out = std::fopen((dir + file).c_str(), "wb");
    if (!out) { std::fclose(in); return false; }
    char buf[16384];
    bool ok = true;
    size_t n;
    while ((n = std::fread(buf, 1, sizeof(buf), in)) > 0)
        if (std::fwrite(buf, 1, n, out) != n) { ok = false; break; }
    std::fclose(in);
    ok = std::fclose(out) == 0 && ok;
    return ok;
}

} // namespace EmuSaves
