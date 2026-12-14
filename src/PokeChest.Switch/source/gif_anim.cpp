#include "gif_anim.h"
#include <cstring>

namespace GifAnim {

namespace {

struct Reader {
    const uint8_t* p;
    const uint8_t* end;
    bool ok() const { return p <= end; }
    uint8_t u8() { return p < end ? *p++ : (p++, 0); }
    uint16_t u16() { const uint16_t lo = u8(); return static_cast<uint16_t>(lo | (u8() << 8)); }
    void skip(size_t n) { p += n; }
};

uint32_t rgba(const uint8_t* pal, int idx) {
    const uint8_t* c = pal + idx * 3;
    return (uint32_t(c[0]) << 24) | (uint32_t(c[1]) << 16) | (uint32_t(c[2]) << 8) | 0xFFu;
}

// Junta os sub-blocos de dados (tamanho + bytes, até um bloco de tamanho 0).
std::vector<uint8_t> readSubBlocks(Reader& r) {
    std::vector<uint8_t> out;
    while (r.ok()) {
        const uint8_t n = r.u8();
        if (n == 0) break;
        if (r.p + n > r.end) { r.p = r.end + 1; break; }
        out.insert(out.end(), r.p, r.p + n);
        r.skip(n);
    }
    return out;
}

// LZW do GIF: devolve os índices da paleta, `count` no máximo.
bool lzw(const std::vector<uint8_t>& data, int minCode, size_t count, std::vector<uint8_t>& out) {
    if (minCode < 2 || minCode > 8) return false;
    const int clear = 1 << minCode, stop = clear + 1;
    std::vector<uint16_t> prefix(4096);
    std::vector<uint8_t> suffix(4096), stack(4097);
    int codeSize = minCode + 1, next = clear + 2, prev = -1;
    uint8_t first = 0;
    uint32_t bits = 0;
    int nbits = 0;
    size_t pos = 0;
    out.clear();
    out.reserve(count);
    for (int i = 0; i < clear; i++) { prefix[i] = 0xFFFF; suffix[i] = static_cast<uint8_t>(i); }

    while (out.size() < count) {
        while (nbits < codeSize) {
            if (pos >= data.size()) return !out.empty();
            bits |= uint32_t(data[pos++]) << nbits;
            nbits += 8;
        }
        int code = static_cast<int>(bits & ((1u << codeSize) - 1));
        bits >>= codeSize;
        nbits -= codeSize;

        if (code == clear) { codeSize = minCode + 1; next = clear + 2; prev = -1; continue; }
        if (code == stop) break;
        if (prev < 0) {
            if (code >= clear) return false;
            out.push_back(static_cast<uint8_t>(code));
            first = static_cast<uint8_t>(code);
            prev = code;
            continue;
        }
        int in = code, sp = 0;
        if (code >= next) {           // código ainda não definido: KwKwK
            if (code > next) return false;
            stack[sp++] = first;
            code = prev;
        }
        while (code >= clear) {
            if (sp >= 4096) return false;
            stack[sp++] = suffix[code];
            code = prefix[code];
        }
        first = static_cast<uint8_t>(code);
        stack[sp++] = first;
        while (sp > 0 && out.size() < count) out.push_back(stack[--sp]);
        if (next < 4096) {
            prefix[next] = static_cast<uint16_t>(prev);
            suffix[next] = first;
            next++;
            if (next == (1 << codeSize) && codeSize < 12) codeSize++;
        }
        prev = in;
    }
    return true;
}

} // namespace

bool decode(const uint8_t* data, size_t size, Animation& out) {
    out = Animation{};
    if (size < 13 || std::memcmp(data, "GIF8", 4) != 0) return false;
    Reader r{data + 6, data + size};
    const int W = r.u16(), H = r.u16();
    const uint8_t flags = r.u8();
    r.u8();   // cor de fundo (o fundo é transparente para nós)
    r.u8();   // proporção
    if (W <= 0 || H <= 0 || W > 1024 || H > 1024) return false;
    std::vector<uint8_t> globalPal;
    if (flags & 0x80) {
        const int n = 2 << (flags & 7);
        if (r.p + n * 3 > r.end) return false;
        globalPal.assign(r.p, r.p + n * 3);
        r.skip(n * 3);
    }
    out.width = W;
    out.height = H;

    std::vector<uint32_t> canvas(static_cast<size_t>(W) * H, 0), saved;
    int delay = 100, transparent = -1, disposal = 0;

    while (r.ok() && r.p < r.end) {
        const uint8_t block = r.u8();
        if (block == 0x3B) break;                          // fim
        if (block == 0x21) {                               // extensão
            const uint8_t label = r.u8();
            if (label == 0xF9) {                           // controle gráfico: tempo, transparência, descarte
                const std::vector<uint8_t> gce = readSubBlocks(r);
                if (gce.size() >= 4) {
                    disposal = (gce[0] >> 2) & 7;
                    delay = (gce[1] | (gce[2] << 8)) * 10;
                    transparent = (gce[0] & 1) ? gce[3] : -1;
                }
            } else {
                readSubBlocks(r);
            }
            continue;
        }
        if (block != 0x2C) return !out.frames.empty();     // bloco desconhecido: fica com o que já leu

        const int fx = r.u16(), fy = r.u16(), fw = r.u16(), fh = r.u16();
        const uint8_t lflags = r.u8();
        std::vector<uint8_t> localPal;
        if (lflags & 0x80) {
            const int n = 2 << (lflags & 7);
            if (r.p + n * 3 > r.end) return !out.frames.empty();
            localPal.assign(r.p, r.p + n * 3);
            r.skip(n * 3);
        }
        const std::vector<uint8_t>& pal = localPal.empty() ? globalPal : localPal;
        const int palCount = static_cast<int>(pal.size() / 3);
        const int minCode = r.u8();
        const std::vector<uint8_t> lzwData = readSubBlocks(r);
        std::vector<uint8_t> idx;
        if (fw <= 0 || fh <= 0 || !lzw(lzwData, minCode, static_cast<size_t>(fw) * fh, idx)) {
            transparent = -1; disposal = 0; delay = 100;
            continue;
        }

        if (disposal == 3) saved = canvas;                 // voltar ao anterior: guarda antes de desenhar

        // Linhas na ordem do arquivo; no entrelaçado, as passadas 8, 8+4, 4+2 e 2+1.
        std::vector<int> rows;
        rows.reserve(fh);
        if (lflags & 0x40) {
            for (int y = 0; y < fh; y += 8) rows.push_back(y);
            for (int y = 4; y < fh; y += 8) rows.push_back(y);
            for (int y = 2; y < fh; y += 4) rows.push_back(y);
            for (int y = 1; y < fh; y += 2) rows.push_back(y);
        } else {
            for (int y = 0; y < fh; y++) rows.push_back(y);
        }
        for (int i = 0; i < fh; i++) {
            const int cy = fy + rows[i];
            if (cy < 0 || cy >= H) continue;
            for (int x = 0; x < fw; x++) {
                const size_t k = static_cast<size_t>(i) * fw + x;
                if (k >= idx.size()) break;
                const int c = idx[k];
                const int cx = fx + x;
                if (c == transparent || c >= palCount || cx < 0 || cx >= W) continue;
                canvas[static_cast<size_t>(cy) * W + cx] = rgba(pal.data(), c);
            }
        }
        out.frames.push_back(canvas);
        out.delaysMs.push_back(delay > 10 ? delay : 100);

        if (disposal == 2) {                               // limpa a área do quadro
            for (int y = fy; y < fy + fh && y < H; y++)
                for (int x = fx; x < fx + fw && x < W; x++)
                    if (x >= 0 && y >= 0) canvas[static_cast<size_t>(y) * W + x] = 0;
        } else if (disposal == 3 && !saved.empty()) {
            canvas = saved;
        }
        transparent = -1; disposal = 0; delay = 100;
        if (out.frames.size() >= 240) break;               // nenhum sprite tem tanto; limite de memória
    }
    return !out.frames.empty();
}

} // namespace GifAnim
