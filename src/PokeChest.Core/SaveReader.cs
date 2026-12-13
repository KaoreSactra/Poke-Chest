using PKHeX.Core;

namespace PokeChest.Core;

public sealed record BoxInfo(string Name, IReadOnlyList<PokemonInfo?> Slots);

public sealed record SaveInfo(
    string Game,
    string Trainer,
    int Columns,
    IReadOnlyList<PokemonInfo> Party,
    IReadOnlyList<BoxInfo> Boxes);

/// <summary>Leitura de saves de Switch. Não altera o arquivo.</summary>
public static class SaveReader
{
    public static SaveFile? Open(byte[] data) =>
        SaveUtil.TryGetSaveFile(data, out var save) && GameName(save) is not null ? save : null;

    public static SaveInfo Read(SaveFile save)
    {
        var party = save.HasParty
            ? save.PartyData.Select(PokemonInfo.From).OfType<PokemonInfo>().ToList()
            : [];

        var boxes = Enumerable.Range(0, save.BoxCount)
            .Select(box => new BoxInfo(
                save is IBoxDetailNameRead names ? names.GetBoxName(box) : $"Box {box + 1}",
                Enumerable.Range(0, save.BoxSlotCount)
                    .Select(slot => PokemonInfo.From(save.GetBoxSlotAtIndex(box, slot)))
                    .ToList()))
            .ToList();

        // Let's Go usa boxes de 25 espaços; os demais, de 30.
        var columns = save.BoxSlotCount == 25 ? 5 : 6;

        return new SaveInfo(GameName(save)!, save.OT, columns, party, boxes);
    }

    public static string? GameName(SaveFile save) => save switch
    {
        SAV7b => "Let's Go Pikachu / Eevee",
        SAV8SWSH => "Sword / Shield",
        SAV8BS => "Brilliant Diamond / Shining Pearl",
        SAV8LA => "Legends: Arceus",
        SAV9SV => "Scarlet / Violet",
        SAV9ZA => "Legends: Z-A",
        _ => null,
    };
}
