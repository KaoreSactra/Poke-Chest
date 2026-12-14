// Pacote de dados da Pokédex do Switch.
//
// O Switch não tem o PKHeX: tudo o que a Pokédex do PC calcula (atributos, habilidades, golpes, evoluções,
// locais) é calculado aqui pelo mesmo núcleo (DexReader) e gravado em JSON compacto, um arquivo por família de
// jogos que o app do Switch abre. Altura, peso, poder dos golpes e as descrições vêm dos dados da PokeAPI que o
// app de PC já baixa (%APPDATA%\PokeChest\assets). Tem textos da Nintendo: fica fora do Git, como as artes.
//
// Rodar:  dotnet run --project tools/PokeChest.DexPack
// Grava:  src/PokeChest.Switch/romfs/dex/<família>.json e romfs/dex/texts/<idioma>/<família>.json, e o pacote
//         "national": todas as espécies, cada uma com os dados do jogo de Switch mais novo que a tem (a Pokédex
//         geral do app, que junta todos os saves e bancos).

using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using PokeChest.Core;

var root = FindRoot();
var output = Path.Combine(root, "src", "PokeChest.Switch", "romfs", "dex");
var assets = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "PokeChest", "assets");

var pokeapiFile = new[]
{
    Path.Combine(assets, "data", "pokeapi.json"),
    Path.Combine(root, "web", "public", "data", "pokeapi.json"),
}.FirstOrDefault(File.Exists) ?? throw new FileNotFoundException(
    "pokeapi.json não encontrado: abra o app de PC uma vez (ele baixa no 1º uso) ou rode npm run data em web/.");
var pokeapi = JsonNode.Parse(File.ReadAllBytes(pokeapiFile))!;

// Famílias de jogos do app do Switch (GameType do pkHouse): nome do arquivo e as versões do PC que ela junta.
var families = new (string File, string[] Games)[]
{
    ("lgpe", ["gp", "ge"]),
    ("swsh", ["sw", "sh"]),
    ("bdsp", ["bd", "sp"]),
    ("la", ["pla"]),
    ("sv", ["sl", "vl"]),
    ("za", ["za"]),
    ("frlg", ["fr", "lg"]),
};
// Idiomas com texto oficial; os outros idiomas do app usam o inglês.
var languages = new[] { "en", "ja", "ko", "zh-Hant", "zh-Hans", "fr", "de", "es", "it" };

// Número de cada forma na PokeAPI (o mesmo dos sprites do app de PC): o app do Switch baixa os sprites animados
// por ele. Forma padrão = número da espécie.
var apiIds = new Dictionary<(int, string), int>();
using (var http = new HttpClient { Timeout = TimeSpan.FromMinutes(5) })
{
    var pokemonRows = await Assets.Table(http, "pokemon", CancellationToken.None);
    foreach (var v in await Assets.Variants(http, pokemonRows, CancellationToken.None))
        apiIds[(int.Parse(v.Species), v.Tag)] = int.Parse(v.Id);
}
int ApiId(DexSpecies dex) => dex.Form == 0 ? dex.Number : apiIds.GetValueOrDefault((dex.Number, dex.Tag), dex.Number);

Directory.CreateDirectory(output);
// UTF-8 direto: com o escape padrão (\u00ED), os textos em japonês e coreano ficam três vezes maiores.
var compact = new JsonSerializerOptions { WriteIndented = false, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
var used = new Dictionary<string, (HashSet<int> Abilities, HashSet<int> Moves, List<int> Species)>();
// Por família: as entradas por (espécie, forma) e os golpes, para montar o pacote nacional no fim.
var byFamily = new Dictionary<string, (Dictionary<(int, int), JsonArray> Entries, Dictionary<int, JsonArray> Moves)>();

foreach (var (file, games) in families)
{
    Console.Write($"{file}: ");
    var entries = new JsonArray();
    var moveInfo = new Dictionary<int, JsonArray>();
    var abilities = new HashSet<int>();
    var species = new List<int>();
    var index = new Dictionary<(int, int), JsonArray>();

    foreach (var dex in Dex.All())
    {
        // Uma leitura por versão da família; vale a primeira que tem a espécie, com os locais de todas.
        var reads = games
            .Select(game => DexReader.Read(dex.Number, dex.Form, game))
            .Where(read => read?.Details is not null && read.Games.Contains(read.Game) && games.Contains(read.Game))
            .ToList();
        if (reads.Count == 0) continue;
        var d = reads[0]!.Details!;

        var places = reads.SelectMany(read => read!.Details!.Places)
            .GroupBy(place => place.Name)
            .Select(group => new JsonArray(group.Key, group.Min(p => p.LevelMin), group.Max(p => p.LevelMax)))
            .ToList();

        JsonArray MoveIds(IEnumerable<Move> moves, bool withLevel) => new(moves.Select(move =>
        {
            if (!moveInfo.ContainsKey(move.Id))
            {
                var api = pokeapi["moves"]?[move.Id.ToString()]?.AsArray();
                moveInfo[move.Id] = new JsonArray(move.Type, move.Pp,
                    api?[0]?.GetValue<int?>() ?? 0, api?[1]?.GetValue<int?>() ?? 0, api?[2]?.GetValue<int?>() ?? 0);
            }
            return withLevel ? (JsonNode)new JsonArray(move.Id, move.Level) : JsonValue.Create(move.Id);
        }).ToArray());

        foreach (var ability in d.Abilities ?? []) abilities.Add(ability.Id);
        if (dex.Form == 0) species.Add(dex.Number);

        var size = pokeapi["size"]?[dex.Form == 0 ? $"{dex.Number}" : $"{dex.Number}-{dex.Tag}"]?.AsArray()
                   ?? pokeapi["size"]?[$"{dex.Number}"]?.AsArray();

        // [nº, forma, tipo de forma, tipos, atributos, habilidades, criação, treino, evoluções, locais, golpes, tamanho]
        var entry = new JsonArray(
            dex.Number,
            dex.Form,
            dex.Kind[0].ToString(),
            new JsonArray(d.Types.Select(t => (JsonNode)t).ToArray()),
            new JsonArray(d.Stats.Hp, d.Stats.Atk, d.Stats.Def, d.Stats.SpA, d.Stats.SpD, d.Stats.Spe),
            d.Abilities is null ? null : new JsonArray(d.Abilities.Select(a => (JsonNode)new JsonArray(a.Id, a.Hidden ? 1 : 0)).ToArray()),
            d.Breeding is null ? null : new JsonArray(
                new JsonArray(d.Breeding.EggGroups.Select(g => (JsonNode)g).ToArray()), d.Breeding.Gender, d.Breeding.HatchCycles),
            new JsonArray(d.Training.CatchRate, d.Training.BaseFriendship, d.Training.BaseExp, d.Training.Growth,
                new JsonArray(d.Training.Evs.Hp, d.Training.Evs.Atk, d.Training.Evs.Def, d.Training.Evs.SpA, d.Training.Evs.SpD, d.Training.Evs.Spe)),
            new JsonArray(d.Evolutions.Select(e => (JsonNode)new JsonArray(
                e.From.Number, e.From.Form, e.To.Number, e.To.Form, e.How)).ToArray()),
            new JsonArray(places.Select(p => (JsonNode)p).ToArray()),
            new JsonObject
            {
                ["l"] = MoveIds(d.Moves.Level, true),
                ["m"] = MoveIds(d.Moves.Machine, false),
                ["t"] = MoveIds(d.Moves.Tutor, false),
                ["e"] = MoveIds(d.Moves.Egg, false),
            },
            size is null ? null : size.DeepClone(),
            ApiId(dex));
        entries.Add(entry);
        index[(dex.Number, dex.Form)] = entry;
    }
    byFamily[file] = (index, moveInfo);

    var pack = new JsonObject
    {
        ["v"] = 1,
        ["games"] = new JsonArray(games.Select(g => (JsonNode)g).ToArray()),
        ["entries"] = entries,
        ["moves"] = new JsonObject(moveInfo.OrderBy(m => m.Key)
            .Select(m => KeyValuePair.Create(m.Key.ToString(), (JsonNode?)m.Value))),
    };
    File.WriteAllText(Path.Combine(output, $"{file}.json"), pack.ToJsonString(compact));
    used[file] = (abilities, moveInfo.Keys.ToHashSet(), species);
    Console.WriteLine($"{entries.Count} entradas, {moveInfo.Count} golpes");
}

// Pacote nacional: cada espécie com os dados do jogo de Switch mais novo que a tem; as que nenhum jogo de Switch
// tem entram só com os tipos. Depois do id da PokeAPI (13º campo), o 14º diz de qual família vieram os dados.
{
    Console.Write("national: ");
    var priority = new (string File, string Name)[]
    {
        ("sv", "Scarlet / Violet"), ("za", "Legends: Z-A"), ("la", "Legends: Arceus"), ("swsh", "Sword / Shield"),
        ("bdsp", "Brilliant Diamond / Shining Pearl"), ("lgpe", "Let's Go"), ("frlg", "FireRed / LeafGreen"),
    };
    var entries = new JsonArray();
    var moveInfo = new Dictionary<int, JsonArray>();
    var abilities = new HashSet<int>();
    var species = new List<int>();
    foreach (var dex in Dex.All())
    {
        JsonArray? entry = null;
        string from = "";
        foreach (var (file, name) in priority)
        {
            if (!byFamily[file].Entries.TryGetValue((dex.Number, dex.Form), out var found)) continue;
            entry = (JsonArray)found.DeepClone();
            from = name;
            foreach (var m in found[10]!.AsObject())
                foreach (var item in m.Value!.AsArray())
                {
                    var id = item is JsonArray pair ? pair[0]!.GetValue<int>() : item!.GetValue<int>();
                    if (byFamily[file].Moves.TryGetValue(id, out var info)) moveInfo.TryAdd(id, (JsonArray)info.DeepClone());
                }
            foreach (var a in found[5]?.AsArray() ?? []) abilities.Add(a![0]!.GetValue<int>());
            break;
        }
        entry ??= new JsonArray(
            dex.Number, dex.Form, dex.Kind[0].ToString(),
            new JsonArray(dex.Types.Select(t => (JsonNode)t).ToArray()),
            new JsonArray(0, 0, 0, 0, 0, 0), null, null,
            new JsonArray(0, 0, 0, 0, new JsonArray(0, 0, 0, 0, 0, 0)),
            new JsonArray(), new JsonArray(),
            new JsonObject { ["l"] = new JsonArray(), ["m"] = new JsonArray(), ["t"] = new JsonArray(), ["e"] = new JsonArray() },
            (pokeapi["size"]?[dex.Form == 0 ? $"{dex.Number}" : $"{dex.Number}-{dex.Tag}"] ?? pokeapi["size"]?[$"{dex.Number}"])?.DeepClone(),
            ApiId(dex));
        entry.Add(from);
        entries.Add(entry);
        if (dex.Form == 0) species.Add(dex.Number);
    }
    var pack = new JsonObject
    {
        ["v"] = 1,
        ["games"] = new JsonArray(),
        ["entries"] = entries,
        ["moves"] = new JsonObject(moveInfo.OrderBy(m => m.Key)
            .Select(m => KeyValuePair.Create(m.Key.ToString(), (JsonNode?)m.Value))),
    };
    File.WriteAllText(Path.Combine(output, "national.json"), pack.ToJsonString(compact));
    // Formas (regionais e mega) -> número na PokeAPI, para o resumo do Pokémon achar o sprite animado.
    var forms = new JsonObject(Dex.All().Where(dex => dex.Form != 0)
        .Select(dex => KeyValuePair.Create($"{dex.Number}-{dex.Form}", (JsonNode?)ApiId(dex))));
    File.WriteAllText(Path.Combine(output, "apiids.json"), forms.ToJsonString(compact));
    used["national"] = (abilities, moveInfo.Keys.ToHashSet(), species);
    Console.WriteLine($"{entries.Count} entradas, {moveInfo.Count} golpes");
}

// Descrições: por idioma e família, só o que a família usa. A da espécie é a do jogo da família, senão a mais nova.
using var texts = new Texts(assets);
foreach (var language in languages)
{
    Console.Write($"textos {language}: ");
    JsonNode source;
    try
    {
        source = language == "en" ? pokeapi : JsonNode.Parse(await texts.ReadOfficial(language, CancellationToken.None))!;
    }
    catch (Exception error)
    {
        Console.WriteLine($"pulado ({error.Message})");
        continue;
    }

    var folder = Path.Combine(output, "texts", language);
    Directory.CreateDirectory(folder);
    var textFamilies = families.Append(("national", new[] { "sl", "vl", "za", "pla", "sw", "sh", "bd", "sp", "gp", "ge", "fr", "lg" }));
    foreach (var (file, games) in textFamilies)
    {
        var (abilities, moves, species) = used[file];
        var speciesText = new JsonObject();
        foreach (var number in species)
        {
            var entry = source["texts"]?[number.ToString()];
            if (entry is null) continue;
            var text = games.Select(game => entry[game]?.GetValue<string>()).FirstOrDefault(t => t is not null)
                       ?? entry["latest"]?.GetValue<string>();
            if (text is not null) speciesText[number.ToString()] = text;
        }

        JsonObject Pick(string key, IEnumerable<int> ids) => new(ids.Order()
            .Select(id => (id, text: source[key]?[id.ToString()]?.GetValue<string>()))
            .Where(pair => pair.text is not null)
            .Select(pair => KeyValuePair.Create(pair.id.ToString(), (JsonNode?)pair.text)));

        var pack = new JsonObject
        {
            ["s"] = speciesText,
            ["a"] = Pick("abilityText", abilities),
            ["m"] = Pick("moveText", moves),
        };
        File.WriteAllText(Path.Combine(folder, $"{file}.json"), pack.ToJsonString(compact));
    }
    Console.WriteLine("ok");
}

Console.WriteLine($"pacote em {output}");

static string FindRoot()
{
    // A partir da pasta atual (dotnet run na raiz) e, senão, de onde o executável está.
    foreach (var start in new[] { Directory.GetCurrentDirectory(), AppContext.BaseDirectory })
    {
        var dir = new DirectoryInfo(start);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "PokeChest.slnx"))) dir = dir.Parent;
        if (dir is not null) return dir.FullName;
    }
    throw new DirectoryNotFoundException("raiz do repositório (PokeChest.slnx) não encontrada");
}
