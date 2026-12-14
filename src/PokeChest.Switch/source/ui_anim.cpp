// PokeChest: desenho dos sprites animados do Showdown (o download fica em anim_sprites.cpp, a leitura do GIF
// em gif_anim.cpp). Cada animação lida vira uma textura por quadro; ficam guardadas as mais recentes.

#include "ui.h"
#include "anim_sprites.h"
#include "gif_anim.h"
#include "json.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

namespace {

constexpr size_t ANIM_CACHE_MAX = 10;   // animações na memória (o painel e o resumo mostram uma por vez)

bool readFile(const std::string& path, std::vector<uint8_t>& out) {
    FILE* f = std::fopen(path.c_str(), "rb");
    if (!f) return false;
    std::fseek(f, 0, SEEK_END);
    const long n = std::ftell(f);
    std::fseek(f, 0, SEEK_SET);
    out.resize(n > 0 ? static_cast<size_t>(n) : 0);
    const bool ok = n > 0 && std::fread(out.data(), 1, out.size(), f) == out.size();
    std::fclose(f);
    return ok;
}

} // namespace

int UI::apiIdOf(uint16_t species, uint8_t form) {
    if (form == 0) return species;
    if (!apiIdsLoaded_) {
        apiIdsLoaded_ = true;
        std::vector<uint8_t> bytes;
        if (readFile("romfs:/dex/apiids.json", bytes)) {
            const auto j = nlohmann::json::parse(bytes.begin(), bytes.end(), nullptr, false);
            if (j.is_object())
                for (const auto& [k, v] : j.items())
                    if (v.is_number()) apiIds_[k] = v.get<int>();
        }
    }
    const auto it = apiIds_.find(std::to_string(species) + "-" + std::to_string(form));
    // Formas que a Pokédex não separa (padrões, cores) não têm sprite próprio: fica o parado.
    return it != apiIds_.end() ? it->second : 0;
}

void UI::freeAnimCache() {
    for (auto& [key, a] : animCache_)
        for (SDL_Texture* t : a.frames)
            if (t) SDL_DestroyTexture(t);
    animCache_.clear();
}

void UI::drawAnimSprite(int apiId, bool shiny, SDL_Texture* fallback, int cx, int cy, int size) {
    if (apiId <= 0) { drawSpriteFit(fallback, cx, cy, size); return; }
    const int key = apiId * 2 + (shiny ? 1 : 0);

    auto it = animCache_.find(key);
    if (it == animCache_.end()) {
        std::string path;
        const AnimSprites::Status st = AnimSprites::request(apiId, shiny, path);
        if (st == AnimSprites::Status::Pending) {
            animWanted_ = true;   // volta a perguntar no próximo quadro
            drawSpriteFit(fallback, cx, cy, size);
            return;
        }
        AnimTex anim;
        std::vector<uint8_t> bytes;
        GifAnim::Animation gif;
        if (st == AnimSprites::Status::Ready && readFile(path, bytes) &&
            GifAnim::decode(bytes.data(), bytes.size(), gif)) {
            anim.w = gif.width;
            anim.h = gif.height;
            for (size_t i = 0; i < gif.frames.size(); i++) {
                SDL_Texture* t = SDL_CreateTexture(renderer_, SDL_PIXELFORMAT_RGBA8888, SDL_TEXTUREACCESS_STATIC,
                                                   gif.width, gif.height);
                if (!t) break;
                SDL_UpdateTexture(t, nullptr, gif.frames[i].data(), gif.width * 4);
                SDL_SetTextureBlendMode(t, SDL_BLENDMODE_BLEND);
                anim.frames.push_back(t);
                anim.delays.push_back(gif.delaysMs[i]);
                anim.total += gif.delaysMs[i];
            }
        }
        anim.failed = anim.frames.empty();
        // Guarda as mais recentes: sai a usada há mais tempo.
        if (animCache_.size() >= ANIM_CACHE_MAX) {
            auto oldest = std::min_element(animCache_.begin(), animCache_.end(),
                [](const auto& a, const auto& b) { return a.second.usedAt < b.second.usedAt; });
            for (SDL_Texture* t : oldest->second.frames)
                if (t) SDL_DestroyTexture(t);
            animCache_.erase(oldest);
        }
        it = animCache_.emplace(key, std::move(anim)).first;
    }

    AnimTex& a = it->second;
    a.usedAt = SDL_GetTicks();
    if (a.failed || a.total <= 0) { drawSpriteFit(fallback, cx, cy, size); return; }

    // O quadro do momento.
    int t = static_cast<int>(SDL_GetTicks() % static_cast<uint32_t>(a.total));
    size_t frame = 0;
    while (frame + 1 < a.frames.size() && t >= a.delays[frame]) { t -= a.delays[frame]; frame++; }

    // Ampliado sem borrar: em escala inteira quando cabe pelo menos 2x, senão só o que couber.
    const float fit = static_cast<float>(size) / std::max(a.w, a.h);
    const float scale = fit >= 2.0f ? std::floor(fit) : std::min(fit, 1.5f);
    const int dw = static_cast<int>(a.w * scale), dh = static_cast<int>(a.h * scale);
    const SDL_Rect dst = {cx - dw / 2, cy - dh / 2, dw, dh};
    SDL_RenderCopy(renderer_, a.frames[frame], nullptr, &dst);
    animWanted_ = true;
}
