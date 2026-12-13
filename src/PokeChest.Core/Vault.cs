using System.Text.Json;
using PKHeX.Core;

namespace PokeChest.Core;

/// <summary>Um Pokémon guardado: os bytes do jogo de origem, sem conversão.</summary>
internal sealed record Stored(int Box, int Slot, string Format, byte[] Data, string Origin, DateTime StoredAt)
{
    public PKM ToPkm()
    {
        var data = Data.ToArray();
        return Format switch
        {
            nameof(PB7) => new PB7(data),
            nameof(PK8) => new PK8(data),
            nameof(PB8) => new PB8(data),
            nameof(PA8) => new PA8(data),
            nameof(PK9) => new PK9(data),
            nameof(PA9) => new PA9(data),
            _ => throw new MoveException($"Formato desconhecido no cofre: {Format}."),
        };
    }
}

/// <summary>O cofre do app, num arquivo JSON gravado de forma atômica, com a versão anterior ao lado.</summary>
internal sealed class Vault(string file)
{
    public const int SlotsPerBox = 30;
    private const int MinimumBoxes = 8;

    public List<Stored> Read() => File.Exists(file)
        ? JsonSerializer.Deserialize<List<Stored>>(File.ReadAllBytes(file))
            ?? throw new MoveException("O arquivo do cofre está vazio ou inválido.")
        : [];

    public void Write(List<Stored> entries) =>
        Files.Replace(file, JsonSerializer.SerializeToUtf8Bytes(entries), backup: file + ".bak");

    /// <summary>Sempre sobra uma box livre no fim.</summary>
    public static int BoxCount(List<Stored> entries) =>
        Math.Max(MinimumBoxes, entries.Select(entry => entry.Box + 2).DefaultIfEmpty().Max());
}
