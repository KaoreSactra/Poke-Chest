using System.Text.Json;
using System.Text.RegularExpressions;

namespace PokeChest.Core;

/// <summary>
/// Descrições (Pokémon, habilidades e golpes) em outros idiomas: o texto oficial dos jogos, da PokeAPI,
/// montado na primeira vez que o idioma é pedido e guardado em disco.
/// </summary>
public sealed partial class Texts(string folder) : IDisposable
{
    /// <summary>Idioma → id da PokeAPI; o segundo é a reserva quando o primeiro não tem o texto.</summary>
    private static readonly Dictionary<string, string[]> Official = new()
    {
        ["en"] = ["9"],
        ["ja"] = ["11", "1"],
        ["ko"] = ["3"],
        ["zh-Hant"] = ["4"],
        ["zh-Hans"] = ["12", "4"],
        ["fr"] = ["5"],
        ["de"] = ["6"],
        ["es"] = ["7"],
        ["it"] = ["8"],
    };

    private const string English = "9";

    // As tabelas de textos da PokeAPI têm dezenas de MB.
    private readonly HttpClient http = new() { Timeout = TimeSpan.FromMinutes(5) };
    private readonly Lock gate = new();
    private readonly Dictionary<string, Task<byte[]>> building = [];

    public static bool IsOfficial(string language) => Official.ContainsKey(language);

    /// <summary>JSON com <c>texts</c>, <c>abilityText</c> e <c>moveText</c> no idioma, no formato do pokeapi.json.</summary>
    public Task<byte[]> ReadOfficial(string language, CancellationToken cancel)
    {
        // v2: textos de todos os jogos, de Red/Blue a Z-A (a v1 só tinha os de Switch).
        var file = Path.Combine(folder, "texts", "v2", $"{language}.json");
        if (File.Exists(file)) return File.ReadAllBytesAsync(file, cancel);

        lock (gate)
        {
            // Um pedido por idioma: quem chega enquanto monta espera o mesmo resultado.
            if (!building.TryGetValue(language, out var task) || task.IsFaulted || task.IsCanceled)
                building[language] = task = Build(language, file);
            return task.WaitAsync(cancel);
        }
    }

    private async Task<byte[]> Build(string language, string file)
    {
        var ids = Official[language];
        // Japonês e chinês não separam palavras: a quebra de linha do jogo some em vez de virar espaço.
        Func<string, string> clean = language is "ja" or "zh-Hans" or "zh-Hant"
            ? text => Assets.Clean(Breaks().Replace(text, ""))
            : Assets.Clean;
        var species = await Assets.Table(http, "pokemon_species_flavor_text", CancellationToken.None);
        var abilities = await Assets.Table(http, "ability_flavor_text", CancellationToken.None);
        var moves = await Assets.Table(http, "move_flavor_text", CancellationToken.None);
        var versions = (await Assets.Table(http, "versions", CancellationToken.None))
            .ToDictionary(row => row["id"], row => Assets.Games.GetValueOrDefault(row["identifier"]));

        // Em ordem de versão: "latest" termina com o texto do jogo mais novo. A reserva vem antes, para ser sobrescrita.
        var texts = new Dictionary<string, Dictionary<string, string>>();
        foreach (var row in Pick(species, ids).OrderBy(row => Assets.Number(row["version_id"])))
        {
            if (!texts.TryGetValue(row["species_id"], out var entry)) texts[row["species_id"]] = entry = [];
            var text = clean(row["flavor_text"]);
            entry["latest"] = text;
            if (versions.GetValueOrDefault(row["version_id"]) is { } game) entry[game] = text;
        }

        // Golpes removidos de um jogo trazem só um aviso no lugar da descrição. O aviso é reconhecido
        // em inglês e a mesma versão é pulada em todos os idiomas.
        var removed = moves
            .Where(row => row["language_id"] == English && Assets.Clean(row["flavor_text"]).StartsWith("This move can"))
            .Select(row => (row["move_id"], row["version_group_id"]))
            .ToHashSet();

        var json = JsonSerializer.SerializeToUtf8Bytes(new
        {
            texts,
            abilityText = Latest(Pick(abilities, ids), "ability_id", clean, _ => false),
            moveText = Latest(Pick(moves, ids), "move_id", clean, row => removed.Contains((row["move_id"], row["version_group_id"]))),
        });
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        Files.Replace(file, json);
        return json;
    }

    /// <summary>As linhas do idioma, com as da reserva primeiro.</summary>
    private static IEnumerable<Dictionary<string, string>> Pick(List<Dictionary<string, string>> rows, string[] ids) =>
        ids.Reverse().SelectMany(id => rows.Where(row => row["language_id"] == id));

    private static Dictionary<string, string> Latest(
        IEnumerable<Dictionary<string, string>> rows, string id, Func<string, string> clean, Func<Dictionary<string, string>, bool> skip)
    {
        var texts = new Dictionary<string, string>();
        // Estável: dentro da mesma versão a reserva continua antes.
        foreach (var row in rows.OrderBy(row => Assets.Number(row["version_group_id"])))
        {
            var text = clean(row["flavor_text"]);
            if (text.Length > 0 && !skip(row)) texts[row[id]] = text;
        }

        return texts;
    }

    public void Dispose() => http.Dispose();

    [GeneratedRegex(@"[\r\n\f]+")] private static partial Regex Breaks();
}
