#include "ui.h"
#include "i18n.h"
#include "species_types.h"
#include <algorithm>
#include <cmath>
#include <vector>
#include <cstdio>

// --- Fonts ---------------------------------------------------------------------

namespace {

bool readRomfsFile(const char* path, std::vector<uint8_t>& out) {
    FILE* f = fopen(path, "rb");
    if (!f) return false;
    fseek(f, 0, SEEK_END);
    const long n = ftell(f);
    fseek(f, 0, SEEK_SET);
    out.resize(n > 0 ? static_cast<size_t>(n) : 0);
    const bool ok = n > 0 && fread(out.data(), 1, out.size(), f) == out.size();
    fclose(f);
    if (!ok) out.clear();
    return ok;
}

TTF_Font* openMem(const std::vector<uint8_t>& data, int size) {
    if (data.empty()) return nullptr;
    return TTF_OpenFontRW(SDL_RWFromConstMem(data.data(), static_cast<int>(data.size())), 1, size);
}

} // namespace

void UI::loadBrandFonts() {
    const std::string& lang = i18n::currentLang();
    if (lang == "ja" || lang == "ko" || lang == "zh-Hans" || lang == "zh-Hant" || lang == "ru")
        return;   // o alfabeto deles não está nas fontes do PC
    brandFonts_ = readRomfsFile("romfs:/fonts/Outfit-Regular.ttf", fontOutfit_)
               && readRomfsFile("romfs:/fonts/Outfit-Bold.ttf", fontOutfitBold_)
               && readRomfsFile("romfs:/fonts/Unbounded-ExtraBold.ttf", fontTitle_);
}

TTF_Font* UI::uiFont(int size, bool bold) {
    if (!brandFonts_)
        return systemFont(size, bold);
    const int key = size * 2 + (bold ? 1 : 0);
    auto it = uiFonts_.find(key);
    if (it != uiFonts_.end())
        return it->second;
    TTF_Font* f = openMem(bold ? fontOutfitBold_ : fontOutfit_, size);
    if (!f)
        return systemFont(size, bold);
    uiFonts_[key] = f;
    fallbackOf_[f] = systemFont(size, bold);
    return f;
}

TTF_Font* UI::titleFont(int size) {
    if (!brandFonts_)
        return systemFont(size, true);
    auto it = titleFonts_.find(size);
    if (it != titleFonts_.end())
        return it->second;
    TTF_Font* f = openMem(fontTitle_, size);
    if (!f)
        return systemFont(size, true);
    titleFonts_[size] = f;
    fallbackOf_[f] = systemFont(size, true);
    return f;
}

// A fonte da marca quando ela tem todos os caracteres do texto; senão, a do console no mesmo tamanho.
TTF_Font* UI::fontFor(const std::string& text, TTF_Font* f) {
    auto fb = fallbackOf_.find(f);
    if (fb == fallbackOf_.end() || !fb->second)
        return f;
    const unsigned char* p = reinterpret_cast<const unsigned char*>(text.c_str());
    while (*p) {
        uint32_t cp;
        int n;
        if (*p < 0x80)                { cp = *p;        n = 1; }
        else if ((*p & 0xE0) == 0xC0) { cp = *p & 0x1F; n = 2; }
        else if ((*p & 0xF0) == 0xE0) { cp = *p & 0x0F; n = 3; }
        else                          { cp = *p & 0x07; n = 4; }
        for (int i = 1; i < n; i++) {
            if ((p[i] & 0xC0) != 0x80) return fb->second;   // UTF-8 quebrado: a do console lida melhor
            cp = (cp << 6) | (p[i] & 0x3F);
        }
        p += n;
        if (cp >= 0x20 && !TTF_GlyphIsProvided32(f, cp))
            return fb->second;
    }
    return f;
}

// --- Fundo "Baú vivo" ------------------------------------------------------------

namespace {

// As cores de tipo do app de PC (web/src/theme.ts), na numeração dos jogos (0 Normal ... 17 Fada).
constexpr SDL_Color TYPE_COLORS[18] = {
    {154, 154, 142, 255}, {201, 58, 58, 255},  {111, 168, 232, 255}, {165, 76, 194, 255},
    {207, 154, 42, 255},  {181, 159, 58, 255}, {152, 181, 31, 255},  {132, 89, 189, 255},
    {125, 143, 176, 255}, {239, 127, 34, 255}, {44, 142, 232, 255},  {76, 174, 79, 255},
    {229, 189, 18, 255},  {224, 51, 111, 255}, {37, 194, 214, 255},  {112, 71, 214, 255},
    {138, 106, 126, 255}, {232, 108, 188, 255},
};
// Sem Pokémon: as cores iniciais do PC (--t1 e --t2).
constexpr SDL_Color AMBIENT_T1 = {108, 124, 240, 255};
constexpr SDL_Color AMBIENT_T2 = {37, 194, 214, 255};

} // namespace

SDL_Color UI::typeColor(uint8_t type) const {
    return type < 18 ? TYPE_COLORS[type] : T().accent;
}

bool UI::typesOf(const Pokemon& pkm, uint8_t& t1, uint8_t& t2) const {
    if (pkm.isEmpty() || pkm.isEgg())
        return false;
    const SpeciesTypes::Pair types = SpeciesTypes::get(selectedGame_, pkm.species(), pkm.form());
    if (types.t1 >= 18)
        return false;
    t1 = types.t1;
    t2 = types.t2 < 18 ? types.t2 : types.t1;
    return true;
}

// O Pokémon sob o cursor na tela das boxes; fora dela, nenhum.
bool UI::ambientTypes(uint8_t& t1, uint8_t& t2) const {
    if (showDex_) {   // na Pokédex (das boxes ou da escolha de jogo), a espécie sob o cursor
        const DexPack::Entry* e = dexCurrent();
        if (!e || e->type1 >= 18) return false;
        t1 = e->type1;
        t2 = e->type2 < 18 ? e->type2 : e->type1;
        return true;
    }
    if (screen_ != AppScreen::MainView)
        return false;
    return typesOf(getPokemonAt(cursor_.box, cursor_.slot(gridCols()), cursor_.panel), t1, t2);
}

void UI::drawTintedCard(int x, int y, int w, int h, int r, SDL_Color c1, SDL_Color c2) {
    fillRounded(x, y, w, h, r, T().panelBg);
    fillRounded(x, y, w, h, r, SDL_Color{c1.r, c1.g, c1.b, 40});
    if (glowTex_) {
        const SDL_Rect clip = {x + 1, y + 1, w - 2, h - 2};
        SDL_RenderSetClipRect(renderer_, &clip);
        SDL_SetTextureColorMod(glowTex_, c2.r, c2.g, c2.b);
        SDL_SetTextureAlphaMod(glowTex_, 80);
        const int gw = std::max(w, h);
        const SDL_Rect g = {x + w - gw * 3 / 4, y - gw * 3 / 4, gw * 3 / 2, gw * 3 / 2};
        SDL_RenderCopy(renderer_, glowTex_, nullptr, &g);
        SDL_RenderSetClipRect(renderer_, nullptr);
    }
    strokeRounded(x, y, w, h, r, 1, SDL_Color{c1.r, c1.g, c1.b, 110});
}

void UI::drawAmbient() {
    if (!glowTex_) {
        // Um brilho branco redondo, opaco no centro e sumindo até a borda; a cor vem do color mod.
        constexpr int N = 128;
        SDL_Surface* s = SDL_CreateRGBSurfaceWithFormat(0, N, N, 32, SDL_PIXELFORMAT_RGBA32);
        if (!s) return;
        auto* px = static_cast<uint32_t*>(s->pixels);
        for (int y = 0; y < N; y++) {
            for (int x = 0; x < N; x++) {
                const float dx = (x + 0.5f) / N * 2 - 1, dy = (y + 0.5f) / N * 2 - 1;
                float a = 1.0f - std::sqrt(dx * dx + dy * dy) / 0.7f;   // some aos 70%, como no CSS
                a = a <= 0 ? 0 : a * a * (3 - 2 * a);
                px[y * (s->pitch / 4) + x] = SDL_MapRGBA(s->format, 255, 255, 255, static_cast<uint8_t>(a * 255));
            }
        }
        glowTex_ = SDL_CreateTextureFromSurface(renderer_, s);
        SDL_FreeSurface(s);
        if (!glowTex_) return;
        SDL_SetTextureBlendMode(glowTex_, SDL_BLENDMODE_BLEND);
    }
    SDL_Color c1 = AMBIENT_T1, c2 = AMBIENT_T2;
    uint8_t t1, t2;
    if (ambientTypes(t1, t2)) { c1 = TYPE_COLORS[t1]; c2 = TYPE_COLORS[t2]; }

    // Mesmas posições do PC, na tela de 1280x720: em cima à direita (22%) e embaixo à esquerda (16%).
    auto glow = [&](SDL_Color c, int cx, int cy, int w, int h, uint8_t alpha) {
        SDL_SetTextureColorMod(glowTex_, c.r, c.g, c.b);
        SDL_SetTextureAlphaMod(glowTex_, alpha);
        const SDL_Rect dst = {cx - w, cy - h, w * 2, h * 2};
        SDL_RenderCopy(renderer_, glowTex_, nullptr, &dst);
    };
    glow(c1, SCREEN_W * 85 / 100, -72, 960, 540, 64);
    glow(c2, 0, SCREEN_H + 72, 750, 540, 46);
}

TTF_Font* UI::systemFont(int size, bool bold) {
    // Synthetic bold thickens every stroke by the same amount, and below 14px
    // that closes up dense kanji (鼻, 顔, 識 become solid shapes). So in the
    // languages written with them, small bold text is drawn regular - which is
    // what the console's own Japanese interface does at those sizes.
    if (bold && size < 14) {
        const std::string& lang = i18n::currentLang();
        if (lang == "ja" || lang == "ko" || lang == "zh-Hans" || lang == "zh-Hant")
            bold = false;
    }
    const int key = size * 2 + (bold ? 1 : 0);
    auto it = sysFonts_.find(key);
    if (it != sysFonts_.end())
        return it->second;

    // The system font init() checked; the only one there is.
    TTF_Font* f = nullptr;
    if (fontData_)
        f = TTF_OpenFontRW(SDL_RWFromMem(fontData_, static_cast<int>(fontDataSize_)), 1, size);
    if (f && bold)
        TTF_SetFontStyle(f, TTF_STYLE_BOLD);

    // A size that will not open falls back to the 14px regular that init()
    // opened first, rather than leaving every caller to check for null.
    if (!f) {
        auto fb = sysFonts_.find(14 * 2);
        return fb != sysFonts_.end() ? fb->second : nullptr;
    }
    sysFonts_[key] = f;
    return f;
}

void UI::closeUiFonts() {
    for (auto* cache : {&uiFonts_, &sysFonts_, &titleFonts_}) {
        for (auto& [key, f] : *cache)
            if (f) TTF_CloseFont(f);
        cache->clear();
    }
    fallbackOf_.clear();
}

int UI::textWidth(const std::string& text, TTF_Font* f) {
    if (!f || text.empty()) return 0;
    int w = 0, h = 0;
    TTF_SizeUTF8(fontFor(text, f), text.c_str(), &w, &h);
    return w;
}

namespace {

// Byte length of the UTF-8 sequence starting with `lead`.
int utf8Len(unsigned char lead) {
    if (lead < 0x80)           return 1;
    if ((lead & 0xE0) == 0xC0) return 2;
    if ((lead & 0xF0) == 0xE0) return 3;
    if ((lead & 0xF8) == 0xF0) return 4;
    return 1;
}

} // anonymous namespace

std::string UI::fitText(const std::string& text, TTF_Font* f, int maxW) {
    if (textWidth(text, f) <= maxW) return text;
    // Code point boundaries, so a cut never lands inside a multi-byte glyph.
    std::vector<size_t> ends;
    for (size_t i = 0; i < text.size(); ) {
        i += utf8Len(static_cast<unsigned char>(text[i]));
        ends.push_back(std::min(i, text.size()));
    }
    for (int n = static_cast<int>(ends.size()) - 1; n > 0; n--) {
        std::string cut = text.substr(0, ends[n - 1]) + "...";
        if (textWidth(cut, f) <= maxW) return cut;
    }
    return "...";
}

int UI::measureTextTracked(const std::string& text, TTF_Font* f, int tracking) {
    int w = 0, n = 0;
    for (size_t i = 0; i < text.size(); ) {
        const int len = utf8Len(static_cast<unsigned char>(text[i]));
        w += textWidth(text.substr(i, len), f);
        i += len;
        n++;
    }
    return n > 1 ? w + tracking * (n - 1) : w;
}

int UI::drawTextTracked(const std::string& text, int x, int y, SDL_Color color,
                        TTF_Font* f, int tracking) {
    const int startX = x;
    for (size_t i = 0; i < text.size(); ) {
        const int len = utf8Len(static_cast<unsigned char>(text[i]));
        const std::string cp = text.substr(i, len);
        drawText(cp, x, y, color, f);
        x += textWidth(cp, f);
        i += len;
        if (i < text.size()) x += tracking;
    }
    return x - startX;
}

// --- Circular icons ------------------------------------------------------------

// Blits a square icon as a disc. SDL has no circular clip, so the square is
// masked by painting everything outside the circle back in the known background
// colour, which works because every place this is used sits on a flat opaque
// fill. The type icons are full-bleed squares whose glyphs all stay inside 88%
// of the radius, so nothing meaningful is cropped.
//
// Pixels straddling the boundary are painted with partial alpha in proportion
// to how much of them falls outside, which gives a smooth edge instead of a
// stepped one. Coverage is measured from the distance to the centre rather than
// per scanline, so the top and bottom of the disc are as clean as the sides.
// The per-pixel loop is fine here: this runs once per card, not per frame.
void blitDisc(SDL_Renderer* r, SDL_Texture* tex, int cx, int cy, int rad, SDL_Color bg) {
    if (!tex || rad <= 0) return;

    SDL_Rect dst = {cx - rad, cy - rad, rad * 2, rad * 2};
    SDL_RenderCopy(r, tex, nullptr, &dst);

    SDL_SetRenderDrawBlendMode(r, SDL_BLENDMODE_BLEND);
    for (int py = cy - rad; py < cy + rad; py++) {
        const double dy = py + 0.5 - cy;
        for (int px = cx - rad; px < cx + rad; px++) {
            const double dx = px + 0.5 - cx;
            const double dist = std::sqrt(dx * dx + dy * dy);

            // 1 = wholly inside the disc, 0 = wholly outside, between = the
            // fraction of the pixel the disc covers.
            const double covered = rad + 0.5 - dist;
            if (covered >= 1.0) continue;

            const int alpha = (covered <= 0.0)
                ? 255
                : static_cast<int>((1.0 - covered) * 255.0 + 0.5);
            SDL_SetRenderDrawColor(r, bg.r, bg.g, bg.b, static_cast<Uint8>(alpha));
            SDL_RenderDrawPoint(r, px, py);
        }
    }
}

// --- Rounded shapes ------------------------------------------------------------
//
// SDL2 has no rounded rectangles. Each corner is a small white texture holding
// the top-left quarter of a disc (or of a ring, for outlines), with its edge
// anti-aliased by supersampling; the four corners are that texture flipped, and
// the straight parts are plain rects. Colour comes from the texture's colour and
// alpha mods, so one texture serves every colour.

SDL_Texture* UI::cornerTexture(int radius, int stroke) {
    const uint32_t key = uint32_t(radius) | (uint32_t(stroke) << 16);
    auto it = cornerCache_.find(key);
    if (it != cornerCache_.end())
        return it->second;

    SDL_Surface* surf = SDL_CreateRGBSurfaceWithFormat(0, radius, radius, 32,
                                                       SDL_PIXELFORMAT_RGBA32);
    if (!surf) {
        cornerCache_[key] = nullptr;
        return nullptr;
    }

    constexpr int SS = 4;  // 4x4 samples per pixel
    // CORNER_MASK is the outside of the arc instead of the inside: painted in
    // a background colour it rounds off whatever square is underneath.
    const bool mask = (stroke == CORNER_MASK);
    const double outer = radius;
    const double inner = (stroke > 0 && !mask) ? radius - stroke : -1.0;
    Uint32* px = static_cast<Uint32*>(surf->pixels);
    const int pitch = surf->pitch / 4;
    for (int y = 0; y < radius; y++) {
        for (int x = 0; x < radius; x++) {
            int hits = 0;
            for (int sy = 0; sy < SS; sy++) {
                for (int sx = 0; sx < SS; sx++) {
                    // Distance from the corner's centre of curvature, which is
                    // the bottom-right of this top-left quarter.
                    const double dx = radius - (x + (sx + 0.5) / SS);
                    const double dy = radius - (y + (sy + 0.5) / SS);
                    const double d = std::sqrt(dx * dx + dy * dy);
                    if (d <= outer && d > inner) hits++;
                }
            }
            if (mask) hits = SS * SS - hits;
            const Uint8 a = static_cast<Uint8>(hits * 255 / (SS * SS));
            px[y * pitch + x] = SDL_MapRGBA(surf->format, 255, 255, 255, a);
        }
    }

    SDL_Texture* tex = SDL_CreateTextureFromSurface(renderer_, surf);
    SDL_FreeSurface(surf);
    if (tex) SDL_SetTextureBlendMode(tex, SDL_BLENDMODE_BLEND);
    cornerCache_[key] = tex;
    return tex;
}

void UI::freeShapeCache() {
    for (auto& [key, tex] : cornerCache_)
        if (tex) SDL_DestroyTexture(tex);
    cornerCache_.clear();
}

namespace {

void drawCorners(SDL_Renderer* r, SDL_Texture* tex, int x, int y, int w, int h,
                 int radius, SDL_Color c) {
    SDL_SetTextureColorMod(tex, c.r, c.g, c.b);
    SDL_SetTextureAlphaMod(tex, c.a);
    const SDL_Rect tl = {x, y, radius, radius};
    const SDL_Rect tr = {x + w - radius, y, radius, radius};
    const SDL_Rect bl = {x, y + h - radius, radius, radius};
    const SDL_Rect br = {x + w - radius, y + h - radius, radius, radius};
    SDL_RenderCopyEx(r, tex, nullptr, &tl, 0, nullptr, SDL_FLIP_NONE);
    SDL_RenderCopyEx(r, tex, nullptr, &tr, 0, nullptr, SDL_FLIP_HORIZONTAL);
    SDL_RenderCopyEx(r, tex, nullptr, &bl, 0, nullptr, SDL_FLIP_VERTICAL);
    SDL_RenderCopyEx(r, tex, nullptr, &br, 0, nullptr,
                     static_cast<SDL_RendererFlip>(SDL_FLIP_HORIZONTAL | SDL_FLIP_VERTICAL));
}

} // anonymous namespace

void UI::fillRounded(int x, int y, int w, int h, int radius, SDL_Color c) {
    if (w <= 0 || h <= 0) return;
    radius = std::min({radius, w / 2, h / 2});
    SDL_Texture* tex = radius > 0 ? cornerTexture(radius, 0) : nullptr;
    if (!tex) {
        drawRect(x, y, w, h, c);
        return;
    }
    drawCorners(renderer_, tex, x, y, w, h, radius, c);
    drawRect(x + radius, y, w - 2 * radius, h, c);
    drawRect(x, y + radius, radius, h - 2 * radius, c);
    drawRect(x + w - radius, y + radius, radius, h - 2 * radius, c);
}

void UI::strokeRounded(int x, int y, int w, int h, int radius, int stroke, SDL_Color c) {
    if (w <= 0 || h <= 0 || stroke <= 0) return;
    radius = std::min({radius, w / 2, h / 2});
    SDL_Texture* tex = radius > 0 ? cornerTexture(radius, stroke) : nullptr;
    if (!tex) {
        drawRectOutline(x, y, w, h, c, stroke);
        return;
    }
    drawCorners(renderer_, tex, x, y, w, h, radius, c);
    drawRect(x + radius, y, w - 2 * radius, stroke, c);
    drawRect(x + radius, y + h - stroke, w - 2 * radius, stroke, c);
    drawRect(x, y + radius, stroke, h - 2 * radius, c);
    drawRect(x + w - stroke, y + radius, stroke, h - 2 * radius, c);
}

void UI::dashRounded(int x, int y, int w, int h, int radius, SDL_Color c,
                       int dash, int gap) {
    if (w <= 0 || h <= 0) return;
    radius = std::min({radius, w / 2, h / 2});
    if (SDL_Texture* tex = radius > 0 ? cornerTexture(radius, 1) : nullptr)
        drawCorners(renderer_, tex, x, y, w, h, radius, c);

    // Dashes laid from the middle of each edge outwards, so both ends of an
    // edge meet its corners the same way.
    auto hLine = [&](int yy) {
        const int x0 = x + radius, x1 = x + w - radius;
        const int period = dash + gap;
        const int len = x1 - x0;
        const int offset = (len % period) / 2;
        for (int px = x0 + offset; px < x1; px += period)
            drawRect(px, yy, std::min(dash, x1 - px), 1, c);
    };
    auto vLine = [&](int xx) {
        const int y0 = y + radius, y1 = y + h - radius;
        const int period = dash + gap;
        const int len = y1 - y0;
        const int offset = (len % period) / 2;
        for (int py = y0 + offset; py < y1; py += period)
            drawRect(xx, py, 1, std::min(dash, y1 - py), c);
    };
    hLine(y);
    hLine(y + h - 1);
    vLine(x);
    vLine(x + w - 1);
}

void UI::blitRounded(SDL_Texture* tex, int x, int y, int w, int h, int radius, SDL_Color bg) {
    if (!tex || w <= 0 || h <= 0) return;
    SDL_Rect dst = {x, y, w, h};
    SDL_RenderCopy(renderer_, tex, nullptr, &dst);
    radius = std::min({radius, w / 2, h / 2});
    if (SDL_Texture* m = radius > 0 ? cornerTexture(radius, CORNER_MASK) : nullptr)
        drawCorners(renderer_, m, x, y, w, h, radius, bg);
}

void UI::fillDisc(int cx, int cy, int radius, SDL_Color c) {
    if (radius <= 0) return;
    fillRounded(cx - radius, cy - radius, radius * 2, radius * 2, radius, c);
}

void UI::fillArrow(float cx, float cy, float size, ArrowDir dir, SDL_Color c) {
    const float h = size / 2.0f;
    SDL_FPoint p[3];
    switch (dir) {
        case ArrowDir::Left:  p[0] = {cx - h, cy}; p[1] = {cx + h, cy - h}; p[2] = {cx + h, cy + h}; break;
        case ArrowDir::Right: p[0] = {cx + h, cy}; p[1] = {cx - h, cy - h}; p[2] = {cx - h, cy + h}; break;
        case ArrowDir::Up:    p[0] = {cx, cy - h}; p[1] = {cx - h, cy + h}; p[2] = {cx + h, cy + h}; break;
        case ArrowDir::Down:  p[0] = {cx, cy + h}; p[1] = {cx - h, cy - h}; p[2] = {cx + h, cy - h}; break;
    }
    SDL_Vertex v[3];
    for (int i = 0; i < 3; i++)
        v[i] = {p[i], c, {0, 0}};
    SDL_RenderGeometry(renderer_, nullptr, v, 3, nullptr, 0);
}
