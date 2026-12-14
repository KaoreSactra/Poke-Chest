using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace PokeChest.Core;

public sealed record AssetStatus(bool Needed, bool Running, int Done, int Total, string? Error);

/// <summary>
/// Baixa os sprites e os textos na máquina do usuário, na primeira vez. São artes e textos da Nintendo:
/// não vão junto com o app. Mesmo resultado dos scripts de web/scripts, usados no desenvolvimento.
/// </summary>
public sealed partial class Assets(string folder, string webRoot) : IDisposable
{
    private const int LastSpecies = 1025;
    private const int Parallel = 8;
    private const string Sprites = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites";
    internal const string Csv = "https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv";
    private const string Gigantamax = "https://raw.githubusercontent.com/msikma/pokesprite/master/misc/special-attribute/gigantamax-icon.png";
    private const string English = "9";

    internal static readonly Dictionary<string, string> Games = new()
    {
        ["red"] = "rd", ["blue"] = "bu", ["yellow"] = "yw", ["gold"] = "gd", ["silver"] = "si", ["crystal"] = "c",
        ["ruby"] = "r", ["sapphire"] = "s", ["emerald"] = "e", ["firered"] = "fr", ["leafgreen"] = "lg",
        ["diamond"] = "d", ["pearl"] = "p", ["platinum"] = "pt", ["heartgold"] = "hg", ["soulsilver"] = "ss",
        ["black"] = "b", ["white"] = "w", ["black-2"] = "b2", ["white-2"] = "w2",
        ["x"] = "x", ["y"] = "y", ["omega-ruby"] = "or", ["alpha-sapphire"] = "as",
        ["sun"] = "sn", ["moon"] = "mn", ["ultra-sun"] = "us", ["ultra-moon"] = "um",
        ["lets-go-pikachu"] = "gp", ["lets-go-eevee"] = "ge", ["sword"] = "sw", ["shield"] = "sh",
        ["brilliant-diamond"] = "bd", ["shining-pearl"] = "sp", ["legends-arceus"] = "pla",
        ["scarlet"] = "sl", ["violet"] = "vl", ["legends-za"] = "za",
    };

    private readonly CancellationTokenSource stop = new();
    private readonly Lock gate = new();
    private bool running;
    private int done;
    private int total;
    private string? error;

    /// <summary>Onde ficam os arquivos baixados.</summary>
    public string Folder => folder;

    private string Marker => Path.Combine(folder, "completo");

    public AssetStatus Status()
    {
        lock (gate)
        {
            // Quem compila do código já tem os sprites junto da interface.
            var needed = !File.Exists(Marker) && !File.Exists(Path.Combine(webRoot, "sprites", "1.png"));
            return new AssetStatus(needed, running, done, total, error);
        }
    }

    public void Start()
    {
        lock (gate)
        {
            if (running) return;
            running = true;
            done = total = 0;
            error = null;
        }

        _ = Task.Run(async () =>
        {
            try
            {
                await Download(stop.Token);
            }
            catch (Exception failure) when (failure is not OperationCanceledException)
            {
                lock (gate) error = $"Não foi possível baixar: {failure.Message}";
            }
            finally
            {
                lock (gate) running = false;
            }
        });
    }

    public void Dispose() => stop.Cancel();

    private sealed record Wanted(string File, string Url);

    internal sealed record Variant(string Species, string Tag, string Id, int Height, int Weight);

    private async Task Download(CancellationToken cancel)
    {
        using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(60) };
        Directory.CreateDirectory(Path.Combine(folder, "sprites", "shiny"));
        Directory.CreateDirectory(Path.Combine(folder, "sprites", "items"));
        Directory.CreateDirectory(Path.Combine(folder, "data"));

        var pokemon = await Table(http, "pokemon", cancel);
        var variants = await Variants(http, pokemon, cancel);
        await Data(http, pokemon, variants, cancel);

        var names = new Dictionary<string, string>();
        for (var number = 1; number <= LastSpecies; number++) names[$"{number}"] = $"{number}";
        foreach (var variant in variants) names.TryAdd($"{variant.Species}-{variant.Tag}", variant.Id);

        var wanted = names
            .SelectMany(pair => new Wanted[]
            {
                new(Path.Combine("sprites", $"{pair.Key}.png"), $"{Sprites}/pokemon/{pair.Value}.png"),
                new(Path.Combine("sprites", "shiny", $"{pair.Key}.png"), $"{Sprites}/pokemon/shiny/{pair.Value}.png"),
            })
            .Concat((await Table(http, "items", cancel))
                .Select(row => row["identifier"])
                .Where(name => SafeName().IsMatch(name))
                .Select(name => new Wanted(Path.Combine("sprites", "items", $"{name}.png"), $"{Sprites}/items/{name}.png")))
            .Append(new Wanted(Path.Combine("sprites", "gigantamax.png"), Gigantamax))
            .Where(item => !File.Exists(Path.Combine(folder, item.File)))
            .ToList();

        lock (gate) total = wanted.Count;

        var failed = 0;
        var options = new ParallelOptions { MaxDegreeOfParallelism = Parallel, CancellationToken = cancel };
        await System.Threading.Tasks.Parallel.ForEachAsync(wanted, options, async (item, token) =>
        {
            try
            {
                using var response = await http.GetAsync(item.Url, token);
                // Nem tudo tem imagem: 404 é esperado.
                if (response.StatusCode != HttpStatusCode.NotFound)
                {
                    response.EnsureSuccessStatusCode();
                    Files.Replace(Path.Combine(folder, item.File), await response.Content.ReadAsByteArrayAsync(token));
                }
            }
            catch (Exception failure) when (failure is HttpRequestException or IOException or TaskCanceledException && !token.IsCancellationRequested)
            {
                Interlocked.Increment(ref failed);
            }

            lock (gate) done++;
        });

        if (failed > 0) throw new HttpRequestException($"{failed} arquivos falharam. Tente de novo para completar.");
        File.WriteAllText(Marker, DateTime.Now.ToString("O"));
    }

    /// <summary>Formas regionais e mega, com o mesmo sufixo que a Pokédex usa.</summary>
    internal static async Task<List<Variant>> Variants(HttpClient http, List<Dictionary<string, string>> pokemon, CancellationToken cancel)
    {
        var species = (await Table(http, "pokemon_species", cancel)).ToDictionary(row => row["id"], row => row["identifier"]);
        var variants = new List<Variant>();
        foreach (var row in pokemon)
        {
            var name = species[row["species_id"]];
            if (row["identifier"].Length <= name.Length) continue;
            var suffix = row["identifier"][(name.Length + 1)..];
            if (!Kept().IsMatch(suffix) || Skipped().IsMatch(suffix)) continue;

            var tag = Ending().Replace(Gender().Replace(suffix, match => match.Value == "female" ? "f" : "m"), "");
            variants.Add(new Variant(row["species_id"], tag, row["id"], int.Parse(row["height"]), int.Parse(row["weight"])));
        }

        return variants;
    }

    private async Task Data(HttpClient http, List<Dictionary<string, string>> pokemon, List<Variant> variants, CancellationToken cancel)
    {
        var size = pokemon.Where(row => row["id"] == row["species_id"])
            .ToDictionary(row => row["id"], row => new[] { int.Parse(row["height"]), int.Parse(row["weight"]) });
        foreach (var variant in variants) size[$"{variant.Species}-{variant.Tag}"] = [variant.Height, variant.Weight];

        var moves = (await Table(http, "moves", cancel)).ToDictionary(
            row => row["id"], row => new[] { Number(row["power"]), Number(row["accuracy"]), Number(row["damage_class_id"]) });

        var versions = (await Table(http, "versions", cancel))
            .ToDictionary(row => row["id"], row => Games.GetValueOrDefault(row["identifier"]));
        var texts = new Dictionary<string, Dictionary<string, string>>();
        // Em ordem de versão: "latest" termina com o texto do jogo mais novo.
        foreach (var row in (await Table(http, "pokemon_species_flavor_text", cancel))
                     .Where(row => row["language_id"] == English)
                     .OrderBy(row => Number(row["version_id"])))
        {
            if (!texts.TryGetValue(row["species_id"], out var entry)) texts[row["species_id"]] = entry = [];
            var text = Clean(row["flavor_text"]);
            entry["latest"] = text;
            if (versions.GetValueOrDefault(row["version_id"]) is { } game) entry[game] = text;
        }

        var json = JsonSerializer.SerializeToUtf8Bytes(new
        {
            size,
            moves,
            texts,
            abilityText = Latest(await Table(http, "ability_flavor_text", cancel), "ability_id"),
            moveText = Latest(await Table(http, "move_flavor_text", cancel), "move_id"),
        });
        Files.Replace(Path.Combine(folder, "data", "pokeapi.json"), json);
    }

    /// <summary>A descrição em inglês do jogo mais novo que tem uma.</summary>
    private static Dictionary<string, string> Latest(List<Dictionary<string, string>> rows, string id)
    {
        var texts = new Dictionary<string, string>();
        foreach (var row in rows.Where(row => row["language_id"] == English).OrderBy(row => Number(row["version_group_id"])))
        {
            var text = Clean(row["flavor_text"]);
            // Golpes removidos de um jogo trazem só um aviso no lugar da descrição.
            if (text.Length > 0 && !text.StartsWith("This move can")) texts[row[id]] = text;
        }

        return texts;
    }

    internal static int Number(string value) => int.TryParse(value, out var number) ? number : 0;

    internal static string Clean(string text) => Spaces().Replace(text, " ").Trim();

    internal static async Task<List<Dictionary<string, string>>> Table(HttpClient http, string name, CancellationToken cancel)
    {
        var rows = Parse(await http.GetStringAsync($"{Csv}/{name}.csv", cancel));
        var header = rows[0];
        return rows.Skip(1)
            .Where(row => row.Count == header.Count)
            .Select(row => header.Zip(row).ToDictionary(pair => pair.First, pair => pair.Second))
            .ToList();
    }

    /// <summary>CSV com aspas e quebras de linha dentro dos campos.</summary>
    private static List<List<string>> Parse(string text)
    {
        var rows = new List<List<string>>();
        var row = new List<string>();
        var field = new StringBuilder();
        var quoted = false;

        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (quoted)
            {
                if (c != '"') field.Append(c);
                else if (i + 1 < text.Length && text[i + 1] == '"') field.Append(text[++i]);
                else quoted = false;
            }
            else if (c == '"') quoted = true;
            else if (c is ',' or '\n')
            {
                row.Add(field.ToString().TrimEnd('\r'));
                field.Clear();
                if (c == '\n')
                {
                    rows.Add(row);
                    row = [];
                }
            }
            else field.Append(c);
        }

        if (field.Length > 0 || row.Count > 0)
        {
            row.Add(field.ToString());
            rows.Add(row);
        }

        return rows;
    }

    [GeneratedRegex("^[a-z0-9-]+$")] private static partial Regex SafeName();
    [GeneratedRegex("(^|-)(mega|alola|galar|hisui|paldea)(-|$)")] private static partial Regex Kept();
    [GeneratedRegex("totem|cap|zen|gmax$")] private static partial Regex Skipped();
    [GeneratedRegex("^(female|male)")] private static partial Regex Gender();
    [GeneratedRegex("-(breed|standard)$")] private static partial Regex Ending();
    [GeneratedRegex(@"\s+")] private static partial Regex Spaces();
}
