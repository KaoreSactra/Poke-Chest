#include "theme.h"
#include <cstdio>

// PokeChest: um tema só, o "Baú vivo" do app de PC (web/src/styles.css): noite, chapa, ouro.
static const Theme themes[THEME_COUNT] = {
    {
        .name            = "PokeChest",
        .bg              = {12, 13, 20, 255},      // --noite
        .panelBg         = {21, 23, 35, 255},      // --chapa
        .slotEmpty       = {24, 26, 39, 255},
        .slotFull        = {33, 37, 56, 255},
        .slotEgg         = {33, 37, 56, 255},
        .selected        = {244, 197, 98, 255},    // --ouro
        .selectedPos     = {91, 201, 122, 255},
        .text            = {242, 241, 234, 255},   // --texto
        .textDim         = {162, 166, 189, 255},   // --suave
        .textOnBadge     = {12, 13, 20, 255},
        .statusText      = {242, 241, 234, 255},
        .red             = {232, 62, 92, 255},     // vermelho do portal
        .goldLabel       = {244, 197, 98, 255},
        .genderMale      = {108, 164, 255, 255},
        .genderFemale    = {255, 128, 168, 255},
        .searchMatch     = {244, 197, 98, 255},
        .searchDim       = {12, 13, 20, 170},
        .partyMark       = {37, 194, 214, 255},

        .accent          = {244, 197, 98, 255},    // ouro: marca, cursor, página atual
        .accentSave      = {84, 160, 236, 255},    // azul do lado do save (o "Depósito" do PC)
        .accentBank      = {226, 158, 88, 255},    // âmbar do lado do banco (o "Cofre" do PC)
        .panelBorder     = {37, 39, 52, 255},      // --line sobre a chapa
        .divider         = {37, 39, 52, 255},
        .textMuted       = {112, 116, 140, 255},
        .cellBorder      = {48, 52, 76, 255},
        .cellCursor      = {46, 50, 76, 255},
        .cellEmptyBorder = {40, 43, 62, 255},
        .dot             = {48, 52, 76, 255},
        .buttonBg        = {29, 32, 49, 255},      // --chapa2
        .buttonBorder    = {44, 47, 66, 255},
        .keyCap          = {242, 241, 234, 255},
        .keyCapText      = {12, 13, 20, 255},
        .statusOk        = {91, 201, 122, 255},
        .statusWarn      = {244, 170, 60, 255},
        .alphaMark       = {232, 62, 92, 255},
        .shinyAlphaMark  = {176, 120, 255, 255},
        .badgeBg         = {72, 58, 30, 255},
        .miniDotEmpty    = {36, 39, 58, 255},
        .miniDotFull     = {120, 124, 152, 255},
        .eggMark         = {239, 230, 207, 255},
    },
};

const Theme& getTheme(int index) {
    if (index < 0 || index >= THEME_COUNT)
        return themes[0];
    return themes[index];
}

const char* getThemeName(int index) {
    if (index < 0 || index >= THEME_COUNT)
        return themes[0].name;
    return themes[index].name;
}

int loadThemeIndex(const std::string& basePath) {
    std::string path = basePath + "theme.cfg";
    FILE* f = std::fopen(path.c_str(), "rb");
    if (!f) return 0;
    uint8_t idx = 0;
    std::fread(&idx, 1, 1, f);
    std::fclose(f);
    if (idx >= THEME_COUNT) idx = 0;
    return idx;
}

void saveThemeIndex(const std::string& basePath, int index) {
    std::string path = basePath + "theme.cfg";
    FILE* f = std::fopen(path.c_str(), "wb");
    if (!f) return;
    uint8_t idx = static_cast<uint8_t>(index);
    std::fwrite(&idx, 1, 1, f);
    std::fclose(f);
}
