#include "save_dex.h"
#include "save_file.h"
#include "pokedex.h"

namespace SaveDex {

bool supported(GameType g) {
    return g != GameType::LA;
}

bool read(SaveFile& save, GameType g, uint16_t species, uint8_t form, uint8_t& state) {
    state = Unseen;
    if (!supported(g)) return false;
    return Pokedex::readState(save, species, form, state);
}

} // namespace SaveDex
