// PokeChest: os Jardins, como os do app de PC (web/src/Garden.tsx e gardenScene.ts).
//
// Cada box tem um jardim: um dos quatro cenários em pixel art (640x360, os mesmos do PC, desenhados por
// pixel-art/jardins/build.py), no horário do console, ampliado 2x para a tela inteira. Depois das quatro
// primeiras boxes os cenários voltam espelhados. Os Pokémon da box passeiam: andam até um ponto perto, param
// um pouco e escolhem outro, sem entrar na água.
//
// Botões (rótulos do Switch): L/R trocam a box; ZL/ZR trocam entre o save e o banco; direcional escolhe um
// morador (o nome aparece em cima) e A faz ele pular; B volta às boxes. As placas e o rodapé ficam
// escondidos: um toque na tela mostra, outro esconde.

#include "ui.h"
#include "i18n.h"
#include "species_converter.h"
#include <switch.h>
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <ctime>

namespace {

constexpr int ART_W = 640, ART_H = 360, SCALE = 2;   // a arte ampliada 2x cobre 1280x720 exatos
constexpr int SIZE = 96;                              // sprite de um morador, como no PC

struct Pond { float x, y, rx, ry; };
struct Scene {
    const char* key;         // arquivo e nome no i18n
    int walkTop, walkBottom; // faixa dos pés, em pixels da arte
    bool hasPond;
    Pond pond;
};

const Scene SCENES[4] = {
    {"prado",  192, 354, true,  {452, 224, 92, 34}},
    {"praia",  240, 354, false, {0, 0, 0, 0}},
    {"bosque", 188, 354, true,  {168, 234, 72, 28}},
    {"neve",   192, 354, true,  {456, 230, 92, 34}},
};

const Scene& sceneOf(int box) { return SCENES[box % 4]; }
bool mirroredOf(int box) { return (box / 4) % 2 == 1; }

bool inPond(const Scene& s, float x, float y) {
    if (!s.hasPond) return false;
    const float dx = (x - s.pond.x) / s.pond.rx, dy = (y - s.pond.y) / s.pond.ry;
    return dx * dx + dy * dy < 1.0f;
}

// O período do dia pela hora local do console, como o periodNow() do PC.
const char* periodNow() {
    int hour = -1;
    u64 now = 0;
    TimeCalendarTime cal{};
    TimeCalendarAdditionalInfo info{};
    if (R_SUCCEEDED(timeGetCurrentTime(TimeType_Default, &now)) &&
        R_SUCCEEDED(timeToCalendarTimeWithMyRule(now, &cal, &info)))
        hour = cal.hour;
    if (hour < 0) {
        const time_t t = time(nullptr);
        if (const tm* lt = localtime(&t)) hour = lt->tm_hour;
    }
    if (hour >= 5 && hour < 9) return "manha";
    if (hour >= 9 && hour < 17) return "dia";
    if (hour >= 17 && hour < 19) return "tarde";
    return "noite";
}

float frand() { return static_cast<float>(std::rand()) / static_cast<float>(RAND_MAX); }

} // namespace

// --- Abrir, trocar de box ---------------------------------------------------------------

void UI::openGarden() {
    // Começa na box em que o cursor está, do lado em que ele está.
    gardenPanel_ = cursor_.panel == Panel::Bank ? Panel::Bank : Panel::Game;
    gardenBox_ = cursor_.box;
    std::srand(static_cast<unsigned>(SDL_GetTicks()));
    loadGardenResidents();
    gardenHud_ = false;
    showGarden_ = true;
    gardenLast_ = SDL_GetTicks();
    markDirty();
}

void UI::loadGardenResidents() {
    gardenResidents_.clear();
    gardenSel_ = -1;
    std::vector<Pokemon> list;
    for (int slot = 0; slot < maxSlots(); slot++) {
        Pokemon p = getPokemonAt(gardenBox_, slot, gardenPanel_);
        if (!p.isEmpty()) list.push_back(p);
    }
    const int total = static_cast<int>(list.size());
    for (int i = 0; i < total; i++) {
        GardenResident r;
        r.pkm = list[i];
        // Espalhados pelo gramado, como no PC: x pela ordem, profundidade pela razão áurea.
        r.x = (i + 0.5f) / total;
        r.depth = std::fmod(i * 0.618f, 1.0f);
        r.tx = r.x;
        r.tdepth = r.depth;
        r.wait = frand() * 3.0f;
        r.facing = i % 2 ? -1 : 1;
        gardenResidents_.push_back(r);
    }
}

void UI::closeGarden() {
    showGarden_ = false;
    for (auto& [name, tex] : gardenTextures_)
        if (tex) SDL_DestroyTexture(tex);
    gardenTextures_.clear();
    gardenResidents_.clear();
}

void UI::stepGardenBox(int dir) {
    const int count = std::max(1, panelBoxCount(gardenPanel_));
    gardenBox_ = (gardenBox_ + dir + count) % count;
    loadGardenResidents();
}

void UI::handleGardenInput(const SDL_Event& event) {
    // Um toque na tela mostra ou esconde as placas e o rodapé.
    if (event.type == SDL_FINGERDOWN) {
        gardenHud_ = !gardenHud_;
        markDirty();
        return;
    }
    if (event.type == SDL_CONTROLLERAXISMOTION) {
        const auto axis = event.caxis.axis;
        if (axis == SDL_CONTROLLER_AXIS_TRIGGERLEFT || axis == SDL_CONTROLLER_AXIS_TRIGGERRIGHT) {
            const bool left = axis == SDL_CONTROLLER_AXIS_TRIGGERLEFT;
            const bool pressed = event.caxis.value > TRIGGER_DEADZONE;
            bool& was = left ? zlPressed_ : zrPressed_;
            // Save e banco (ou, com dois bancos abertos, o da esquerda e o da direita).
            if (pressed && !was) {
                const Panel next = left ? Panel::Game : Panel::Bank;
                if (next != gardenPanel_) {
                    gardenPanel_ = next;
                    gardenBox_ = std::min(gardenBox_, std::max(0, panelBoxCount(gardenPanel_) - 1));
                    loadGardenResidents();
                }
            }
            was = pressed;
        }
        return;
    }
    if (event.type != SDL_CONTROLLERBUTTONDOWN) return;

    const int n = static_cast<int>(gardenResidents_.size());
    // SDL nomeia os botões pela posição do Xbox: A é o B do Switch, B é o A.
    switch (event.cbutton.button) {
        case SDL_CONTROLLER_BUTTON_LEFTSHOULDER:  stepGardenBox(-1); break;
        case SDL_CONTROLLER_BUTTON_RIGHTSHOULDER: stepGardenBox(1);  break;
        case SDL_CONTROLLER_BUTTON_DPAD_LEFT:
        case SDL_CONTROLLER_BUTTON_DPAD_UP:
            if (n) gardenSel_ = gardenSel_ <= 0 ? n - 1 : gardenSel_ - 1;
            break;
        case SDL_CONTROLLER_BUTTON_DPAD_RIGHT:
        case SDL_CONTROLLER_BUTTON_DPAD_DOWN:
            if (n) gardenSel_ = gardenSel_ < 0 || gardenSel_ >= n - 1 ? 0 : gardenSel_ + 1;
            break;
        case SDL_CONTROLLER_BUTTON_B:   // A do Switch: o escolhido pula
            if (gardenSel_ >= 0 && gardenSel_ < n) gardenResidents_[gardenSel_].hopAt = SDL_GetTicks();
            break;
        case SDL_CONTROLLER_BUTTON_A:   // B do Switch: volta às boxes
            closeGarden();
            break;
        default: break;
    }
    markDirty();
}

// --- Movimento --------------------------------------------------------------------------

// Chamado a cada volta do laço enquanto o jardim está aberto: anda com os moradores e pede outro quadro.
void UI::updateGarden() {
    const uint32_t now = SDL_GetTicks();
    const float dt = std::min(0.1f, (now - gardenLast_) / 1000.0f);
    gardenLast_ = now;

    const Scene& scene = sceneOf(gardenBox_);
    const bool mirrored = mirroredOf(gardenBox_);
    const float top = std::max<float>(SIZE, scene.walkTop * SCALE);
    const float span = std::max(0.0f, std::min<float>(SCREEN_H - 8, scene.walkBottom * SCALE) - top);
    const float width = SCREEN_W - SIZE;

    for (auto& r : gardenResidents_) {
        const float dx = (r.tx - r.x) * width;
        const float distance = std::hypot(dx, (r.tdepth - r.depth) * span);
        r.walking = false;
        if (r.wait > 0) {
            r.wait -= dt;
        } else if (distance < 2.0f) {
            r.wait = 1.5f + frand() * 5.0f;
            // Passeios curtos: ninguém atravessa o jardim de uma vez.
            auto near = [](float v, float reach) { return std::clamp(v + (frand() - 0.5f) * reach, 0.0f, 1.0f); };
            const float nx = near(r.x, 0.4f), nd = near(r.depth, 0.6f);
            // Ninguém escolhe parar dentro d'água (o ponto dos pés, em pixels da arte).
            float artX = (nx * width + SIZE / 2.0f) / SCALE;
            if (mirrored) artX = ART_W - artX;
            if (!inPond(scene, artX, (top + nd * span) / SCALE)) { r.tx = nx; r.tdepth = nd; }
        } else {
            const float step = std::min(1.0f, (22.0f * SCALE * dt) / distance);
            r.x += (r.tx - r.x) * step;
            r.depth += (r.tdepth - r.depth) * step;
            if (std::fabs(dx) > 4.0f) r.facing = dx > 0 ? -1 : 1;
            r.walking = true;
        }
    }
    markDirty();   // o jardim está sempre vivo
}

// --- Desenho ----------------------------------------------------------------------------

void UI::drawGardenScreen() {
    const Scene& scene = sceneOf(gardenBox_);
    const bool mirrored = mirroredOf(gardenBox_);
    const char* period = periodNow();
    const bool night = std::string(period) == "noite";
    const float t = SDL_GetTicks() / 1000.0f;
    // Pixel art anda em passos: o que se mexe muda a 12 quadros por segundo, como no PC.
    const float life = std::floor(t * 12.0f) / 12.0f;

    // Cenário.
    const std::string file = std::string(scene.key) + "-" + period;
    SDL_Texture*& tex = gardenTextures_[file];
    if (!tex) tex = IMG_LoadTexture(renderer_, ("romfs:/gardens/" + file + ".png").c_str());
    if (tex) {
        const SDL_Rect dst = {0, 0, ART_W * SCALE, ART_H * SCALE};
        SDL_RenderCopyEx(renderer_, tex, nullptr, &dst, 0, nullptr, mirrored ? SDL_FLIP_HORIZONTAL : SDL_FLIP_NONE);
    }

    // O que se mexe por cima (paintLife do PC), em pixels da arte.
    auto dot = [&](SDL_Color c, float x, float y, int w = 1, int h = 1) {
        int ax = static_cast<int>(std::lround(x));
        if (mirrored) ax = ART_W - ax - w;
        drawRect(ax * SCALE, static_cast<int>(std::lround(y)) * SCALE, w * SCALE, h * SCALE, c);
    };
    const SDL_Color shine = night ? SDL_Color{143, 180, 240, 255} : SDL_Color{244, 255, 255, 255};
    if (std::string(scene.key) == "praia") {
        for (int i = 0; i < 26; i++) {
            if (std::sin(life * 1.4f + i * 2.3f) < 0.3f) continue;
            dot(shine, (i * 97) % ART_W + std::sin(life + i) * 3, 155 + (i * 13) % 52, 6);
        }
    } else if (scene.hasPond) {
        const Pond& p = scene.pond;
        for (int i = 0; i < 7; i++) {
            if (std::sin(life * 1.6f + i * 2.1f) < 0.2f) continue;
            dot(shine, p.x - p.rx * 0.55f + std::fmod(i * 37.0f, p.rx * 1.1f),
                p.y - p.ry * 0.35f + std::fmod(i * 11.0f, p.ry * 0.7f), 7);
        }
    }
    if (std::string(scene.key) == "neve") {
        for (int i = 0; i < 90; i++) {
            const int s = i % 4 ? 1 : 2;
            dot(SDL_Color{255, 255, 255, 255}, std::fmod(i * 71 + std::sin(life + i) * 8 + ART_W, ART_W),
                std::fmod(life * (10 + (i % 5) * 3) + i * 41, ART_H), s, s);
        }
    } else {
        const bool fireflies = night || std::string(period) == "tarde";
        for (int i = 0; i < (fireflies ? 20 : 6); i++) {
            const float x = (i * 101 + 40) % ART_W + std::sin(life * 0.6f + i * 3) * 16;
            const float y = scene.walkTop + (i * 37) % 140 + std::cos(life * 0.9f + i) * 9;
            if (fireflies) {
                if (std::sin(life * 2.4f + i * 1.7f) > -0.3f) {
                    dot(SDL_Color{248, 243, 154, 255}, x, y, 2, 2);
                    dot(SDL_Color{138, 138, 58, 255}, x - 1, y, 1, 2);
                    dot(SDL_Color{138, 138, 58, 255}, x + 2, y, 1, 2);
                }
            } else {
                const int open = std::sin(life * 9 + i) > 0 ? 3 : 1;
                const SDL_Color wing = i % 2 ? SDL_Color{255, 211, 92, 255} : SDL_Color{255, 255, 255, 255};
                dot(wing, x - open, y - 1, open, 3);
                dot(wing, x + 2, y - 1, open, 3);
                dot(SDL_Color{74, 58, 42, 255}, x, y - 1, 2, 4);
            }
        }
    }

    // Moradores, de trás para a frente (quem está mais embaixo fica por cima).
    const float top = std::max<float>(SIZE, scene.walkTop * SCALE);
    const float span = std::max(0.0f, std::min<float>(SCREEN_H - 8, scene.walkBottom * SCALE) - top);
    std::vector<int> order(gardenResidents_.size());
    for (size_t i = 0; i < order.size(); i++) order[i] = static_cast<int>(i);
    std::sort(order.begin(), order.end(),
              [&](int a, int b) { return gardenResidents_[a].depth < gardenResidents_[b].depth; });
    const uint32_t ms = SDL_GetTicks();
    for (int i : order) {
        auto& r = gardenResidents_[i];
        const int left = static_cast<int>(std::lround(r.x * (SCREEN_W - SIZE)));
        const int feet = static_cast<int>(std::lround(top + r.depth * span));
        const int y0 = feet - static_cast<int>(SIZE * 0.82f);
        // Sombra, e o passo de dois quadros de quem está andando.
        fillRounded(left + 30, y0 + SIZE - 20, 36, 6, 3, SDL_Color{0, 0, 0, 70});
        int lift = r.walking && ((ms / 210) % 2) ? 3 : 0;
        if (r.hopAt) {   // o pulo do A: sobe e volta em meio segundo
            const float h = (ms - r.hopAt) / 500.0f;
            if (h >= 1.0f) r.hopAt = 0;
            else lift += static_cast<int>(26.0f * std::sin(h * 3.14159f));
        }
        SDL_Texture* sprite = spriteFor(r.pkm.species(), r.pkm.form(), r.pkm.isShiny(), r.pkm.isEgg());
        if (sprite) {
            int tw = 0, th = 0;
            SDL_QueryTexture(sprite, nullptr, nullptr, &tw, &th);
            const float k = tw > 0 && th > 0 ? std::min(static_cast<float>(SIZE) / tw, static_cast<float>(SIZE) / th) : 1.0f;
            const int dw = static_cast<int>(tw * k), dh = static_cast<int>(th * k);
            const SDL_Rect dst = {left + (SIZE - dw) / 2, y0 + (SIZE - dh) / 2 - lift, dw, dh};
            SDL_RenderCopyEx(renderer_, sprite, nullptr, &dst, 0, nullptr,
                             r.facing < 0 ? SDL_FLIP_HORIZONTAL : SDL_FLIP_NONE);
        }
        // O escolhido mostra quem é, na plaquinha clara do PC.
        if (i == gardenSel_) {
            TTF_Font* f = uiFont(13, true);
            std::string label = r.pkm.isEgg() ? SpeciesName::get(0) : r.pkm.displayName();
            if (!r.pkm.isEgg()) label += " \xc2\xb7 " + i18n::get(StrKey::LvPrefix) + " " + std::to_string(r.pkm.level());
            const int w = textWidth(label, f) + 18, h = 24;
            const int lx = std::clamp(left + SIZE / 2 - w / 2, 4, SCREEN_W - w - 4), ly = std::max(4, y0 - lift - 6);
            drawRect(lx - 2, ly - 2, w + 4, h + 4, SDL_Color{74, 48, 32, 255});
            drawRect(lx, ly, w, h, SDL_Color{255, 241, 214, 255});
            drawText(label, lx + 9, ly + h / 2 - TTF_FontHeight(f) / 2, SDL_Color{58, 36, 20, 255}, f);
        }
    }

    // Só o jardim, até um toque na tela pedir as placas e o rodapé.
    if (!gardenHud_) {
        if (gardenResidents_.empty()) {
            TTF_Font* f = uiFont(15, true);
            const std::string text = i18n::get("garden_empty");
            const int w = textWidth(text, f) + 28, h = 36;
            fillRounded(SCREEN_W / 2 - w / 2, SCREEN_H - h - 24, w, h, 10, SDL_Color{0, 0, 0, 150});
            drawTextCentered(text, SCREEN_W / 2, SCREEN_H - 24 - h / 2, SDL_Color{255, 255, 255, 235}, f);
        }
        return;
    }

    // A plaquinha de madeira com o nome da box, como no PC.
    {
        TTF_Font* f = uiFont(14, true);
        const std::string name = panelBoxName(gardenPanel_, gardenBox_);
        const int w = textWidth(name, f) + 24, h = 30, x = 20, y = 20;
        drawRect(x, y + 4, w + 4, h + 4, SDL_Color{0, 0, 0, 80});
        drawRect(x, y, w + 4, h + 4, SDL_Color{74, 48, 32, 255});
        drawRect(x + 2, y + 2, w, h, SDL_Color{138, 92, 58, 255});
        drawRect(x + 2, y + 2, w, 2, SDL_Color{255, 255, 255, 48});
        drawText(name, x + 14, y + 2 + h / 2 - TTF_FontHeight(f) / 2, SDL_Color{255, 241, 214, 255}, f);
    }
    // Em cima à direita: de onde é a box, o cenário e quantos moram nela.
    {
        TTF_Font* f = uiFont(14, true);
        const std::string where = i18n::get(gardenPanel_ == Panel::Bank || isDualBankMode() ? StrKey::TabBank : StrKey::TabSave);
        const int n = static_cast<int>(gardenResidents_.size());
        const std::string text = where + " \xc2\xb7 " + i18n::get(("garden_scene_" + std::string(scene.key)).c_str()) +
                                 " \xc2\xb7 " + i18n::fmt(n == 1 ? "garden_resident_one" : "garden_residents", std::to_string(n));
        const int w = textWidth(text, f) + 28, h = 34;
        fillRounded(SCREEN_W - 20 - w, 20, w, h, h / 2, SDL_Color{0, 0, 0, 120});
        drawText(text, SCREEN_W - 20 - w + 14, 20 + h / 2 - TTF_FontHeight(f) / 2, SDL_Color{255, 255, 255, 235}, f);
    }
    if (gardenResidents_.empty()) {
        TTF_Font* f = uiFont(15, true);
        const std::string text = i18n::get("garden_empty");
        const int w = textWidth(text, f) + 28, h = 36;
        fillRounded(SCREEN_W / 2 - w / 2, FOOTER_Y - h - 24, w, h, 10, SDL_Color{0, 0, 0, 150});
        drawTextCentered(text, SCREEN_W / 2, FOOTER_Y - 24 - h / 2, SDL_Color{255, 255, 255, 235}, f);
    }

    const ButtonHint hints[] = {
        {"L R",     "hint_garden_box"},
        {"ZL ZR",   "hint_garden_side"},
        {HINT_DPAD, "hint_garden_pick"},
        {"A",       "hint_garden_hop"},
        {"B",       StrKey::HintClose},
    };
    drawFooterBar(hints, 5);
}
