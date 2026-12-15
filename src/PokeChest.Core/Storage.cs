using PKHeX.Core;
using PokeChest.Core.Switch;

namespace PokeChest.Core;

/// <param name="Place">"vault", o id de um save registrado ou de um lugar do Switch conectado.</param>
public sealed record SlotRef(string Place, int Box, int Slot);

/// <param name="Hash">O que a interface viu neste espaço.</param>
public sealed record Source(SlotRef From, string Hash);

public sealed record Moved(SlotRef From, SlotRef To);

public sealed record BatchResult(IReadOnlyList<Moved> Moved, IReadOnlyList<string> Warnings);

/// <summary>Erro esperado, com mensagem para o usuário.</summary>
public sealed class MoveException(string message) : Exception(message);

/// <summary>
/// Cofre e movimentação. O destino é sempre gravado antes de a origem ser apagada:
/// uma falha no meio pode deixar uma cópia a mais, nunca perder o Pokémon.
/// </summary>
public sealed class Storage(SaveLibrary library, string dataFolder, SwitchLink? link = null)
{
    public const string VaultPlace = "vault";
    private const int BackupsKept = 50;

    private readonly Vault vault = new(Path.Combine(dataFolder, "vault.json"));
    private readonly Lock gate = new();

    /// <summary>Avisa que o app gravou num save (para o envio ao console).</summary>
    public event Action<string>? SaveWritten;

    /// <summary>Mexer num arquivo de save sem que um movimento esteja acontecendo junto.</summary>
    public T Exclusive<T>(Func<T> action)
    {
        lock (gate) return action();
    }

    public IReadOnlyList<BoxInfo> VaultBoxes()
    {
        lock (gate)
        {
            var entries = vault.Read();
            var bySlot = entries.ToDictionary(entry => (entry.Box, entry.Slot));
            return Enumerable.Range(0, Vault.BoxCount(entries))
                .Select(box => new BoxInfo(
                    $"Cofre {box + 1}",
                    Enumerable.Range(0, Vault.SlotsPerBox)
                        .Select(slot => bySlot.TryGetValue((box, slot), out var entry)
                            ? PokemonInfo.From(entry.ToPkm())
                            : null)
                        .ToList()))
                .ToList();
        }
    }

    /// <summary>Os dados de um exemplar. Box -1 é o time do save.</summary>
    public PokemonDetails? Inspect(SlotRef at)
    {
        lock (gate)
        {
            if (at.Place == VaultPlace)
            {
                var entry = vault.Read().FirstOrDefault(item => item.Box == at.Box && item.Slot == at.Slot);
                return entry is null ? null : PokemonDetails.From(entry.ToPkm());
            }

            var save = Open(at.Place).File;
            if (at.Box == -1)
            {
                var party = save.HasParty ? save.PartyData.Where(pk => pk.Species != 0).ToList() : [];
                return at.Slot >= 0 && at.Slot < party.Count ? PokemonDetails.From(party[at.Slot]) : null;
            }

            var inside = at.Box >= 0 && at.Box < save.BoxCount && at.Slot >= 0 && at.Slot < save.BoxSlotCount;
            return inside ? PokemonDetails.From(save.GetBoxSlotAtIndex(at.Box, at.Slot)) : null;
        }
    }

    /// <summary>
    /// O que você tem agora, nos saves e no cofre: um de cada espécie e forma, o shiny à parte.
    /// </summary>
    public IReadOnlyList<PokemonInfo> Owned()
    {
        lock (gate)
        {
            return vault.Read()
                .Select(entry => PokemonInfo.From(entry.ToPkm()))
                .OfType<PokemonInfo>()
                .Concat(library.Pokemon())
                .Where(pokemon => !pokemon.Egg)
                .DistinctBy(pokemon => (pokemon.Species, pokemon.Form, pokemon.Shiny))
                .OrderBy(pokemon => pokemon.Species)
                .ThenBy(pokemon => pokemon.Form)
                .ThenBy(pokemon => pokemon.Shiny)
                .ToList();
        }
    }

    /// <summary>Progresso de todos os saves, contando o que está no cofre como em posse.</summary>
    public Progress Progress()
    {
        lock (gate)
        {
            var stored = vault.Read()
                .Select(entry => entry.ToPkm())
                .Where(pk => !pk.IsEgg)
                .SelectMany(pk => pk.Form == 0 ? [$"{pk.Species}"] : new[] { $"{pk.Species}", $"{pk.Species}-{pk.Form}" })
                .ToList();
            var saves = library.Progress();
            return new Progress(
                saves.Seen.Union(stored).ToList(),
                saves.Caught.Union(stored).ToList(),
                saves.Owned.Union(stored).ToList());
        }
    }

    /// <param name="hash">O que a interface viu na origem.</param>
    /// <returns>O que se perdeu, quando o movimento converte entre jogos.</returns>
    public IReadOnlyList<string> Move(SlotRef from, SlotRef to, string hash)
    {
        lock (gate)
        {
            if (from == to) return [];
            if (from.Place == to.Place)
            {
                if (from.Place == VaultPlace) MoveInVault(from, to, hash);
                else EditSave(from.Place, save => Swap(save, from, to, hash));
            }
            else if (from.Place == VaultPlace) return Withdraw(from, to, hash);
            else if (to.Place == VaultPlace) Deposit(from, to, hash);
            else return Transfer(from, to, hash);

            return [];
        }
    }

    /// <summary>
    /// Move vários de um mesmo lugar para os espaços livres do destino, a partir de <paramref name="start"/>.
    /// Cada arquivo é gravado uma vez só. O que não puder ir fica na origem e vira aviso.
    /// </summary>
    public BatchResult MoveMany(IReadOnlyList<Source> sources, SlotRef start)
    {
        lock (gate)
        {
            if (sources.Count == 0) return new BatchResult([], []);
            var place = sources[0].From.Place;
            if (sources.Any(item => item.From.Place != place) || sources.Select(item => item.From).Distinct().Count() != sources.Count)
                throw new MoveException("Seleção inválida.");

            var entries = vault.Read();
            var original = entries.ToList();
            var source = place == VaultPlace ? null : Open(place);
            var target = start.Place == VaultPlace ? null : start.Place == place ? source : Open(start.Place);

            // Confere todos antes de mudar qualquer coisa.
            var picked = sources.Select(item =>
            {
                if (source is not null)
                    return (item.From, Pokemon: Take(source.File, item.From, item.Hash), Entry: (Stored?)null);
                var entry = Find(entries, item.From, item.Hash);
                return (item.From, Pokemon: entry.ToPkm(), Entry: (Stored?)entry);
            }).ToList();

            var free = new Queue<SlotRef>(FreeSlots(start, entries, target?.File, picked.Count));
            var moved = new List<Moved>();
            var warnings = new List<string>();

            foreach (var (from, pk, entry) in picked)
            {
                var name = GameInfo.Strings.Species[pk.Species];
                if (!free.TryPeek(out var to))
                {
                    warnings.Add("Acabaram os espaços livres no destino.");
                    break;
                }

                try
                {
                    if (target is not null)
                        warnings.AddRange(Put(target, to, pk).Select(warning => $"{name}: {warning}"));
                    else
                        entries.Add(entry is null
                            ? new Stored(to.Box, to.Slot, pk.GetType().Name, PokemonInfo.StoredBytes(pk),
                                OriginOf(source!), DateTime.UtcNow)
                            : entry with { Box = to.Box, Slot = to.Slot });
                    free.Dequeue();
                    moved.Add(new Moved(from, to));
                }
                catch (MoveException error)
                {
                    warnings.Add(error.Message);
                    continue;
                }
            }

            if (moved.Count == 0) return new BatchResult(moved, warnings);

            foreach (var item in picked.Where(item => moved.Any(done => done.From == item.From)))
            {
                if (source is not null) Clear(source.File, item.From);
                else entries.Remove(item.Entry!);
            }

            // O destino é gravado antes da origem.
            if (target is null)
            {
                vault.Write(entries);
                try
                {
                    if (source is not null) Commit(source);
                }
                catch (Exception error) when (error is not SwitchLostException)
                {
                    // Resposta duvidosa do Switch não desfaz: melhor uma cópia a mais que perder.
                    vault.Write(original);
                    throw;
                }
            }
            else
            {
                Commit(target);
                if (source is null) vault.Write(entries);
                else if (source != target) Commit(source);
            }

            return new BatchResult(moved, warnings);
        }
    }

    /// <summary>Espaços vazios do destino, começando no indicado e dando a volta.</summary>
    private static List<SlotRef> FreeSlots(SlotRef start, List<Stored> entries, SaveFile? save, int needed)
    {
        var perBox = save?.BoxSlotCount ?? Vault.SlotsPerBox;
        var boxes = save?.BoxCount ?? Math.Max(Vault.BoxCount(entries), start.Box + 1) + needed / Vault.SlotsPerBox + 1;
        if (start.Box < 0 || start.Box >= Math.Min(boxes, 1000) || start.Slot < 0 || start.Slot >= perBox)
            throw new MoveException("Espaço inválido no destino.");

        var first = start.Box * perBox + start.Slot;
        return Enumerable.Range(0, boxes * perBox)
            .Select(offset => (first + offset) % (boxes * perBox))
            .Select(index => new SlotRef(start.Place, index / perBox, index % perBox))
            .Where(at => save is null
                ? !entries.Any(entry => entry.Box == at.Box && entry.Slot == at.Slot)
                : !save.IsBoxSlotOverwriteProtected(at.Box, at.Slot) && save.GetBoxSlotAtIndex(at.Box, at.Slot).Species == 0)
            .Take(needed)
            .ToList();
    }

    private void MoveInVault(SlotRef from, SlotRef to, string hash)
    {
        CheckVaultSlot(to);
        var entries = vault.Read();
        var source = Find(entries, from, hash);
        var target = entries.FirstOrDefault(entry => entry.Box == to.Box && entry.Slot == to.Slot);

        entries.Remove(source);
        if (target is not null)
        {
            entries.Remove(target);
            entries.Add(target with { Box = from.Box, Slot = from.Slot });
        }
        entries.Add(source with { Box = to.Box, Slot = to.Slot });
        vault.Write(entries);
    }

    private void Deposit(SlotRef from, SlotRef to, string hash)
    {
        CheckVaultSlot(to);
        var entries = vault.Read();
        if (entries.Any(entry => entry.Box == to.Box && entry.Slot == to.Slot))
            throw new MoveException("O espaço do cofre já está ocupado.");

        var save = Open(from.Place);
        var pk = Take(save.File, from, hash);
        var stored = new Stored(to.Box, to.Slot, pk.GetType().Name, PokemonInfo.StoredBytes(pk),
            OriginOf(save), DateTime.UtcNow);

        vault.Write([.. entries, stored]);
        try
        {
            Clear(save.File, from);
            Commit(save);
        }
        catch (Exception error) when (error is not SwitchLostException)
        {
            vault.Write(entries);
            throw;
        }
    }

    private IReadOnlyList<string> Withdraw(SlotRef from, SlotRef to, string hash)
    {
        var entries = vault.Read();
        var source = Find(entries, from, hash);
        var save = Open(to.Place);
        var warnings = Put(save, to, source.ToPkm());
        Commit(save);

        entries.Remove(source);
        vault.Write(entries);
        return warnings;
    }

    private IReadOnlyList<string> Transfer(SlotRef from, SlotRef to, string hash)
    {
        var source = Open(from.Place);
        var target = Open(to.Place);
        var warnings = Put(target, to, Take(source.File, from, hash));
        Clear(source.File, from);
        Commit(target);
        Commit(source);
        return warnings;
    }

    private static void Swap(SaveFile save, SlotRef from, SlotRef to, string hash)
    {
        var moving = Take(save, from, hash);
        CheckSaveSlot(save, to);
        var displaced = save.GetBoxSlotAtIndex(to.Box, to.Slot);
        save.SetBoxSlotAtIndex(moving, to.Box, to.Slot, EntityImportSettings.None);
        save.SetBoxSlotAtIndex(displaced.Species == 0 ? save.BlankPKM : displaced, from.Box, from.Slot,
            EntityImportSettings.None);
    }

    private static Stored Find(List<Stored> entries, SlotRef at, string hash)
    {
        var found = entries.FirstOrDefault(entry => entry.Box == at.Box && entry.Slot == at.Slot);
        return found is not null && PokemonInfo.HashOf(found.ToPkm()) == hash
            ? found
            : throw new MoveException("O cofre mudou. Tente de novo.");
    }

    private static void CheckVaultSlot(SlotRef at)
    {
        if (at.Box is < 0 or > 999 || at.Slot is < 0 or >= Vault.SlotsPerBox)
            throw new MoveException("Espaço inválido no cofre.");
    }

    private static void CheckSaveSlot(SaveFile save, SlotRef at)
    {
        if (at.Box < 0 || at.Box >= save.BoxCount || at.Slot < 0 || at.Slot >= save.BoxSlotCount)
            throw new MoveException("Espaço inválido no save.");
        if (save.IsBoxSlotOverwriteProtected(at.Box, at.Slot))
            throw new MoveException("Este espaço está travado pelo jogo (time ou equipe de batalha).");
    }

    private static PKM Take(SaveFile save, SlotRef at, string hash)
    {
        CheckSaveSlot(save, at);
        var pk = save.GetBoxSlotAtIndex(at.Box, at.Slot);
        return pk.Species != 0 && PokemonInfo.HashOf(pk) == hash
            ? pk
            : throw new MoveException("O save mudou desde que foi lido. Tente de novo.");
    }

    private IReadOnlyList<string> Put(OpenSave open, SlotRef at, PKM pk)
    {
        var save = open.File;
        CheckSaveSlot(save, at);
        if (save.GetBoxSlotAtIndex(at.Box, at.Slot).Species != 0)
            throw new MoveException("O espaço de destino já está ocupado.");
        IReadOnlyList<string> warnings = [];
        if (pk.GetType() != save.PKMType)
        {
            (var result, warnings) = Converter.Convert(pk, save);
            KeepOriginal(pk);
            pk = result;
        }
        else if (!save.Personal.IsPresentInGame(pk.Species, pk.Form))
        {
            throw new MoveException("Este Pokémon não existe nesse jogo.");
        }

        // Num lugar do Switch o save do PC é só um molde: dono e Pokédex quem ajusta é o Switch, ao gravar.
        if (open.Remote is null) save.SetBoxSlotAtIndex(pk, at.Box, at.Slot);
        else save.SetBoxSlotAtIndex(pk, at.Box, at.Slot, EntityImportSettings.None);
        return warnings;
    }

    /// <summary>A conversão perde dados: o original fica guardado num arquivo que o PKHeX abre.</summary>
    private void KeepOriginal(PKM pk)
    {
        var folder = Path.Combine(dataFolder, "originals");
        Directory.CreateDirectory(folder);
        File.WriteAllBytes(
            Path.Combine(folder, $"{DateTime.Now:yyyyMMdd-HHmmss-fff}-{pk.Species:0000}.{pk.Extension}"),
            PokemonInfo.StoredBytes(pk));
    }

    private static void Clear(SaveFile save, SlotRef at) =>
        save.SetBoxSlotAtIndex(save.BlankPKM, at.Box, at.Slot, EntityImportSettings.None);

    /// <param name="Remote">O que o Switch mandou, quando o lugar é dele; nulo num arquivo do PC.</param>
    private sealed record OpenSave(
        string Id, string Path, byte[] Original, DateTime Written, SaveFile File, SwitchLink.Snapshot? Remote = null);

    private static string OriginOf(OpenSave save) => save.Remote is { } remote
        ? $"Switch · {remote.Place.Name}"
        : $"{SaveReader.GameName(save.File)} · {save.File.OT}";

    private OpenSave Open(string id)
    {
        if (link is not null && SwitchLink.IsPlace(id))
        {
            var (file, snapshot) = link.Open(id);
            return new OpenSave(id, "", [], default, file, snapshot);
        }

        var path = library.PathOf(id) ?? throw new MoveException("Save não está na lista.");
        if (!File.Exists(path)) throw new MoveException("Arquivo do save não encontrado.");

        var written = File.GetLastWriteTimeUtc(path);
        var bytes = File.ReadAllBytes(path);
        // O PKHeX pode descriptografar sobre o próprio vetor: ele recebe uma cópia.
        var content = SaveContainer.Extract(path, bytes);
        var save = (content is null ? null : SaveReader.Open(content))
            ?? throw new MoveException("O arquivo não é mais um save reconhecido.");
        return new OpenSave(id, path, bytes, written, save);
    }

    private void EditSave(string id, Action<SaveFile> edit)
    {
        var save = Open(id);
        edit(save.File);
        Commit(save);
    }

    private void Commit(OpenSave save)
    {
        if (save.Remote is { } remote)
        {
            // Como era antes, guardado aqui no PC; o Switch não faz backup dos bancos.
            Backup(save.Id, "switch.json", System.Text.Encoding.UTF8.GetBytes(remote.Json));
            link!.Commit(remote, save.File);
            return;
        }

        var content = save.File.Write().ToArray();
        if (SaveReader.Open(content.ToArray()) is null)
            throw new MoveException("O save gerado não pôde ser relido; nada foi gravado nele.");
        if (File.GetLastWriteTimeUtc(save.Path) != save.Written)
            throw new MoveException("O save foi alterado por outro programa. Tente de novo.");

        Backup(save.Id, save.Path, save.Original);
        Files.Replace(save.Path, SaveContainer.Pack(save.Path, save.Original, content));
        library.Forget(save.Path);
        SaveWritten?.Invoke(save.Path);
    }

    /// <summary>Guarda uma cópia de um arquivo de save antes de substituí-lo.</summary>
    internal void Backup(string id, string path, byte[] content)
    {
        var folder = Path.Combine(dataFolder, "backups", id);
        Directory.CreateDirectory(folder);
        File.WriteAllBytes(
            Path.Combine(folder, $"{DateTime.Now:yyyyMMdd-HHmmss-fff}-{Path.GetFileName(path)}"),
            content);

        foreach (var old in Directory.GetFiles(folder).OrderDescending().Skip(BackupsKept))
            File.Delete(old);
    }
}
