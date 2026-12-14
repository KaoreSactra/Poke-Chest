using PKHeX.Core;

namespace PokeChest.Core;

public sealed record BoxInfo(string Name, IReadOnlyList<PokemonInfo?> Slots);

public sealed record SaveInfo(
    string Game,
    string Trainer,
    int Columns,
    IReadOnlyList<PokemonInfo> Party,
    IReadOnlyList<BoxInfo> Boxes);

/// <summary>Leitura de saves dos jogos principais, de Red/Blue a Z-A. Não altera o arquivo.</summary>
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

        // Boxes de 30 em 6 colunas; Let's Go (25) e os jogos de GB (20), em 5.
        var columns = save.BoxSlotCount % 6 == 0 ? 6 : 5;

        return new SaveInfo(GameName(save)!, save.OT, columns, party, boxes);
    }

    /// <summary>Só os jogos principais; Stadium, Colosseum, Box, Ranch e afins ficam de fora.</summary>
    public static string? GameName(SaveFile save) => save switch
    {
        SAV1 when save.Version == GameVersion.YW => "Yellow",
        SAV1 => "Red / Blue",
        SAV2 when save.Version == GameVersion.C => "Crystal",
        SAV2 => "Gold / Silver",
        SAV3RS => "Ruby / Sapphire",
        SAV3E => "Emerald",
        SAV3FRLG => "FireRed / LeafGreen",
        SAV4DP => "Diamond / Pearl",
        SAV4Pt => "Platinum",
        SAV4HGSS => "HeartGold / SoulSilver",
        SAV5BW => "Black / White",
        SAV5B2W2 => "Black 2 / White 2",
        SAV6AODemo => null,
        SAV6XY => "X / Y",
        SAV6AO => "Omega Ruby / Alpha Sapphire",
        SAV7SM => "Sun / Moon",
        SAV7USUM => "Ultra Sun / Ultra Moon",
        SAV7b => "Let's Go Pikachu / Eevee",
        SAV8SWSH => "Sword / Shield",
        SAV8BS => "Brilliant Diamond / Shining Pearl",
        SAV8LA => "Legends: Arceus",
        SAV9SV => "Scarlet / Violet",
        SAV9ZA => "Legends: Z-A",
        _ => null,
    };
}
