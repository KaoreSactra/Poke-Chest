#include "anim_sprites.h"
#include "gts.h"
#include <switch.h>
#include <curl/curl.h>
#include <sys/stat.h>
#include <atomic>
#include <cstdio>
#include <deque>
#include <mutex>
#include <set>

namespace AnimSprites {

namespace {

const char* const BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/showdown/";

std::string g_dir, g_basePath;
std::mutex g_mutex;
std::deque<std::pair<int, bool>> g_queue;     // (apiId, shiny) a baixar
std::set<std::pair<int, bool>> g_queued;      // na fila ou baixando
std::set<std::pair<int, bool>> g_failed;      // a rede falhou nesta sessão: não insiste
Thread g_thread;
bool g_threadLive = false;
std::atomic<bool> g_running{false}, g_stop{false};
bool g_networkTried = false, g_networkUp = false;

bool exists(const std::string& p) { struct stat st; return stat(p.c_str(), &st) == 0; }

std::string fileOf(int apiId, bool shiny, const char* ext) {
    return g_dir + (shiny ? "shiny/" : "") + std::to_string(apiId) + ext;
}

size_t writeFile(char* data, size_t size, size_t n, void* f) {
    return std::fwrite(data, size, n, static_cast<FILE*>(f)) * size;
}

// Um download: grava num .part e renomeia; 404 vira o marcador .none.
void fetch(int apiId, bool shiny) {
    const std::string gif = fileOf(apiId, shiny, ".gif"), part = gif + ".part";
    FILE* f = std::fopen(part.c_str(), "wb");
    if (!f) return;
    const std::string url = std::string(BASE) + (shiny ? "shiny/" : "") + std::to_string(apiId) + ".gif";
    CURL* curl = curl_easy_init();
    long status = 0;
    CURLcode rc = CURLE_FAILED_INIT;
    if (curl) {
        curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
        curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, writeFile);
        curl_easy_setopt(curl, CURLOPT_WRITEDATA, f);
        curl_easy_setopt(curl, CURLOPT_TIMEOUT_MS, 20000L);
        curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT_MS, 8000L);
        curl_easy_setopt(curl, CURLOPT_USERAGENT, APP_NAME "/" APP_VERSION);
        curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);
        curl_easy_setopt(curl, CURLOPT_PROTOCOLS, CURLPROTO_HTTPS);
        const std::string ca = Gts::caBundlePath();
        if (!ca.empty() && exists(ca)) curl_easy_setopt(curl, CURLOPT_CAINFO, ca.c_str());
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYPEER, 1L);
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYHOST, 2L);
        rc = curl_easy_perform(curl);
        if (rc == CURLE_OK) curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &status);
        curl_easy_cleanup(curl);
    }
    std::fclose(f);

    if (rc == CURLE_OK && status == 200) {
        std::remove(gif.c_str());
        std::rename(part.c_str(), gif.c_str());
    } else {
        std::remove(part.c_str());
        if (rc == CURLE_OK && status == 404) {
            if (FILE* none = std::fopen(fileOf(apiId, shiny, ".none").c_str(), "wb")) std::fclose(none);
        } else {
            std::lock_guard<std::mutex> lock(g_mutex);
            g_failed.insert({apiId, shiny});
        }
    }
}

void worker(void*) {
    while (!g_stop.load()) {
        std::pair<int, bool> job;
        {
            std::lock_guard<std::mutex> lock(g_mutex);
            if (g_queue.empty()) break;
            job = g_queue.front();
            g_queue.pop_front();
        }
        fetch(job.first, job.second);
        std::lock_guard<std::mutex> lock(g_mutex);
        g_queued.erase(job);
    }
    g_running.store(false);
}

// Sobe a thread quando há fila e ela não está rodando.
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
    g_basePath = basePath;
    g_dir = basePath + "sprites_anim/";
    mkdir(g_dir.c_str(), 0755);
    mkdir((g_dir + "shiny").c_str(), 0755);
}

Status request(int apiId, bool shiny, std::string& path) {
    if (apiId <= 0 || g_dir.empty()) return Status::Missing;
    path = fileOf(apiId, shiny, ".gif");
    if (exists(path)) return Status::Ready;
    if (exists(fileOf(apiId, shiny, ".none"))) return Status::Missing;

    // A rede sobe na primeira vez que falta um sprite (na thread principal, como o resto do app).
    if (!g_networkTried) {
        g_networkTried = true;
        g_networkUp = Gts::startNetwork(g_basePath);
    }
    if (!g_networkUp) return Status::Missing;

    std::lock_guard<std::mutex> lock(g_mutex);
    const std::pair<int, bool> key{apiId, shiny};
    if (g_failed.count(key)) return Status::Missing;
    if (!g_queued.count(key)) {
        g_queued.insert(key);
        g_queue.push_front(key);   // o pedido mais novo primeiro: é o que está na tela
    }
    kick();
    return Status::Pending;
}

void shutdown() {
    g_stop.store(true);
    if (g_threadLive) {
        threadWaitForExit(&g_thread);
        threadClose(&g_thread);
        g_threadLive = false;
    }
}

} // namespace AnimSprites
