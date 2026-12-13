using PKHeX.Core;

namespace PokeChest.Core;

public static class DexReader
{
    private sealed record Game(
        GameVersion Version,
        EntityContext Context,
        Func<ushort, byte, bool> Has,
        Func<ushort, byte, PersonalInfo> Info,
        Func<PKM> Blank,
        Func<ushort, byte, Learnset> Learnset,
        Action<bool[], PKM, EvoCriteria, MoveSourceType> AllMoves,
        Func<ushort, byte, ushort[]>? EggMoves,
        bool HasAbilities);

    private static readonly Dictionary<string, Game> Games = CreateGames();

    private static Game ForContext(EntityContext context) => Games.Values.First(game => game.Context == context);

    internal static bool Exists(EntityContext context, ushort species, byte form) => ForContext(context).Has(species, form);

    /// <summary>Golpes que a espécie (ou uma pré-evolução dela) aprende no jogo.</summary>
    internal static HashSet<ushort> Learnable(EntityContext context, PKM pk)
    {
        var game = ForContext(context);
        var line = EvolutionTree.GetEvolutionTree(context).Reverse.GetPreEvolutions(pk.Species, pk.Form)
            .Append((pk.Species, pk.Form));
        var moves = new HashSet<ushort>();

        foreach (var (species, form) in line)
        {
            if (!game.Has(species, form)) continue;
            var known = new bool[GameInfo.Strings.Move.Count];
            var evolution = new EvoCriteria { Species = species, Form = form, LevelMin = 1, LevelMax = 100 };
            game.AllMoves(known, pk, evolution, MoveSourceType.All);
            for (ushort id = 1; id < known.Length; id++)
                if (known[id]) moves.Add(id);
            foreach (var id in game.Learnset(species, form).GetAllMoves())
                moves.Add(id);
            foreach (var id in game.EggMoves?.Invoke(species, form) ?? [])
                moves.Add(id);
        }

        moves.Remove(0);
        return moves;
    }

    /// <summary>Os quatro golpes mais recentes por nível, até o nível atual.</summary>
    internal static List<ushort> LevelMoves(EntityContext context, PKM pk)
    {
        var learnset = ForContext(context).Learnset(pk.Species, pk.Form);
        var moves = learnset.GetAllMoves().ToArray();
        var levels = learnset.GetAllLevels().ToArray();
        return moves.Where((id, index) => id != 0 && levels[index] <= pk.CurrentLevel).Distinct().TakeLast(4).ToList();
    }

    public static DexEntry? Read(int number, int form, string gameKey)
    {
        if (Dex.Find(number, form) is not { } entry || !Games.ContainsKey(gameKey))
            return null;

        var species = (ushort)number;
        var available = Games.Where(pair => pair.Value.Has(species, (byte)form)).Select(pair => pair.Key).ToList();
        if (available.Count == 0)
            return new DexEntry(entry, available, gameKey, null);

        // Megas e algumas formas só existem em parte dos jogos.
        var shown = available.Contains(gameKey) ? gameKey : available[^1];
        var game = Games[shown];
        var mega = entry.Kind == "mega";
        // Mega é um estado de batalha: golpes, evolução e locais são os da forma padrão.
        var learnForm = mega ? (byte)0 : (byte)form;

        var info = game.Info(species, (byte)form);
        var details = new DexDetails(
            info.Type1 == info.Type2 ? [info.Type1] : [info.Type1, info.Type2],
            new Stats(info.HP, info.ATK, info.DEF, info.SPA, info.SPD, info.SPE),
            game.HasAbilities && info is IPersonalAbility12H abilities ? ReadAbilities(abilities) : null,
            game.EggMoves is null
                ? null
                : new Breeding(
                    new int[] { info.EggGroup1, info.EggGroup2 }.Distinct().ToList(),
                    info.Gender,
                    info.HatchCycles),
            new Training(
                info.CatchRate,
                info.BaseFriendship,
                info.BaseEXP,
                info.EXPGrowth,
                new Stats(info.EV_HP, info.EV_ATK, info.EV_DEF, info.EV_SPA, info.EV_SPD, info.EV_SPE)),
            ReadEvolutions(game, species, learnForm),
            mega ? [] : ReadPlaces(game, species, learnForm),
            ReadMoves(game, species, learnForm));

        return new DexEntry(entry, available, shown, details);
    }

    private static List<Ability> ReadAbilities(IPersonalAbility12H info)
    {
        var list = new List<Ability> { new(info.Ability1, GameInfo.Strings.Ability[info.Ability1], false) };
        if (info.Ability2 != info.Ability1)
            list.Add(new(info.Ability2, GameInfo.Strings.Ability[info.Ability2], false));
        if (info.AbilityH != info.Ability1)
            list.Add(new(info.AbilityH, GameInfo.Strings.Ability[info.AbilityH], true));
        return list;
    }

    private static List<Evolution> ReadEvolutions(Game game, ushort species, byte form)
    {
        var tree = EvolutionTree.GetEvolutionTree(game.Context);
        var root = tree.GetBaseSpeciesForm(species, form);
        var pending = new Queue<(ushort Species, byte Form)>([(root.Species, root.Form)]);
        var seen = new HashSet<(ushort, byte)>();
        var edges = new List<(DexSpecies From, DexSpecies To, string How)>();

        while (pending.TryDequeue(out var current))
        {
            if (!seen.Add(current)) continue;
            foreach (var method in tree.Forward.GetForward(current.Species, current.Form).Span)
            {
                var next = method.GetDestinationForm(current.Form);
                if (method.Species == 0 || !game.Has(method.Species, next)) continue;
                edges.Add((Node(current.Species, current.Form), Node(method.Species, next), Describe(method)));
                pending.Enqueue((method.Species, next));
            }
        }

        return edges
            .GroupBy(edge => (edge.From.Key, edge.To.Key))
            .Select(pair => new Evolution(
                pair.First().From,
                pair.First().To,
                string.Join(" ou ", pair.Select(edge => edge.How).Distinct())))
            .ToList();

        // Formas que não são regionais nem mega aparecem como a espécie.
        static DexSpecies Node(ushort species, byte form) => Dex.Find(species, form) ?? Dex.Find(species, 0)!;
    }

    private static string Describe(EvolutionMethod method)
    {
        var strings = GameInfo.Strings;
        string Item() => strings.Item[method.Argument];
        var level = method.Level > 0 ? $"Nível {method.Level}" : "Subir de nível";

        return method.Method switch
        {
            EvolutionType.LevelUp => level,
            EvolutionType.LevelUpFriendship => "Amizade alta",
            EvolutionType.LevelUpFriendshipMorning => "Amizade alta, de dia",
            EvolutionType.LevelUpFriendshipNight => "Amizade alta, à noite",
            EvolutionType.LevelUpMorning => $"{level}, de dia",
            EvolutionType.LevelUpNight => $"{level}, à noite",
            EvolutionType.LevelUpDusk => $"{level}, ao entardecer",
            EvolutionType.LevelUpMale => $"{level} (macho)",
            EvolutionType.LevelUpFemale => $"{level} (fêmea)",
            EvolutionType.Trade => "Troca",
            EvolutionType.TradeHeldItem => $"Troca segurando {Item()}",
            EvolutionType.UseItem => $"Usar {Item()}",
            EvolutionType.UseItemMale => $"Usar {Item()} (macho)",
            EvolutionType.UseItemFemale => $"Usar {Item()} (fêmea)",
            EvolutionType.LevelUpHeldItemDay => $"Subir de nível segurando {Item()}, de dia",
            EvolutionType.LevelUpHeldItemNight => $"Subir de nível segurando {Item()}, à noite",
            EvolutionType.LevelUpKnowMove => $"Subir de nível sabendo {strings.Move[method.Argument]}",
            _ => $"Condição especial ({method.Method})",
        };
    }

    private static List<Place> ReadPlaces(Game game, ushort species, byte form)
    {
        var pk = game.Blank();
        pk.Species = species;
        pk.Form = form;
        pk.Version = game.Version;

        return EncounterMovesetGenerator
            .GenerateEncounters(pk, ReadOnlyMemory<ushort>.Empty, [game.Version])
            .Where(found => found.Species == species && (found.Form == form || found.Form >= 30) && !found.IsEgg && found.Location != 0 && found is not MysteryGift)
            .Select(found => (
                Name: GameInfo.Strings.GetLocationName(false, found.Location, pk.Format, found.Generation, game.Version),
                found.LevelMin,
                found.LevelMax))
            .Where(found => !string.IsNullOrWhiteSpace(found.Name))
            .GroupBy(found => found.Name)
            .Select(place => new Place(place.Key!, place.Min(f => f.LevelMin), place.Max(f => f.LevelMax)))
            .OrderBy(place => place.LevelMin)
            .ToList();
    }

    private static Moves ReadMoves(Game game, ushort species, byte form)
    {
        var pk = game.Blank();
        pk.Species = species;
        pk.Form = form;
        pk.Version = game.Version;
        var evolution = new EvoCriteria { Species = species, Form = form, LevelMin = 1, LevelMax = 100 };

        Move ToMove(ushort id, int level = 0) => new(
            id,
            GameInfo.Strings.Move[id],
            MoveInfo.GetType(id, game.Context),
            MoveInfo.GetPP(game.Context, id),
            level);

        List<Move> FromSource(MoveSourceType source)
        {
            var known = new bool[GameInfo.Strings.Move.Count];
            game.AllMoves(known, pk, evolution, source);
            return Enumerable.Range(1, known.Length - 1)
                .Where(id => known[id])
                .Select(id => ToMove((ushort)id))
                .OrderBy(move => move.Name)
                .ToList();
        }

        var learnset = game.Learnset(species, form);
        var moves = learnset.GetAllMoves().ToArray();
        var levels = learnset.GetAllLevels().ToArray();

        return new Moves(
            moves.Select((id, index) => ToMove(id, levels[index])).Where(move => move.Id != 0).ToList(),
            FromSource(MoveSourceType.Machine | MoveSourceType.TechnicalRecord),
            FromSource(MoveSourceType.AllTutors),
            game.EggMoves?.Invoke(species, form).Where(id => id != 0).Select(id => ToMove(id)).OrderBy(m => m.Name).ToList() ?? []);
    }

    private static Dictionary<string, Game> CreateGames()
    {
        static Game LetsGo(GameVersion version) => new(
            version,
            EntityContext.Gen7b,
            (species, form) => species is <= 151 or 808 or 809 && PersonalTable.GG.IsPresentInGame(species, form),
            (species, form) => PersonalTable.GG.GetFormEntry(species, form),
            () => new PB7(),
            (species, form) => LearnSource7GG.Instance.GetLearnset(species, form),
            (result, pk, evo, types) => LearnSource7GG.Instance.GetAllMoves(result, pk, evo, types),
            EggMoves: null,
            HasAbilities: false);

        static Game SwordShield(GameVersion version) => new(
            version,
            EntityContext.Gen8,
            (species, form) => PersonalTable.SWSH.IsPresentInGame(species, form),
            (species, form) => PersonalTable.SWSH.GetFormEntry(species, form),
            () => new PK8(),
            (species, form) => LearnSource8SWSH.Instance.GetLearnset(species, form),
            (result, pk, evo, types) => LearnSource8SWSH.Instance.GetAllMoves(result, pk, evo, types),
            (species, form) => LearnSource8SWSH.Instance.GetEggMoves(species, form).ToArray(),
            HasAbilities: true);

        static Game Sinnoh(GameVersion version) => new(
            version,
            EntityContext.Gen8b,
            (species, form) => PersonalTable.BDSP.IsPresentInGame(species, form),
            (species, form) => PersonalTable.BDSP.GetFormEntry(species, form),
            () => new PB8(),
            (species, form) => LearnSource8BDSP.Instance.GetLearnset(species, form),
            (result, pk, evo, types) => LearnSource8BDSP.Instance.GetAllMoves(result, pk, evo, types),
            (species, form) => LearnSource8BDSP.Instance.GetEggMoves(species, form).ToArray(),
            HasAbilities: true);

        static Game Paldea(GameVersion version) => new(
            version,
            EntityContext.Gen9,
            (species, form) => PersonalTable.SV.IsPresentInGame(species, form),
            (species, form) => PersonalTable.SV.GetFormEntry(species, form),
            () => new PK9(),
            (species, form) => LearnSource9SV.Instance.GetLearnset(species, form),
            (result, pk, evo, types) => LearnSource9SV.Instance.GetAllMoves(result, pk, evo, types),
            (species, form) => LearnSource9SV.Instance.GetEggMoves(species, form).ToArray(),
            HasAbilities: true);

        return new Dictionary<string, Game>
        {
            ["gp"] = LetsGo(GameVersion.GP),
            ["ge"] = LetsGo(GameVersion.GE),
            ["sw"] = SwordShield(GameVersion.SW),
            ["sh"] = SwordShield(GameVersion.SH),
            ["bd"] = Sinnoh(GameVersion.BD),
            ["sp"] = Sinnoh(GameVersion.SP),
            ["pla"] = new Game(
                GameVersion.PLA,
                EntityContext.Gen8a,
                (species, form) => PersonalTable.LA.IsPresentInGame(species, form),
                (species, form) => PersonalTable.LA.GetFormEntry(species, form),
                () => new PA8(),
                (species, form) => LearnSource8LA.Instance.GetLearnset(species, form),
                (result, pk, evo, types) => LearnSource8LA.Instance.GetAllMoves(result, pk, evo, types),
                EggMoves: null,
                HasAbilities: true),
            ["sl"] = Paldea(GameVersion.SL),
            ["vl"] = Paldea(GameVersion.VL),
            ["za"] = new Game(
                GameVersion.ZA,
                EntityContext.Gen9a,
                (species, form) => PersonalTable.ZA.IsPresentInGame(species, form),
                (species, form) => PersonalTable.ZA.GetFormEntry(species, form),
                () => new PA9(),
                (species, form) => LearnSource9ZA.Instance.GetLearnset(species, form),
                (result, pk, evo, types) => LearnSource9ZA.Instance.GetAllMoves(result, pk, evo, types),
                EggMoves: null,
                HasAbilities: false),
        };
    }
}
