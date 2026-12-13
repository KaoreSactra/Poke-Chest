using PKHeX.Core;

namespace PokeChest.Core;

public sealed record StatLine(int Value, int Iv, int Effort);

/// <summary>Os dados de um exemplar. Campos nulos: o jogo dele não tem essa mecânica.</summary>
/// <param name="Stats">Na ordem PS, Ataque, Defesa, Atq. Esp., Def. Esp., Velocidade.</param>
/// <param name="EffortName">"EVs", "AVs" (Let's Go) ou "GVs" (Arceus).</param>
public sealed record PokemonDetails(
    PokemonInfo Info,
    IReadOnlyList<int> Types,
    int Gender,
    string Nature,
    string? StatNature,
    string? Ability,
    int AbilityId,
    bool HiddenAbility,
    string? Item,
    int? TeraType,
    bool Alpha,
    bool Gigantamax,
    IReadOnlyList<StatLine> Stats,
    string EffortName,
    IReadOnlyList<Move> Moves,
    string Trainer,
    string TrainerId,
    string Game,
    string MetLocation,
    int MetLevel,
    DateOnly? MetDate,
    string Ball,
    int Friendship)
{
    internal static PokemonDetails? From(PKM pk)
    {
        if (PokemonInfo.From(pk) is not { } info) return null;

        var strings = GameInfo.Strings;
        // O PKHeX ordena os atributos como PS, Atq, Def, Velocidade, Atq. Esp., Def. Esp.
        var values = pk.GetStats(pk.PersonalInfo);
        int[] ivs = [pk.IV_HP, pk.IV_ATK, pk.IV_DEF, pk.IV_SPA, pk.IV_SPD, pk.IV_SPE];
        var (effortName, effort) = pk switch
        {
            PB7 p => ("AVs", new int[] { p.AV_HP, p.AV_ATK, p.AV_DEF, p.AV_SPA, p.AV_SPD, p.AV_SPE }),
            PA8 p => ("GVs", [p.GV_HP, p.GV_ATK, p.GV_DEF, p.GV_SPA, p.GV_SPD, p.GV_SPE]),
            _ => ("EVs", [pk.EV_HP, pk.EV_ATK, pk.EV_DEF, pk.EV_SPA, pk.EV_SPD, pk.EV_SPE]),
        };
        int[] order = [0, 1, 2, 4, 5, 3];

        (ushort Id, int Pp)[] moves =
            [(pk.Move1, pk.Move1_PP), (pk.Move2, pk.Move2_PP), (pk.Move3, pk.Move3_PP), (pk.Move4, pk.Move4_PP)];

        // Let's Go e Z-A não usam habilidades.
        var hasAbility = pk is not (PB7 or PA9) && pk.Ability > 0;

        return new PokemonDetails(
            info,
            Dex.Find(pk.Species, pk.Form)?.Types ?? Dex.Find(pk.Species, 0)!.Types,
            pk.Gender,
            strings.Natures[(int)pk.Nature],
            pk.StatAlignment == pk.Nature ? null : strings.Natures[(int)pk.StatAlignment],
            hasAbility ? strings.Ability[pk.Ability] : null,
            hasAbility ? pk.Ability : 0,
            hasAbility && pk.AbilityNumber == 4,
            pk.HeldItem > 0 && pk.HeldItem < strings.Item.Count ? strings.Item[pk.HeldItem] : null,
            pk is PK9 paldean ? (int)paldean.TeraType : null,
            pk is IAlpha { IsAlpha: true },
            pk is IGigantamax { CanGigantamax: true },
            order.Select((from, index) => new StatLine(values[from], ivs[index], effort[index])).ToList(),
            effortName,
            moves.Where(move => move.Id != 0)
                .Select(move => new Move(move.Id, strings.Move[move.Id], MoveInfo.GetType(move.Id, pk.Context), move.Pp, 0))
                .ToList(),
            pk.OriginalTrainerName,
            $"{pk.DisplayTID}",
            (int)pk.Version < strings.gamelist.Length ? strings.gamelist[(int)pk.Version] : $"{pk.Version}",
            strings.GetLocationName(false, pk.MetLocation, pk.Format, pk.Generation, pk.Version),
            pk.MetLevel,
            pk.MetDate,
            pk.Ball < strings.balllist.Length ? strings.balllist[pk.Ball] : "",
            pk.CurrentFriendship);
    }
}
