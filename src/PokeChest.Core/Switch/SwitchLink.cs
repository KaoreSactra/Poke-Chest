using System.Net;
using System.Net.Http.Json;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using PKHeX.Core;

namespace PokeChest.Core.Switch;

/// <summary>Um console com a tela "Conectar ao PC" aberta.</summary>
public sealed record SwitchFound(string Name, string Address);

public sealed record SwitchStatus(bool Connected, string? Address);

/// <summary>
/// A resposta do Switch não chegou: não dá para saber se ele gravou. Quem move não pode desfazer o outro lado,
/// senão uma queda de rede perderia o Pokémon; no pior caso fica uma cópia a mais.
/// </summary>
public sealed class SwitchLostException(string message) : IOException(message);

/// <summary>
/// Conexão com o PokeChest do Switch (tela "Conectar ao PC"): o save aberto nele e todos os bancos viram lugares
/// como os saves do PC. Cada lugar é um save em branco do PKHeX do jogo certo, preenchido com o que o Switch
/// mandou; gravar manda só os espaços que mudaram, e o Switch confirma depois de gravar e reler.
/// </summary>
public sealed class SwitchLink : IDisposable
{
    private const int DiscoveryPort = 8122;
    private const int DefaultPort = 8121;
    private const string Prefix = "switch-";

    /// <param name="Raw">O que o Switch mandou, por espaço: vai de volta como "old" e nos que só mudam de lugar.</param>
    /// <param name="Before">Os bytes de cada espaço como o PKHeX leu, para saber o que mudou.</param>
    internal sealed record Snapshot(
        Place Place, string Json, Dictionary<(int Box, int Slot), string> Raw, Dictionary<(int Box, int Slot), byte[]> Before);

    internal sealed record Place(string Id, string Kind, string Name, string Game, string Family, int Boxes, int Slots, int SlotSize);

    private sealed record PlaceData(string Id, List<string> Boxes, int Slots, List<JsonElement> Pokemon);

    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static readonly Dictionary<string, GameVersion> Versions = new()
    {
        ["ZA"] = GameVersion.ZA, ["SL"] = GameVersion.SL, ["VL"] = GameVersion.VL, ["SW"] = GameVersion.SW,
        ["SH"] = GameVersion.SH, ["BD"] = GameVersion.BD, ["SP"] = GameVersion.SP, ["PLA"] = GameVersion.PLA,
        ["GP"] = GameVersion.GP, ["GE"] = GameVersion.GE, ["R"] = GameVersion.R, ["S"] = GameVersion.S,
        ["E"] = GameVersion.E, ["FR"] = GameVersion.FR, ["LG"] = GameVersion.LG,
    };

    // Sem proxy nem cookies; o console responde na rede local.
    private readonly HttpClient http = new(new SocketsHttpHandler
    {
        UseProxy = false,
        UseCookies = false,
        // O Switch fecha conexões paradas há 15 s: o PC larga antes, para não usar uma já fechada.
        PooledConnectionIdleTimeout = TimeSpan.FromSeconds(5),
    })
    {
        Timeout = TimeSpan.FromSeconds(20),
    };
    private readonly Lock gate = new();
    private string? address;
    private string token = "";
    private List<Place> places = [];

    public static bool IsPlace(string id) => id.StartsWith(Prefix, StringComparison.Ordinal);

    public SwitchStatus Status()
    {
        lock (gate) return new SwitchStatus(address is not null, address);
    }

    /// <summary>Pergunta na rede quem está com a tela aberta (UDP, em todas as placas de rede).</summary>
    public static async Task<IReadOnlyList<SwitchFound>> Find(CancellationToken cancel)
    {
        var found = new Dictionary<string, SwitchFound>();
        using var udp = new UdpClient(new IPEndPoint(IPAddress.Any, 0)) { EnableBroadcast = true };
        var ask = Encoding.ASCII.GetBytes("POKECHEST?1");
        foreach (var target in Broadcasts())
        {
            try
            {
                await udp.SendAsync(ask, new IPEndPoint(target, DiscoveryPort), cancel);
            }
            catch (SocketException)
            {
                // Uma placa sem rede não impede as outras.
            }
        }

        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(TimeSpan.FromSeconds(2));
        try
        {
            while (true)
            {
                var reply = await udp.ReceiveAsync(limit.Token);
                try
                {
                    var json = JsonDocument.Parse(reply.Buffer).RootElement;
                    if (json.GetProperty("app").GetString() != "PokeChest") continue;
                    var at = $"{reply.RemoteEndPoint.Address}:{json.GetProperty("port").GetInt32()}";
                    found[at] = new SwitchFound(json.GetProperty("name").GetString() ?? "Switch", at);
                }
                catch (Exception error) when (error is JsonException or KeyNotFoundException or InvalidOperationException)
                {
                    // Outra coisa respondeu nessa porta.
                }
            }
        }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested)
        {
        }

        return found.Values.ToList();
    }

    private static IEnumerable<IPAddress> Broadcasts()
    {
        yield return IPAddress.Broadcast;
        foreach (var card in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (card.OperationalStatus != OperationalStatus.Up || card.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
            foreach (var ip in card.GetIPProperties().UnicastAddresses)
            {
                if (ip.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                var host = ip.Address.GetAddressBytes();
                var mask = ip.IPv4Mask.GetAddressBytes();
                yield return new IPAddress(host.Select((value, i) => (byte)(value | ~mask[i])).ToArray());
            }
        }
    }

    /// <summary>Pareia com o código que está na tela do Switch.</summary>
    public async Task Pair(string typed, string code, CancellationToken cancel)
    {
        var at = Normalize(typed);
        using var body = Body(new { code = code.Trim(), name = Environment.MachineName });
        using var response = await Try(() => http.PostAsync($"http://{at}/pair", body, cancel));
        if (response.StatusCode == HttpStatusCode.Forbidden)
            throw new MoveException("Código errado. Confira o número na tela do Switch.");
        if (!response.IsSuccessStatusCode) throw new MoveException($"O Switch respondeu {(int)response.StatusCode}.");
        var paired = await response.Content.ReadFromJsonAsync<JsonElement>(cancel);
        lock (gate)
        {
            address = at;
            token = paired.GetProperty("token").GetString() ?? "";
            places = ReadPlaces();
        }
    }

    private static string Normalize(string typed)
    {
        var at = typed.Trim().Replace("http://", "").TrimEnd('/');
        var parts = at.Split(':');
        // Só um endereço IPv4 da rede: o app não fala com outro servidor por aqui.
        if (parts.Length is < 1 or > 2 || !IPAddress.TryParse(parts[0], out var ip) || ip.AddressFamily != AddressFamily.InterNetwork)
            throw new MoveException("Endereço inválido. Use o que aparece na tela do Switch, como 192.168.0.10:8121.");
        var port = parts.Length == 2 && int.TryParse(parts[1], out var typedPort) ? typedPort : DefaultPort;
        return $"{ip}:{port}";
    }

    public void Disconnect()
    {
        lock (gate)
        {
            address = null;
            token = "";
            places = [];
        }
    }

    /// <summary>Os lugares do Switch, como saves da lista. Vazio sem conexão.</summary>
    public IReadOnlyList<SaveSummary> List()
    {
        lock (gate)
        {
            if (address is null) return [];
            try
            {
                places = ReadPlaces();
            }
            catch (IOException)
            {
                return [];   // a tela do Switch foi fechada: some da lista
            }

            return places.Select(place => new SaveSummary(
                IdOf(place), "", "Switch",
                place.Kind == "save" ? $"{place.Name} (jogo aberto)" : $"Banco {place.Name} · {place.Family}", null)).ToList();
        }
    }

    public SaveInfo? Read(string id)
    {
        lock (gate)
        {
            var (file, snapshot) = Open(id);
            var names = JsonSerializer.Deserialize<PlaceData>(snapshot.Json, Web)!.Boxes;
            var info = SaveReader.Read(file);
            return info with
            {
                Trainer = snapshot.Place.Name,
                Boxes = info.Boxes.Select((box, i) => i < names.Count ? box with { Name = names[i] } : box).ToList(),
            };
        }
    }

    /// <summary>Lê um lugar do Switch e o monta num save em branco do mesmo jogo.</summary>
    internal (SaveFile File, Snapshot Snapshot) Open(string id)
    {
        lock (gate)
        {
            var place = places.FirstOrDefault(item => IdOf(item) == id)
                ?? throw new MoveException("O Switch não está mais conectado.");
            if (!Versions.TryGetValue(place.Game, out var version))
                throw new MoveException("Este jogo do Switch ainda não é reconhecido pelo app de PC.");
            var file = BlankSaveFile.Get(version, "PokeChest", LanguageID.English);
            if (file.BoxCount != place.Boxes || file.BoxSlotCount != place.Slots)
                throw new MoveException("As boxes do Switch não batem com as do jogo no PC.");

            var json = Get($"/place?id={Uri.EscapeDataString(place.Id)}");
            var data = JsonSerializer.Deserialize<PlaceData>(json, Web) ?? throw new MoveException("Resposta inválida do Switch.");
            var raw = new Dictionary<(int, int), string>();
            foreach (var item in data.Pokemon)
            {
                var (box, slot, bytes) = (item[0].GetInt32(), item[1].GetInt32(), item[2].GetString()!);
                var pk = new Stored(box, slot, file.PKMType.Name, Convert.FromBase64String(bytes), "", default).ToPkm();
                file.SetBoxSlotAtIndex(pk, box, slot, EntityImportSettings.None);
                raw[(box, slot)] = bytes;
            }

            return (file, new Snapshot(place, json, raw, Contents(file)));
        }
    }

    /// <summary>Manda ao Switch os espaços que mudaram. Só volta depois de ele gravar e confirmar.</summary>
    internal void Commit(Snapshot snapshot, SaveFile file)
    {
        // Um Pokémon que só mudou de lugar volta com os bytes originais do Switch.
        var originals = snapshot.Before.Where(pair => snapshot.Raw.ContainsKey(pair.Key))
            .GroupBy(pair => Convert.ToHexString(pair.Value))
            .ToDictionary(group => group.Key, group => snapshot.Raw[group.First().Key]);

        var changes = new List<object>();
        for (var box = 0; box < file.BoxCount; box++)
        {
            for (var slot = 0; slot < file.BoxSlotCount; slot++)
            {
                var pk = file.GetBoxSlotAtIndex(box, slot);
                var now = PokemonInfo.StoredBytes(pk);
                if (now.AsSpan().SequenceEqual(snapshot.Before[(box, slot)])) continue;
                changes.Add(new
                {
                    box,
                    slot,
                    old = snapshot.Raw.GetValueOrDefault((box, slot), ""),
                    @new = pk.Species == 0 ? "" : originals.GetValueOrDefault(Convert.ToHexString(now)) ?? Encode(pk, snapshot.Place.SlotSize),
                });
            }
        }

        if (changes.Count == 0) return;
        lock (gate) Apply(snapshot.Place.Id, changes);
    }

    private void Apply(string place, List<object> changes)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"http://{address}/apply?t={token}")
        {
            Content = Body(new { id = place, changes }),
        };
        HttpResponseMessage response;
        try
        {
            response = http.Send(request);
        }
        catch (Exception error) when (error is HttpRequestException or IOException or TaskCanceledException)
        {
            Disconnect();
            throw new SwitchLostException(
                "A conexão com o Switch caiu antes da confirmação. Nada foi apagado no PC: confira no Switch se o Pokémon chegou.");
        }

        using (response)
        {
            // 4xx: o Switch recusou antes de mudar qualquer coisa. 5xx: não dá para garantir.
            if (response.IsSuccessStatusCode) return;
            if (response.StatusCode == HttpStatusCode.Conflict)
                throw new MoveException("As boxes do Switch mudaram. Tente de novo.");
            if (response.StatusCode == HttpStatusCode.Forbidden) Disconnect();
            if ((int)response.StatusCode < 500)
                throw new MoveException("O Switch recusou o movimento; nada mudou nele.");
            throw new SwitchLostException("O Switch não conseguiu gravar. Nada foi apagado no PC; confira as boxes no Switch.");
        }
    }

    /// <summary>
    /// JSON com Content-Length. O PostAsJsonAsync manda em pedaços (chunked), que o servidor do Switch não lê.
    /// </summary>
    private static StringContent Body(object value) =>
        new(JsonSerializer.Serialize(value, Web), Encoding.UTF8, "application/json");

    private static string Encode(PKM pk, int slotSize)
    {
        if (slotSize == pk.SIZE_STORED && slotSize != pk.SIZE_PARTY) return Convert.ToBase64String(PokemonInfo.StoredBytes(pk));
        if (slotSize != pk.SIZE_PARTY) throw new MoveException("Formato de Pokémon diferente do que o Switch usa.");
        // O Switch guarda os atributos de equipe junto: recalculados, como o jogo faz ao tirar da box.
        var party = pk.Clone();
        party.ResetPartyStats();
        party.RefreshChecksum();
        var bytes = new byte[slotSize];
        party.WriteDecryptedDataParty(bytes);
        return Convert.ToBase64String(bytes);
    }

    private static Dictionary<(int, int), byte[]> Contents(SaveFile file) =>
        (from box in Enumerable.Range(0, file.BoxCount)
         from slot in Enumerable.Range(0, file.BoxSlotCount)
         select (box, slot)).ToDictionary(at => at, at => PokemonInfo.StoredBytes(file.GetBoxSlotAtIndex(at.box, at.slot)));

    private List<Place> ReadPlaces() =>
        JsonSerializer.Deserialize<List<Place>>(Get("/places"), Web) ?? [];

    private string Get(string path)
    {
        var separator = path.Contains('?') ? '&' : '?';
        var reason = "";
        // Só leitura: repetir não muda nada no Switch.
        for (var attempt = 0; attempt < 3; attempt++)
        {
            if (attempt > 0) Thread.Sleep(500);
            using var request = new HttpRequestMessage(HttpMethod.Get, $"http://{address}{path}{separator}t={token}");
            try
            {
                using var response = http.Send(request);
                using var reader = new StreamReader(response.Content.ReadAsStream(), Encoding.UTF8);
                var body = reader.ReadToEnd();
                if (response.IsSuccessStatusCode) return body;
                reason = $"{(int)response.StatusCode} {body}";
                if (response.StatusCode == HttpStatusCode.Forbidden) break;
            }
            catch (Exception error) when (error is HttpRequestException or IOException or TaskCanceledException)
            {
                reason = (error.InnerException ?? error).Message;
            }
        }

        Disconnect();
        throw new IOException($"A conexão com o Switch caiu ({path.Split('?')[0]}: {reason}).");
    }

    private static async Task<HttpResponseMessage> Try(Func<Task<HttpResponseMessage>> send)
    {
        try
        {
            return await send();
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException)
        {
            throw new MoveException("O Switch não respondeu nesse endereço. Os dois estão na mesma rede?");
        }
    }

    // O id do lugar no Switch tem : e /, que não cabem no endereço da API.
    private static string IdOf(Place place) =>
        Prefix + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(place.Id)))[..16].ToLowerInvariant();

    public void Dispose() => http.Dispose();
}
