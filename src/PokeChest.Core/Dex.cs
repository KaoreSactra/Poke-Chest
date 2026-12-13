using PKHeX.Core;

namespace PokeChest.Core;

/// <summary>Uma espécie (forma 0) ou uma de suas formas regionais ou mega.</summary>
/// <param name="Tag">Sufixo da forma, como "alola" ou "mega-x"; vazio na forma padrão.</param>
/// <param name="Kind">"base", "regional" ou "mega".</param>
public sealed record DexSpecies(int Number, int Form, string Name, string Tag, string Kind, IReadOnlyList<int> Types)
{
    /// <summary>Chave usada no progresso: "26" ou "26-1".</summary>
    public string Key => Form == 0 ? $"{Number}" : $"{Number}-{Form}";
}

public static class Dex
{
    private static readonly string[] Regions = ["Alola", "Galar", "Hisui", "Paldea"];
    private static readonly EntityContext[] Contexts =
        [EntityContext.Gen9a, EntityContext.Gen9, EntityContext.Gen8a, EntityContext.Gen8, EntityContext.Gen7];

    private static readonly Lazy<IReadOnlyList<DexSpecies>> Entries = new(Build);

    /// <summary>A Pokédex nacional, na ordem, com as formas logo depois da espécie.</summary>
    public static IReadOnlyList<DexSpecies> All() => Entries.Value;

    public static DexSpecies? Find(int number, int form) =>
        Entries.Value.FirstOrDefault(entry => entry.Number == number && entry.Form == form);

    private static List<DexSpecies> Build()
    {
        var list = new List<DexSpecies>();
        for (ushort species = 1; species < (ushort)Species.MAX_COUNT; species++)
        {
            var name = GameInfo.Strings.Species[species];
            list.Add(new(species, 0, name, "", "base", Types(species, 0)));

            foreach (var (form, formName) in Variants(species))
            {
                var kind = formName.Contains("Mega") ? "mega" : "regional";
                var tag = formName.ToLowerInvariant().Replace(' ', '-').Replace("normal-", "");
                list.Add(new(species, form, $"{name} ({formName})", tag, kind, Types(species, form)));
            }
        }

        return list;
    }

    private static IEnumerable<(byte Form, string Name)> Variants(ushort species)
    {
        // No Pikachu, "Alola" é um boné, não uma forma regional.
        var found = new SortedDictionary<byte, string>();
        foreach (var context in Contexts)
        {
            var names = FormConverter.GetFormList(
                species, GameInfo.Strings.Types, GameInfo.Strings.forms, GameInfo.GenderSymbolASCII, context);
            for (var form = 1; form < names.Length; form++)
            {
                var name = names[form];
                var mega = name.Contains("Mega");
                var regional = species != (ushort)Species.Pikachu
                    && Regions.Any(name.Contains) && !name.Contains("Zen");
                if (mega || regional) found.TryAdd((byte)form, name);
            }
        }

        return found.Select(pair => (pair.Key, pair.Value));
    }

    // Nenhum jogo tem todas as espécies e formas: vale o mais recente que tiver.
    private static List<int> Types(ushort species, byte form)
    {
        PersonalInfo info =
            PersonalTable.SV.IsPresentInGame(species, form) ? PersonalTable.SV.GetFormEntry(species, form)
            : PersonalTable.ZA.IsPresentInGame(species, form) ? PersonalTable.ZA.GetFormEntry(species, form)
            : PersonalTable.SWSH.IsPresentInGame(species, form) ? PersonalTable.SWSH.GetFormEntry(species, form)
            : PersonalTable.LA.IsPresentInGame(species, form) ? PersonalTable.LA.GetFormEntry(species, form)
            : PersonalTable.BDSP.IsPresentInGame(species, form) ? PersonalTable.BDSP.GetFormEntry(species, form)
            : PersonalTable.USUM.GetFormEntry(species, form);

        return info.Type1 == info.Type2 ? [info.Type1] : [info.Type1, info.Type2];
    }
}
