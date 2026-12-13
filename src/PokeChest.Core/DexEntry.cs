using PKHeX.Core;

namespace PokeChest.Core;

public sealed record Stats(int Hp, int Atk, int Def, int SpA, int SpD, int Spe);

public sealed record Ability(int Id, string Name, bool Hidden);

public sealed record Breeding(IReadOnlyList<int> EggGroups, int Gender, int HatchCycles);

public sealed record Training(int CatchRate, int BaseFriendship, int BaseExp, int Growth, Stats Evs);

public sealed record Evolution(DexSpecies From, DexSpecies To, string How);

public sealed record Place(string Name, int LevelMin, int LevelMax);

public sealed record Move(int Id, string Name, int Type, int Pp, int Level);

public sealed record Moves(
    IReadOnlyList<Move> Level,
    IReadOnlyList<Move> Machine,
    IReadOnlyList<Move> Tutor,
    IReadOnlyList<Move> Egg);

/// <summary>Dados de uma espécie ou forma. Game é o jogo mostrado: o pedido, ou o primeiro que a tem.</summary>
public sealed record DexEntry(DexSpecies Species, IReadOnlyList<string> Games, string Game, DexDetails? Details);

/// <summary>Abilities e Breeding são nulos quando o jogo não tem essas mecânicas.</summary>
public sealed record DexDetails(
    IReadOnlyList<int> Types,
    Stats Stats,
    IReadOnlyList<Ability>? Abilities,
    Breeding? Breeding,
    Training Training,
    IReadOnlyList<Evolution> Evolutions,
    IReadOnlyList<Place> Places,
    Moves Moves);
