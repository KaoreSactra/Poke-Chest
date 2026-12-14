namespace PokeChest.Core;

public sealed record Candidate(string Path, string Game, string Trainer, DateTime Modified, bool Added);

public static class SaveScanner
{
    private const int MaxFiles = 3000;

    /// <summary>Saves encontrados na pasta e nas subpastas, do mais novo ao mais antigo.</summary>
    public static IReadOnlyList<Candidate> Scan(string folder, IReadOnlySet<string> added)
    {
        var options = new EnumerationOptions
        {
            RecurseSubdirectories = true,
            MaxRecursionDepth = 6,
            IgnoreInaccessible = true,
            AttributesToSkip = FileAttributes.Hidden | FileAttributes.System | FileAttributes.ReparsePoint,
        };

        return Directory.EnumerateFiles(folder, "*", options)
            .Where(path => SaveContainer.IsCandidate(path, SafeLength(path)))
            .Take(MaxFiles)
            .Select(path => Read(path, added))
            .OfType<Candidate>()
            .OrderByDescending(candidate => candidate.Modified)
            .ToList();
    }

    private static long SafeLength(string path)
    {
        try
        {
            return new FileInfo(path).Length;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return long.MaxValue;
        }
    }

    private static Candidate? Read(string path, IReadOnlySet<string> added)
    {
        try
        {
            var file = new FileInfo(path);
            if (file.Length > SaveContainer.MaxBytes) return null;
            var bytes = SaveContainer.Extract(path, File.ReadAllBytes(path));
            return bytes is not null && SaveReader.Open(bytes) is { } save
                ? new Candidate(path, SaveReader.GameName(save)!, save.OT, file.LastWriteTime, added.Contains(path))
                : null;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }
}
