#pragma once
// PokeChest: decodificador de GIF animado, só o que os sprites do Showdown usam (paletas global e local,
// LZW, entrelaçado, transparência, descarte 0 a 3, tempo de cada quadro). O SDL_image do devkitPro (2.0.4)
// lê só o primeiro quadro de um GIF.
#include <cstdint>
#include <vector>

namespace GifAnim {

struct Animation {
    int width = 0, height = 0;
    std::vector<std::vector<uint32_t>> frames;   // RGBA8888 (R no byte mais alto), já compostos
    std::vector<int> delaysMs;                   // um por quadro
};

// Falso quando os bytes não são um GIF que ele entende.
bool decode(const uint8_t* data, size_t size, Animation& out);

} // namespace GifAnim
