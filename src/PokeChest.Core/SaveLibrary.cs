using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using PKHeX.Core;

namespace PokeChest.Core;

/// <summary>Sem Game, o arquivo registrado não pôde ser lido.</summary>
public sealed record SaveSummary(string Id, string Path, string? Game, string? Trainer, DateTime? Modified);

/// <summary>
/// Saves que o app lembra. Guarda só os caminhos e relê o arquivo quando ele muda.
/// Só lê: quem grava nos saves é <see cref="Storage"/>.
/// </summary>
public sealed class SaveLibrary(string indexFile)
{
    private const long MaxSaveBytes = 64 * 1024 * 1024;

    private sealed record Loaded(DateTime Written, SaveFile? Save, Progress? Progress);

    private readonly Lock gate = new();
    private readonly Dictionary<string, Loaded> cache = [];

    public bool Add(string path)
    {
        lock (gate)
        {
            path = Path.GetFullPath(path);
            if (Load(path).Save is null) return false;

            var paths = ReadPaths();
            if (!paths.Contains(path)) WritePaths([.. paths, path]);
            return true;
        }
    }

    public void Remove(string id)
    {
        lock (gate) WritePaths(ReadPaths().Where(path => Id(path) != id).ToList());
    }

    public IReadOnlyList<SaveSummary> List()
    {
        lock (gate)
        {
            return ReadPaths()
                .Select(path =>
                {
                    var save = Load(path).Save;
                    return new SaveSummary(Id(path), path, save is null ? null : SaveReader.GameName(save), save?.OT,
                        File.Exists(path) ? File.GetLastWriteTime(path) : null);
                })
                .ToList();
        }
    }

    public SaveInfo? Read(string id)
    {
        lock (gate)
        {
            var path = ReadPaths().FirstOrDefault(path => Id(path) == id);
            return path is not null && Load(path).Save is { } save ? SaveReader.Read(save) : null;
        }
    }

    /// <summary>O time e as boxes de todos os saves registrados.</summary>
    internal List<PokemonInfo> Pokemon()
    {
        lock (gate)
        {
            return ReadPaths()
                .Select(path => Load(path).Save)
                .OfType<SaveFile>()
                .Select(SaveReader.Read)
                .SelectMany(save => save.Party.Concat(save.Boxes.SelectMany(box => box.Slots).OfType<PokemonInfo>()))
                .ToList();
        }
    }

    /// <summary>Os caminhos registrados.</summary>
    public IReadOnlySet<string> Paths()
    {
        lock (gate) return ReadPaths().ToHashSet();
    }

    public void RemovePath(string path) => Remove(Id(path));

    public static string IdOf(string path) => Id(System.IO.Path.GetFullPath(path));

    internal string? PathOf(string id)
    {
        lock (gate) return ReadPaths().FirstOrDefault(path => Id(path) == id);
    }

    internal void Forget(string path)
    {
        lock (gate) cache.Remove(path);
    }

    /// <summary>União de todos os saves registrados.</summary>
    public Progress Progress()
    {
        lock (gate)
        {
            var all = ReadPaths().Select(path => Load(path).Progress).OfType<Progress>().ToList();
            return new Progress(
                all.SelectMany(p => p.Seen).ToHashSet(),
                all.SelectMany(p => p.Caught).ToHashSet(),
                all.SelectMany(p => p.Owned).ToHashSet());
        }
    }

    private Loaded Load(string path)
    {
        var file = new FileInfo(path);
        if (!file.Exists || file.Length > MaxSaveBytes) return new Loaded(default, null, null);
        if (cache.TryGetValue(path, out var known) && known.Written == file.LastWriteTimeUtc) return known;

        try
        {
            var bytes = SaveContainer.Extract(path, File.ReadAllBytes(path));
            var save = bytes is null ? null : SaveReader.Open(bytes);
            var loaded = new Loaded(file.LastWriteTimeUtc, save, save is null ? null : SavePokedex.Read(save));
            cache[path] = loaded;
            return loaded;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return new Loaded(default, null, null);
        }
    }

    private List<string> ReadPaths() => File.Exists(indexFile)
        ? JsonSerializer.Deserialize<List<string>>(File.ReadAllText(indexFile)) ?? []
        : [];

    private void WritePaths(List<string> paths)
    {
        Files.Replace(indexFile, JsonSerializer.SerializeToUtf8Bytes(paths));
    }

    private static string Id(string path) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(path)))[..16];
}
