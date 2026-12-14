using System.IO.Compression;

namespace PokeChest.Core;

/// <summary>Um save pode ser o arquivo do jogo ou um .zip de backup do JKSV que o contém.</summary>
public static class SaveContainer
{
    public const long MaxBytes = 64 * 1024 * 1024;

    /// <summary>Nomes dos saves de Switch (JKSV) e de 3DS (Checkpoint/JKSM).</summary>
    public static readonly string[] SaveNames = ["main", "SaveData.bin", "savedata.bin"];

    /// <summary>Extensões de saves de emulador e de backup dos jogos de GB, GBA e DS.</summary>
    public static readonly string[] OldExtensions = [".sav", ".dsv", ".srm", ".sa1", ".fla", ".bin", ".dat", ".raw"];

    /// <summary>Saves de GB, GBA, DS e 3DS têm no máximo alguns MB.</summary>
    public const long MaxOldBytes = 4 * 1024 * 1024;

    /// <summary>Pode ser um save, pelo nome; quem confirma é o PKHeX ao abrir.</summary>
    public static bool IsCandidate(string path, long length)
    {
        var name = Path.GetFileName(path);
        if (IsZip(path) || SaveNames.Contains(name, StringComparer.OrdinalIgnoreCase)) return true;
        return length <= MaxOldBytes && OldExtensions.Contains(Path.GetExtension(path), StringComparer.OrdinalIgnoreCase);
    }

    public static bool IsZip(string path) => path.EndsWith(".zip", StringComparison.OrdinalIgnoreCase);

    /// <summary>Os bytes do save, ou null se o .zip não tiver um.</summary>
    public static byte[]? Extract(string path, byte[] content)
    {
        if (!IsZip(path)) return content.ToArray();

        try
        {
            using var zip = new ZipArchive(new MemoryStream(content, writable: false), ZipArchiveMode.Read);
            var entry = Find(zip);
            if (entry is null || entry.Length > MaxBytes) return null;

            using var stream = entry.Open();
            var bytes = new byte[entry.Length];
            stream.ReadExactly(bytes);
            return bytes;
        }
        catch (Exception error) when (error is InvalidDataException or EndOfStreamException)
        {
            return null;
        }
    }

    /// <summary>O arquivo a gravar: o save novo, ou o mesmo .zip com o save trocado.</summary>
    public static byte[] Pack(string path, byte[] original, byte[] save)
    {
        if (!IsZip(path)) return save;

        using var buffer = new MemoryStream();
        buffer.Write(original);
        using (var zip = new ZipArchive(buffer, ZipArchiveMode.Update, leaveOpen: true))
        {
            var entry = Find(zip) ?? throw new MoveException("O .zip não contém mais um save.");
            var name = entry.FullName;
            entry.Delete();
            using var stream = zip.CreateEntry(name).Open();
            stream.Write(save);
        }

        return buffer.ToArray();
    }

    private static ZipArchiveEntry? Find(ZipArchive zip) =>
        SaveNames
            .Select(name => zip.Entries.FirstOrDefault(entry => entry.Name.Equals(name, StringComparison.OrdinalIgnoreCase)))
            .FirstOrDefault(entry => entry is not null);
}
