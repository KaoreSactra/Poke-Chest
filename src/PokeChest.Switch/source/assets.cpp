#include "assets.h"
#include "gts.h"
#include "json.hpp"

#include <switch.h>
#include <curl/curl.h>
#include <minizip/unzip.h>
#include <sys/stat.h>
#include <algorithm>
#include <atomic>
#include <cstdio>
#include <cstring>
#include <deque>
#include <mutex>
#include <set>
#include <unordered_map>
#include <vector>

namespace Assets {

namespace {

// O commit do pkHouse de onde este app partiu: os nomes dos arquivos são os que o código espera.
#define ART_COMMIT "4454f14fb256600284e010927cda591a22971485"
const char* const ART_URL = "https://codeload.github.com/Insektaure/pkHouse/zip/" ART_COMMIT;
const char* const ART_PREFIX = "pkHouse-" ART_COMMIT "/romfs/";
const char* const ART_FOLDERS[] = {"balls/", "ribbons/", "sprites/", "sprites_shiny/", "types/"};
const char* const TEXT_URL = "https://raw.githubusercontent.com/PokeAPI/api-data/master/data/api/v2/";

constexpr size_t MAX_TEXT = 2 * 1024 * 1024;

std::string g_base, g_dir;
bool g_inRomfs = false, g_ready = false;

struct Job { char kind; int id; std::string lang, family; };
std::mutex g_mutex;
std::deque<Job> g_queue;
std::set<std::string> g_busy, g_failed;                  // por arquivo
std::unordered_map<std::string, std::string> g_texts;    // já lidos do SD
Thread g_thread;
bool g_threadLive = false;
std::atomic<bool> g_running{false}, g_stop{false};
bool g_networkTried = false, g_networkUp = false;

bool exists(const std::string& p) { struct stat st; return stat(p.c_str(), &st) == 0; }

bool readAll(const std::string& p, std::string& out) {
    FILE* f = std::fopen(p.c_str(), "rb");
    if (!f) return false;
    out.clear();
    char buf[4096];
    size_t n;
    while ((n = std::fread(buf, 1, sizeof(buf), f)) > 0) out.append(buf, n);
    std::fclose(f);
    return true;
}

bool writeAll(const std::string& p, const std::string& data) {
    const std::string part = p + ".part";
    FILE* f = std::fopen(part.c_str(), "wb");
    if (!f) return false;
    const bool wrote = std::fwrite(data.data(), 1, data.size(), f) == data.size();
    if (std::fclose(f) != 0 || !wrote) { std::remove(part.c_str()); return false; }
    std::remove(p.c_str());
    return std::rename(part.c_str(), p.c_str()) == 0;
}

void common(CURL* c, const std::string& url) {
    curl_easy_setopt(c, CURLOPT_URL, url.c_str());
    curl_easy_setopt(c, CURLOPT_USERAGENT, APP_NAME "/" APP_VERSION);
    curl_easy_setopt(c, CURLOPT_NOSIGNAL, 1L);
    curl_easy_setopt(c, CURLOPT_FAILONERROR, 1L);
    curl_easy_setopt(c, CURLOPT_PROTOCOLS, CURLPROTO_HTTPS);
    curl_easy_setopt(c, CURLOPT_CONNECTTIMEOUT_MS, 15000L);
    curl_easy_setopt(c, CURLOPT_LOW_SPEED_LIMIT, 512L);   // parado por 30 s: desiste
    curl_easy_setopt(c, CURLOPT_LOW_SPEED_TIME, 30L);
    const std::string ca = Gts::caBundlePath();
    if (!ca.empty()) curl_easy_setopt(c, CURLOPT_CAINFO, ca.c_str());
    curl_easy_setopt(c, CURLOPT_SSL_VERIFYPEER, 1L);
    curl_easy_setopt(c, CURLOPT_SSL_VERIFYHOST, 2L);
}

size_t toFile(char* d, size_t size, size_t n, void* f) { return std::fwrite(d, size, n, static_cast<FILE*>(f)) * size; }

size_t toText(char* d, size_t size, size_t n, void* out) {
    auto* s = static_cast<std::string*>(out);
    if (s->size() + size * n > MAX_TEXT) return 0;
    s->append(d, size * n);
    return size * n;
}

int onProgress(void* cb, curl_off_t total, curl_off_t now, curl_off_t, curl_off_t) {
    static uint64_t last = 0;
    const uint64_t t = armTicksToNs(armGetSystemTick()) / 1000000;
    if (t - last < 150) return 0;
    last = t;
    // O GitHub monta o zip na hora e não diz o tamanho: usa o conhecido (cerca de 10 MB).
    const double size = total > 0 ? static_cast<double>(total) : 10.2e6;
    (*static_cast<const std::function<void(int, float)>*>(cb))(0, static_cast<float>(std::min(1.0, now / size)));
    return 0;
}

// --- Descrições ---------------------------------------------------------------------------

std::string apiLanguage(const std::string& lang) {
    if (lang == "zh-Hans") return "zh-hans";
    if (lang == "zh-Hant") return "zh-hant";
    for (const char* known : {"ja", "ko", "fr", "de", "es", "it"})
        if (lang == known) return lang;
    return "en";   // pt, nl e ru não têm texto oficial
}

std::vector<std::string> versionsOf(const std::string& family) {
    if (family == "sv")   return {"scarlet", "violet"};
    if (family == "za")   return {"legends-za"};
    if (family == "la")   return {"legends-arceus"};
    if (family == "swsh") return {"sword", "shield"};
    if (family == "bdsp") return {"brilliant-diamond", "shining-pearl"};
    if (family == "lgpe") return {"lets-go-pikachu", "lets-go-eevee"};
    if (family == "frlg") return {"firered", "leafgreen"};
    return {};
}

std::string nameIn(const nlohmann::json& entry, const char* key) {
    const auto it = entry.find(key);
    if (it == entry.end() || !it->is_object()) return "";
    const auto name = it->find("name");
    return name != it->end() && name->is_string() ? name->get<std::string>() : "";
}

// As quebras de linha do jogo viram espaço (somem em japonês e chinês); o hífen de quebra some.
std::string clean(const std::string& raw, bool noSpaces) {
    std::string out;
    for (size_t i = 0; i < raw.size(); i++) {
        const char c = raw[i];
        if (c == '\xc2' && i + 1 < raw.size() && raw[i + 1] == '\xad') {
            i++;
            while (i + 1 < raw.size() && (raw[i + 1] == '\n' || raw[i + 1] == '\f')) i++;
            continue;
        }
        if (c == '\n' || c == '\f' || c == '\r' || c == ' ') {
            if (noSpaces && c != ' ') continue;
            if (!out.empty() && out.back() != ' ') out += ' ';
            continue;
        }
        out += c;
    }
    while (!out.empty() && out.back() == ' ') out.pop_back();
    return out;
}

std::string pick(const nlohmann::json& entries, const std::string& lang, const std::string& family) {
    const auto versions = versionsOf(family);
    std::string newest;
    for (const auto& e : entries) {
        if (!e.is_object() || nameIn(e, "language") != lang) continue;
        const auto text = e.find("flavor_text");
        if (text == e.end() || !text->is_string()) continue;
        newest = text->get<std::string>();   // em ordem de versão: fica o mais novo
        const std::string version = nameIn(e, "version");
        for (const auto& v : versions)
            if (version == v) return newest;
    }
    return newest;
}

std::string textFile(const Job& j) {
    std::string name = g_dir + "texts/" + j.lang + "-" + j.kind + std::to_string(j.id);
    if (j.kind == 's') name += "-" + j.family;
    return name + ".txt";
}

void fetchText(const Job& j) {
    const std::string file = textFile(j);
    const std::string url = std::string(TEXT_URL) + (j.kind == 's' ? "pokemon-species/" : "ability/")
                          + std::to_string(j.id) + "/index.json";
    std::string body, out;
    bool ok = false;
    if (CURL* c = curl_easy_init()) {
        common(c, url);
        curl_easy_setopt(c, CURLOPT_TIMEOUT_MS, 20000L);
        curl_easy_setopt(c, CURLOPT_WRITEFUNCTION, toText);
        curl_easy_setopt(c, CURLOPT_WRITEDATA, &body);
        ok = curl_easy_perform(c) == CURLE_OK;
        curl_easy_cleanup(c);
    }
    if (ok) {
        const auto json = nlohmann::json::parse(body, nullptr, false);
        const auto entries = json.is_object() ? json.find("flavor_text_entries") : json.end();
        ok = json.is_object() && entries != json.end() && entries->is_array();
        if (ok) {
            out = pick(*entries, j.lang, j.family);
            const bool english = out.empty();
            if (english) out = pick(*entries, "en", j.family);
            out = clean(out, !english && (j.lang == "ja" || j.lang.rfind("zh", 0) == 0));
            writeAll(file, out);
        }
    }
    std::lock_guard<std::mutex> lock(g_mutex);
    if (ok) g_texts[file] = out;
    else g_failed.insert(file);
}

void worker(void*) {
    while (!g_stop.load()) {
        Job job;
        {
            std::lock_guard<std::mutex> lock(g_mutex);
            if (g_queue.empty()) break;
            job = g_queue.front();
            g_queue.pop_front();
        }
        fetchText(job);
        std::lock_guard<std::mutex> lock(g_mutex);
        g_busy.erase(textFile(job));
    }
    g_running.store(false);
}

void kick() {
    if (g_running.load()) return;
    if (g_threadLive) {
        threadWaitForExit(&g_thread);
        threadClose(&g_thread);
        g_threadLive = false;
    }
    g_running.store(true);
    Result rc = threadCreate(&g_thread, worker, nullptr, nullptr, 256 * 1024, 0x3B, -2);
    if (R_SUCCEEDED(rc)) {
        rc = threadStart(&g_thread);
        if (R_FAILED(rc)) threadClose(&g_thread);
    }
    if (R_FAILED(rc)) { g_running.store(false); return; }
    g_threadLive = true;
}

} // namespace

void init(const std::string& basePath) {
    g_base = basePath;
    g_dir = basePath + "assets/";
    g_inRomfs = exists("romfs:/sprites/001.png");
    std::string marker;
    g_ready = g_inRomfs || (readAll(g_dir + "artes.txt", marker) && marker == ART_COMMIT);
    mkdir(g_dir.c_str(), 0755);
    mkdir((g_dir + "texts").c_str(), 0755);
}

bool ready() { return g_ready; }

std::string path(const std::string& relative) { return (g_inRomfs ? std::string("romfs:/") : g_dir) + relative; }

bool download(const std::function<void(int, float)>& progress, std::string& error) {
    if (!Gts::startNetwork(g_base)) { error = Gts::lastError(); return false; }
    const std::string zipPath = g_dir + "artes.zip";
    FILE* f = std::fopen(zipPath.c_str(), "wb");
    if (!f) { error = "SD"; return false; }
    CURLcode rc = CURLE_FAILED_INIT;
    if (CURL* c = curl_easy_init()) {
        common(c, ART_URL);
        curl_easy_setopt(c, CURLOPT_WRITEFUNCTION, toFile);
        curl_easy_setopt(c, CURLOPT_WRITEDATA, f);
        curl_easy_setopt(c, CURLOPT_NOPROGRESS, 0L);
        curl_easy_setopt(c, CURLOPT_XFERINFOFUNCTION, onProgress);
        curl_easy_setopt(c, CURLOPT_XFERINFODATA, &progress);
        rc = curl_easy_perform(c);
        curl_easy_cleanup(c);
    }
    const bool closed = std::fclose(f) == 0;
    if (rc != CURLE_OK || !closed) {
        std::remove(zipPath.c_str());
        error = rc != CURLE_OK ? curl_easy_strerror(rc) : "SD";
        return false;
    }

    for (const char* folder : ART_FOLDERS) mkdir((g_dir + folder).c_str(), 0755);
    unzFile zip = unzOpen(zipPath.c_str());
    if (!zip) { std::remove(zipPath.c_str()); error = "zip"; return false; }
    unz_global_info all{};
    unzGetGlobalInfo(zip, &all);
    std::vector<char> buf(32 * 1024);
    bool ok = true;
    int extracted = 0;
    uLong done = 0;
    for (int step = unzGoToFirstFile(zip); ok && step == UNZ_OK; step = unzGoToNextFile(zip), done++) {
        if (done % 40 == 0) progress(1, all.number_entry ? static_cast<float>(done) / all.number_entry : 0.0f);
        char name[512] = {};
        if (unzGetCurrentFileInfo(zip, nullptr, name, sizeof(name) - 1, nullptr, 0, nullptr, 0) != UNZ_OK) { ok = false; break; }
        if (std::strncmp(name, ART_PREFIX, std::strlen(ART_PREFIX)) != 0) continue;
        const std::string rel = name + std::strlen(ART_PREFIX);
        // Só um arquivo direto dentro de uma das cinco pastas: nada de subir de pasta pelo nome.
        const size_t slash = rel.find('/');
        bool wanted = false;
        for (const char* folder : ART_FOLDERS) wanted |= rel.compare(0, std::strlen(folder), folder) == 0;
        if (!wanted || slash + 1 >= rel.size() || rel.find('/', slash + 1) != std::string::npos
            || rel.find("..") != std::string::npos) continue;

        if (unzOpenCurrentFile(zip) != UNZ_OK) { ok = false; break; }
        FILE* out = std::fopen((g_dir + rel).c_str(), "wb");
        if (!out) { unzCloseCurrentFile(zip); ok = false; break; }
        int n;
        while ((n = unzReadCurrentFile(zip, buf.data(), static_cast<unsigned>(buf.size()))) > 0)
            if (std::fwrite(buf.data(), 1, static_cast<size_t>(n), out) != static_cast<size_t>(n)) { ok = false; break; }
        ok = std::fclose(out) == 0 && ok && n == 0;
        ok = unzCloseCurrentFile(zip) == UNZ_OK && ok;   // confere o CRC
        extracted++;
    }
    unzClose(zip);
    std::remove(zipPath.c_str());
    if (!ok || extracted < 1000) { error = ok ? "zip" : "SD"; return false; }
    // O marcador por último: sem ele, uma extração interrompida é refeita.
    g_ready = writeAll(g_dir + "artes.txt", ART_COMMIT);
    if (!g_ready) error = "SD";
    return g_ready;
}

std::string text(char kind, int id, const std::string& lang, const std::string& family, bool& pending) {
    pending = false;
    const Job job{kind, id, apiLanguage(lang), family};
    const std::string file = textFile(job);
    {
        std::lock_guard<std::mutex> lock(g_mutex);
        if (const auto it = g_texts.find(file); it != g_texts.end()) return it->second;
        if (g_failed.count(file)) return "";
        if (g_busy.count(file)) pending = true;
    }
    if (!pending) {
        std::string saved;
        if (readAll(file, saved)) {
            std::lock_guard<std::mutex> lock(g_mutex);
            return g_texts[file] = saved;
        }
        if (!g_networkTried) {
            g_networkTried = true;
            g_networkUp = Gts::startNetwork(g_base);
        }
        if (!g_networkUp) return "";
        std::lock_guard<std::mutex> lock(g_mutex);
        g_busy.insert(file);
        g_queue.push_front(job);   // o que está na tela primeiro
        pending = true;
    }
    kick();
    return "";
}

void shutdown() {
    g_stop.store(true);
    if (g_threadLive) {
        threadWaitForExit(&g_thread);
        threadClose(&g_thread);
        g_threadLive = false;
    }
}

} // namespace Assets
