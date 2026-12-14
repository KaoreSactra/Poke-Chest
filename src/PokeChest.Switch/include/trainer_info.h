#pragma once
// O treinador dono de um save. Ficava em wondercard.h (cartões-presente, removidos no PokeChest).
#include <cstdint>
#include <string>

struct TrainerInfo {
    uint32_t id32 = 0;
    uint8_t  gender = 0;
    uint8_t  language = 0;
    uint8_t  gameVersion = 0; // SL=50, VL=51
    std::u16string otName;
    bool valid = false;
};
