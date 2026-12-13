using PKHeX.Core;

namespace PokeChest.Core;

/// <summary>
/// Espécies ("26") e formas ("26-1") vistas, capturadas e em posse.
/// Posse conta como captura, e captura como vista.
/// </summary>
public sealed record Progress(IReadOnlyCollection<string> Seen, IReadOnlyCollection<string> Caught, IReadOnlyCollection<string> Owned);

internal static class SavePokedex
{
    public static Progress Read(SaveFile save)
    {
        var owned = save.BoxData
            .Concat(save.HasParty ? save.PartyData : [])
            .Where(pk => pk.Species != 0 && !pk.IsEgg)
            .SelectMany(pk => pk.Form == 0 ? [$"{pk.Species}"] : new[] { $"{pk.Species}", $"{pk.Species}-{pk.Form}" })
            .ToHashSet();
        var caught = new HashSet<string>(owned);
        var seen = new HashSet<string>(owned);

        foreach (var entry in Dex.All())
        {
            var species = (ushort)entry.Number;
            if (species > save.MaxSpeciesID || !save.Personal.IsSpeciesInGame(species)) continue;
            var (isSeen, isCaught) = entry.Form == 0
                ? Entry(save, species)
                : FormEntry(save, species, (byte)entry.Form);
            if (isCaught) caught.Add(entry.Key);
            if (isSeen || isCaught) seen.Add(entry.Key);
        }

        seen.UnionWith(caught);
        return new Progress(seen, caught, owned);
    }

    // Só o que o jogo registra por forma; onde não registra, a forma conta apenas quando está em posse.
    private static (bool Seen, bool Caught) FormEntry(SaveFile save, ushort species, byte form)
    {
        if (!save.Personal.IsPresentInGame(species, form)) return (false, false);

        switch (save)
        {
            case SAV8SWSH galar:
                var zukan = galar.Blocks.Zukan;
                return (Enumerable.Range(0, 4).Any(region => zukan.GetSeenRegion(species, form, region)), false);

            case SAV8LA hisui:
                var dex = hisui.Blocks.PokedexSave;
                return (dex.GetPokeSeenInWildFlags(species, form) != 0,
                    dex.GetPokeCaughtInWildFlags(species, form) != 0 || dex.GetPokeObtainFlags(species, form) != 0);

            case SAV9SV paldea when paldea.SaveRevision == 0:
                return (paldea.Zukan.DexPaldea.Get(species).GetIsFormSeen(form), false);

            case SAV9SV expanded:
                var blue = expanded.Zukan.DexKitakami.Get(species);
                return (blue.GetSeenForm(form), blue.GetObtainedForm(form));

            case SAV9ZA lumiose:
                var record = lumiose.Zukan.GetEntry(species);
                return (record.GetIsFormSeen(form), record.GetIsFormCaught(form));

            default:
                return (false, false);
        }
    }

    private static (bool Seen, bool Caught) Entry(SaveFile save, ushort species)
    {
        var forms = Enumerable.Range(0, Math.Max((int)save.Personal[species].FormCount, 1)).Select(f => (byte)f);

        switch (save)
        {
            case SAV7b letsGo:
                return (Enumerable.Range(0, 4).Any(region => letsGo.Zukan.GetSeen(species, region)),
                    letsGo.GetCaught(species));

            case SAV8SWSH galar:
                var zukan = galar.Blocks.Zukan;
                return (forms.Any(form => Enumerable.Range(0, 4).Any(region => zukan.GetSeenRegion(species, form, region))),
                    zukan.GetCaught(species));

            case SAV8BS sinnoh:
                var state = sinnoh.Zukan.GetState(species);
                return (state >= ZukanState8b.Seen, state == ZukanState8b.Caught);

            case SAV8LA hisui:
                var dex = hisui.Blocks.PokedexSave;
                return (forms.Any(form => dex.GetPokeSeenInWildFlags(species, form) != 0),
                    forms.Any(form => dex.GetPokeCaughtInWildFlags(species, form) != 0
                        || dex.GetPokeObtainFlags(species, form) != 0));

            case SAV9SV paldea when paldea.SaveRevision == 0:
                var entry = paldea.Zukan.DexPaldea.Get(species);
                var found = false;
                foreach (var form in forms)
                    found |= entry.GetIsFormSeen(form);
                return (found, paldea.GetCaught(species));

            case SAV9SV expanded:
                var blue = expanded.Zukan.DexKitakami.Get(species);
                var (blueSeen, blueCaught) = (false, false);
                foreach (var form in forms)
                {
                    blueSeen |= blue.GetSeenForm(form);
                    blueCaught |= blue.GetObtainedForm(form);
                }
                return (blueSeen, blueCaught);

            case SAV9ZA lumiose:
                var record = lumiose.Zukan.GetEntry(species);
                var (zaSeen, zaCaught) = (false, false);
                foreach (var form in forms)
                {
                    zaSeen |= record.GetIsFormSeen(form);
                    zaCaught |= record.GetIsFormCaught(form);
                }
                return (zaSeen, zaCaught);

            default:
                return (save.GetSeen(species), save.GetCaught(species));
        }
    }
}
