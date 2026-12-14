#include "dex_pack.h"
#include "json.hpp"
#include <cstdio>

using json = nlohmann::json;

namespace DexPack {

namespace {

bool readJson(const std::string& path, json& out) {
    FILE* f = std::fopen(path.c_str(), "rb");
    if (!f) return false;
    std::fseek(f, 0, SEEK_END);
    const long n = std::ftell(f);
    std::fseek(f, 0, SEEK_SET);
    std::string text(n > 0 ? static_cast<size_t>(n) : 0, '\0');
    const bool ok = n > 0 && std::fread(text.data(), 1, text.size(), f) == text.size();
    std::fclose(f);
    if (!ok) return false;
    out = json::parse(text, nullptr, false);   // sem exceções: o build usa -fno-exceptions
    return !out.is_discarded();
}

template <typename T>
T num(const json& j, T fallback = 0) {
    return j.is_number() ? static_cast<T>(j.get<long long>()) : fallback;
}

void readTexts(const json& j, const char* key, std::unordered_map<uint16_t, std::string>& out) {
    const auto it = j.find(key);
    if (it == j.end() || !it->is_object()) return;
    for (const auto& [k, v] : it->items())
        if (v.is_string()) out[static_cast<uint16_t>(std::atoi(k.c_str()))] = v.get<std::string>();
}

} // namespace

const Entry* Pack::find(uint16_t species, uint8_t form) const {
    const Entry* base = nullptr;
    for (const auto& e : entries) {
        if (e.species != species) continue;
        if (e.form == form) return &e;
        if (e.form == 0) base = &e;
    }
    return base;   // formas que a Pokédex não separa (Vivillon, Unown...) usam a padrão
}

const char* familyOf(GameType g) {
    if (isSV(g))   return "sv";
    if (isSwSh(g)) return "swsh";
    if (isBDSP(g)) return "bdsp";
    if (isLGPE(g)) return "lgpe";
    if (isFRLG(g)) return "frlg";
    if (g == GameType::LA) return "la";
    return "za";
}

bool load(GameType g, const std::string& lang, Pack& out) {
    return loadNamed(familyOf(g), lang, out);
}

bool loadNamed(const std::string& family, const std::string& lang, Pack& out) {
    out = Pack{};
    out.family = family;

    json j;
    if (!readJson("romfs:/dex/" + out.family + ".json", j) || !j.contains("entries"))
        return false;

    for (const auto& a : j["entries"]) {
        if (!a.is_array() || a.size() < 12) continue;
        Entry e;
        e.species = num<uint16_t>(a[0]);
        e.form    = num<uint8_t>(a[1]);
        e.kind    = a[2].is_string() && !a[2].get<std::string>().empty() ? a[2].get<std::string>()[0] : 'b';
        if (a[3].is_array() && !a[3].empty()) {
            e.type1 = num<uint8_t>(a[3][0], 0xFF);
            e.type2 = a[3].size() > 1 ? num<uint8_t>(a[3][1], 0xFF) : e.type1;
        }
        for (int i = 0; i < 6 && a[4].is_array() && i < (int)a[4].size(); i++) e.stats[i] = num<uint8_t>(a[4][i]);
        if (a[5].is_array())
            for (const auto& ab : a[5])
                if (ab.is_array() && ab.size() >= 2) e.abilities.emplace_back(num<uint16_t>(ab[0]), num<int>(ab[1]) != 0);
        if (a[6].is_array() && a[6].size() >= 3) {
            e.hasBreeding = true;
            for (const auto& eg : a[6][0]) e.eggGroups.push_back(num<uint8_t>(eg));
            e.gender = num<uint8_t>(a[6][1]);
            e.hatchCycles = num<uint8_t>(a[6][2]);
        }
        if (a[7].is_array() && a[7].size() >= 5) {
            e.catchRate  = num<uint8_t>(a[7][0]);
            e.friendship = num<uint8_t>(a[7][1]);
            e.baseExp    = num<uint16_t>(a[7][2]);
            e.growth     = num<uint8_t>(a[7][3]);
            for (int i = 0; i < 6 && i < (int)a[7][4].size(); i++) e.evYield[i] = num<uint8_t>(a[7][4][i]);
        }
        if (a[8].is_array())
            for (const auto& ev : a[8])
                if (ev.is_array() && ev.size() >= 5)
                    e.evolutions.push_back({num<uint16_t>(ev[0]), num<uint8_t>(ev[1]), num<uint16_t>(ev[2]),
                                            num<uint8_t>(ev[3]), ev[4].is_string() ? ev[4].get<std::string>() : ""});
        if (a[9].is_array())
            for (const auto& p : a[9])
                if (p.is_array() && p.size() >= 3 && p[0].is_string())
                    e.places.push_back({p[0].get<std::string>(), num<uint8_t>(p[1]), num<uint8_t>(p[2])});
        if (a[10].is_object()) {
            const json& m = a[10];
            if (m.contains("l"))
                for (const auto& lm : m["l"])
                    if (lm.is_array() && lm.size() >= 2) e.levelMoves.push_back({num<uint16_t>(lm[0]), num<uint8_t>(lm[1])});
            auto ids = [&](const char* key, std::vector<uint16_t>& out) {
                if (m.contains(key)) for (const auto& id : m[key]) out.push_back(num<uint16_t>(id));
            };
            ids("m", e.machineMoves);
            ids("t", e.tutorMoves);
            ids("e", e.eggMoves);
        }
        if (a[11].is_array() && a[11].size() >= 2) {
            e.height = num<int>(a[11][0], -1);
            e.weight = num<int>(a[11][1], -1);
        }
        e.apiId = a.size() > 12 ? num<int>(a[12], e.species) : e.species;
        if (a.size() > 13 && a[13].is_string()) e.source = a[13].get<std::string>();
        out.entries.push_back(std::move(e));
    }

    if (j.contains("moves") && j["moves"].is_object())
        for (const auto& [k, v] : j["moves"].items())
            if (v.is_array() && v.size() >= 5)
                out.moves[static_cast<uint16_t>(std::atoi(k.c_str()))] =
                    {num<uint8_t>(v[0], 0xFF), num<uint8_t>(v[1]), num<uint8_t>(v[2]), num<uint8_t>(v[3]), num<uint8_t>(v[4])};

    // Descrições: o idioma do app quando tem texto oficial, senão o inglês.
    json t;
    if (readJson("romfs:/dex/texts/" + lang + "/" + out.family + ".json", t) ||
        readJson("romfs:/dex/texts/en/" + out.family + ".json", t)) {
        readTexts(t, "s", out.speciesText);
        readTexts(t, "a", out.abilityText);
        readTexts(t, "m", out.moveText);
    }

    out.loaded = true;
    return true;
}

} // namespace DexPack
