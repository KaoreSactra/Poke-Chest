namespace PokeChest.Core;

internal static class Files
{
    /// <summary>Grava num temporário e troca, para nunca deixar um arquivo pela metade.</summary>
    public static void Replace(string path, byte[] content, string? backup = null)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var temporary = path + ".pokechest-tmp";
        using (var stream = new FileStream(temporary, FileMode.Create, FileAccess.Write))
        {
            stream.Write(content);
            stream.Flush(flushToDisk: true);
        }

        if (backup is not null && File.Exists(path)) File.Copy(path, backup, overwrite: true);
        File.Move(temporary, path, overwrite: true);
    }
}
