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

    /// <summary>O jogo do save: vários jogos dividem a geração, mas não as espécies nem os golpes.</summary>
    private static Game ForSave(SaveFile save) =>
        Games.Values.FirstOrDefault(game => game.Version == save.Version)
        ?? Games.Values.FirstOrDefault(game => save.Version.Contains(game.Version))
        ?? Games.Values.Last(game => game.Context == save.Context);

    internal static bool Exists(SaveFile save, ushort species, byte form) => ForSave(save).Has(species, form);

    /// <summary>Golpes que a espécie (ou uma pré-evolução dela) aprende no jogo.</summary>
    internal static HashSet<ushort> Learnable(SaveFile save, PKM pk)
    {
        var game = ForSave(save);
        var line = EvolutionTree.GetEvolutionTree(game.Context).Reverse.GetPreEvolutions(pk.Species, pk.Form)
            .Append((pk.Species, pk.Form));
        var moves = new HashSet<ushort>();

        foreach (var (species, form) in line)
        {
            if (!game.Has(species, form)) continue;
            var known = new bool[GameInfo.Strings.Move.Count];
            var evolution = new EvoCriteria { Species = species, Form = form, LevelMin = 1, LevelMax = 100 };
            AllMoves(game, known, pk, evolution, MoveSourceType.All);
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

    /// <summary>
    /// Golpes de várias fontes de uma vez. Se o PKHeX falhar numa delas (os tutores especiais de
    /// Diamond/Pearl/Platinum estouram índice), refaz fonte por fonte e pula só a que quebra.
    /// </summary>
    private static void AllMoves(Game game, bool[] known, PKM pk, EvoCriteria evolution, MoveSourceType types)
    {
        try
        {
            game.AllMoves(known, pk, evolution, types);
        }
        catch (IndexOutOfRangeException)
        {
            foreach (var single in Enum.GetValues<MoveSourceType>())
            {
                // Só as fontes simples (um bit) pedidas.
                if (single == 0 || (single & (single - 1)) != 0 || (types & single) == 0) continue;
                try
                {
                    game.AllMoves(known, pk, evolution, single);
                }
                catch (IndexOutOfRangeException)
                {
                }
            }
        }
    }

    /// <summary>Os quatro golpes mais recentes por nível, até o nível atual.</summary>
    internal static List<ushort> LevelMoves(SaveFile save, PKM pk)
    {
        var learnset = ForSave(save).Learnset(pk.Species, pk.Form);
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
            !game.HasAbilities ? null
                : info is IPersonalAbility12H hidden ? ReadAbilities(hidden)
                : info is IPersonalAbility12 pair ? ReadAbilities(pair)
                : null,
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

    /// <summary>Gerações 3 e 4: duas habilidades, sem a oculta.</summary>
    private static List<Ability> ReadAbilities(IPersonalAbility12 info)
    {
        var list = new List<Ability> { new(info.Ability1, GameInfo.Strings.Ability[info.Ability1], false) };
        if (info.Ability2 != info.Ability1 && info.Ability2 != 0)
            list.Add(new(info.Ability2, GameInfo.Strings.Ability[info.Ability2], false));
        return list;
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
            AllMoves(game, known, pk, evolution, source);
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
        // Gerações 1 a 7: a tabela de atributos não limita as espécies à geração, então o limite vai junto.
        static Game Classic(
            GameVersion version, EntityContext context, ushort last,
            Func<ushort, byte, bool> present, Func<ushort, byte, PersonalInfo> info, Func<PKM> blank,
            Func<ushort, byte, Learnset> learnset, Action<bool[], PKM, EvoCriteria, MoveSourceType> all,
            Func<ushort, byte, ushort[]>? eggs) => new(
            version, context, (species, form) => species <= last && present(species, form), info, blank, learnset, all,
            eggs, HasAbilities: context >= EntityContext.Gen3);

        static Game RedBlue(GameVersion version) => Classic(version, EntityContext.Gen1, 151,
            PersonalTable.RB.IsPresentInGame, PersonalTable.RB.GetFormEntry, () => new PK1(),
            LearnSource1RB.Instance.GetLearnset, (r, pk, evo, t) => LearnSource1RB.Instance.GetAllMoves(r, pk, evo, t), null);
        static Game GoldSilver(GameVersion version) => Classic(version, EntityContext.Gen2, 251,
            PersonalTable.GS.IsPresentInGame, PersonalTable.GS.GetFormEntry, () => new PK2(),
            LearnSource2GS.Instance.GetLearnset, (r, pk, evo, t) => LearnSource2GS.Instance.GetAllMoves(r, pk, evo, t),
            (s, f) => LearnSource2GS.Instance.GetEggMoves(s, f).ToArray());
        static Game RubySapphire(GameVersion version) => Classic(version, EntityContext.Gen3, 386,
            PersonalTable.RS.IsPresentInGame, PersonalTable.RS.GetFormEntry, () => new PK3(),
            LearnSource3RS.Instance.GetLearnset, (r, pk, evo, t) => LearnSource3RS.Instance.GetAllMoves(r, pk, evo, t),
            (s, f) => LearnSource3RS.Instance.GetEggMoves(s, f).ToArray());
        static Game DiamondPearl(GameVersion version) => Classic(version, EntityContext.Gen4, 493,
            PersonalTable.DP.IsPresentInGame, PersonalTable.DP.GetFormEntry, () => new PK4(),
            LearnSource4DP.Instance.GetLearnset, (r, pk, evo, t) => LearnSource4DP.Instance.GetAllMoves(r, pk, evo, t),
            (s, f) => LearnSource4DP.Instance.GetEggMoves(s, f).ToArray());
        static Game HeartGold(GameVersion version) => Classic(version, EntityContext.Gen4, 493,
            PersonalTable.HGSS.IsPresentInGame, PersonalTable.HGSS.GetFormEntry, () => new PK4(),
            LearnSource4HGSS.Instance.GetLearnset, (r, pk, evo, t) => LearnSource4HGSS.Instance.GetAllMoves(r, pk, evo, t),
            (s, f) => LearnSource4HGSS.Instance.GetEggMoves(s, f).ToArray());
        static Game BlackWhite(GameVersion version) => Classic(version, EntityContext.Gen5, 649,
            PersonalTable.BW.IsPresentInGame, PersonalTable.BW.GetFormEntry, () => new PK5(),
            LearnSource5BW.Instance.GetLearnset, (r, pk, evo, t) => LearnSource5BW.Instance.GetAllMoves(r, pk, evo, t),
            (s, f) => LearnSource5BW.Instance.GetEggMoves(s, f).ToArray());
        static Game Black2White2(GameVersion version) => Classic(version, EntityContext.Gen5, 649,
            PersonalTable.B2W2.IsPresentInGame, PersonalTable.B2W2.GetFormEntry, () => new PK5(),
            LearnSource5B2W2.Instance.GetLearnset, (r, pk, evo, t) => LearnSource5B2W2.Instance.GetAllMoves(r, pk, evo, t),
            (s, f) => LearnSource5B2W2.Instance.GetEggMoves(s, f).ToArray());
        static Game XY(GameVersion version) => Classic(version, EntityContext.Gen6, 721,
            PersonalTable.XY.IsPresentInGame, PersonalTable.XY.GetFormEntry, () => new PK6(),
            LearnSource6XY.Instance.GetLearnset, (r, pk, evo, t) => LearnSource6XY.Instance.GetAllMoves(r, pk, evo, t),
            (s, f) => LearnSource6XY.Instance.GetEggMoves(s, f).ToArray());
        static Game OmegaAlpha(GameVersion version) => Classic(version, EntityContext.Gen6, 721,
            PersonalTable.AO.IsPresentInGame, PersonalTable.AO.GetFormEntry, () => new PK6(),
            LearnSource6AO.Instance.GetLearnset, (r, pk, evo, t) => LearnSource6AO.Instance.GetAllMoves(r, pk, evo, t),
            (s, f) => LearnSource6AO.Instance.GetEggMoves(s, f).ToArray());
        static Game SunMoon(GameVersion version) => Classic(version, EntityContext.Gen7, 802,
            PersonalTable.SM.IsPresentInGame, PersonalTable.SM.GetFormEntry, () => new PK7(),
            LearnSource7SM.Instance.GetLearnset, (r, pk, evo, t) => LearnSource7SM.Instance.GetAllMoves(r, pk, evo, t),
            (s, f) => LearnSource7SM.Instance.GetEggMoves(s, f).ToArray());
        static Game UltraSunMoon(GameVersion version) => Classic(version, EntityContext.Gen7, 807,
            PersonalTable.USUM.IsPresentInGame, PersonalTable.USUM.GetFormEntry, () => new PK7(),
            LearnSource7USUM.Instance.GetLearnset, (r, pk, evo, t) => LearnSource7USUM.Instance.GetAllMoves(r, pk, evo, t),
            (s, f) => LearnSource7USUM.Instance.GetEggMoves(s, f).ToArray());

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

        // Do mais antigo ao mais novo: sem a espécie no jogo pedido, o painel mostra o último que a tem.
        return new Dictionary<string, Game>
        {
            ["rd"] = RedBlue(GameVersion.RD),
            // O Blue de fora do Japão tem os encontros do Green japonês.
            ["bu"] = RedBlue(GameVersion.GN),
            ["yw"] = Classic(GameVersion.YW, EntityContext.Gen1, 151,
                PersonalTable.Y.IsPresentInGame, PersonalTable.Y.GetFormEntry, () => new PK1(),
                LearnSource1YW.Instance.GetLearnset, (r, pk, evo, t) => LearnSource1YW.Instance.GetAllMoves(r, pk, evo, t), null),
            ["gd"] = GoldSilver(GameVersion.GD),
            ["si"] = GoldSilver(GameVersion.SI),
            ["c"] = Classic(GameVersion.C, EntityContext.Gen2, 251,
                PersonalTable.C.IsPresentInGame, PersonalTable.C.GetFormEntry, () => new PK2(),
                LearnSource2C.Instance.GetLearnset, (r, pk, evo, t) => LearnSource2C.Instance.GetAllMoves(r, pk, evo, t),
                (s, f) => LearnSource2C.Instance.GetEggMoves(s, f).ToArray()),
            ["r"] = RubySapphire(GameVersion.R),
            ["s"] = RubySapphire(GameVersion.S),
            ["e"] = Classic(GameVersion.E, EntityContext.Gen3, 386,
                PersonalTable.E.IsPresentInGame, PersonalTable.E.GetFormEntry, () => new PK3(),
                LearnSource3E.Instance.GetLearnset, (r, pk, evo, t) => LearnSource3E.Instance.GetAllMoves(r, pk, evo, t),
                (s, f) => LearnSource3E.Instance.GetEggMoves(s, f).ToArray()),
            ["fr"] = Classic(GameVersion.FR, EntityContext.Gen3, 386,
                PersonalTable.FR.IsPresentInGame, PersonalTable.FR.GetFormEntry, () => new PK3(),
                LearnSource3FR.Instance.GetLearnset, (r, pk, evo, t) => LearnSource3FR.Instance.GetAllMoves(r, pk, evo, t),
                (s, f) => LearnSource3FR.Instance.GetEggMoves(s, f).ToArray()),
            ["lg"] = Classic(GameVersion.LG, EntityContext.Gen3, 386,
                PersonalTable.LG.IsPresentInGame, PersonalTable.LG.GetFormEntry, () => new PK3(),
                LearnSource3LG.Instance.GetLearnset, (r, pk, evo, t) => LearnSource3LG.Instance.GetAllMoves(r, pk, evo, t),
                (s, f) => LearnSource3LG.Instance.GetEggMoves(s, f).ToArray()),
            ["d"] = DiamondPearl(GameVersion.D),
            ["p"] = DiamondPearl(GameVersion.P),
            ["pt"] = Classic(GameVersion.Pt, EntityContext.Gen4, 493,
                PersonalTable.Pt.IsPresentInGame, PersonalTable.Pt.GetFormEntry, () => new PK4(),
                LearnSource4Pt.Instance.GetLearnset, (r, pk, evo, t) => LearnSource4Pt.Instance.GetAllMoves(r, pk, evo, t),
                (s, f) => LearnSource4Pt.Instance.GetEggMoves(s, f).ToArray()),
            ["hg"] = HeartGold(GameVersion.HG),
            ["ss"] = HeartGold(GameVersion.SS),
            ["b"] = BlackWhite(GameVersion.B),
            ["w"] = BlackWhite(GameVersion.W),
            ["b2"] = Black2White2(GameVersion.B2),
            ["w2"] = Black2White2(GameVersion.W2),
            ["x"] = XY(GameVersion.X),
            ["y"] = XY(GameVersion.Y),
            ["or"] = OmegaAlpha(GameVersion.OR),
            ["as"] = OmegaAlpha(GameVersion.AS),
            ["sn"] = SunMoon(GameVersion.SN),
            ["mn"] = SunMoon(GameVersion.MN),
            ["us"] = UltraSunMoon(GameVersion.US),
            ["um"] = UltraSunMoon(GameVersion.UM),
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
