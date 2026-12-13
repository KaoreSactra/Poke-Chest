using PKHeX.Core;

namespace PokeChest.Core;

/// <param name="Place">"vault" ou o id de um save registrado.</param>
public sealed record SlotRef(string Place, int Box, int Slot);

/// <summary>O movimento converte o Pokémon e precisa ser confirmado.</summary>
public sealed class ConversionException(IReadOnlyList<string> warnings) : Exception("Conversão não confirmada.")
{
    public IReadOnlyList<string> Warnings { get; } = warnings;
}

/// <summary>Erro esperado, com mensagem para o usuário.</summary>
public sealed class MoveException(string message) : Exception(message);

/// <summary>
/// Cofre e movimentação. O destino é sempre gravado antes de a origem ser apagada:
/// uma falha no meio pode deixar uma cópia a mais, nunca perder o Pokémon.
/// </summary>
public sealed class Storage(SaveLibrary library, string dataFolder)
{
    public const string VaultPlace = "vault";
    private const int BackupsKept = 50;

    private readonly Vault vault = new(Path.Combine(dataFolder, "vault.json"));
    private readonly Lock gate = new();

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
    /// <param name="convert">O usuário já confirmou a conversão entre jogos.</param>
    public void Move(SlotRef from, SlotRef to, string hash, bool convert)
    {
        lock (gate)
        {
            if (from == to) return;
            if (from.Place == to.Place)
            {
                if (from.Place == VaultPlace) MoveInVault(from, to, hash);
                else EditSave(from.Place, save => Swap(save, from, to, hash));
            }
            else if (from.Place == VaultPlace) Withdraw(from, to, hash, convert);
            else if (to.Place == VaultPlace) Deposit(from, to, hash);
            else Transfer(from, to, hash, convert);
        }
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
            $"{SaveReader.GameName(save.File)} · {save.File.OT}", DateTime.UtcNow);

        vault.Write([.. entries, stored]);
        try
        {
            Clear(save.File, from);
            Commit(save);
        }
        catch
        {
            vault.Write(entries);
            throw;
        }
    }

    private void Withdraw(SlotRef from, SlotRef to, string hash, bool convert)
    {
        var entries = vault.Read();
        var source = Find(entries, from, hash);
        var save = Open(to.Place);
        Put(save.File, to, source.ToPkm(), convert);
        Commit(save);

        entries.Remove(source);
        vault.Write(entries);
    }

    private void Transfer(SlotRef from, SlotRef to, string hash, bool convert)
    {
        var source = Open(from.Place);
        var target = Open(to.Place);
        Put(target.File, to, Take(source.File, from, hash), convert);
        Clear(source.File, from);
        Commit(target);
        Commit(source);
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

    private void Put(SaveFile save, SlotRef at, PKM pk, bool convert)
    {
        CheckSaveSlot(save, at);
        if (save.GetBoxSlotAtIndex(at.Box, at.Slot).Species != 0)
            throw new MoveException("O espaço de destino já está ocupado.");
        if (pk.GetType() != save.PKMType)
        {
            var (result, warnings) = Converter.Convert(pk, save);
            if (!convert) throw new ConversionException(warnings);
            KeepOriginal(pk);
            pk = result;
        }
        else if (!save.Personal.IsPresentInGame(pk.Species, pk.Form))
        {
            throw new MoveException("Este Pokémon não existe nesse jogo.");
        }

        save.SetBoxSlotAtIndex(pk, at.Box, at.Slot);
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

    private sealed record OpenSave(string Id, string Path, byte[] Original, DateTime Written, SaveFile File);

    private OpenSave Open(string id)
    {
        var path = library.PathOf(id) ?? throw new MoveException("Save não está na lista.");
        if (!File.Exists(path)) throw new MoveException("Arquivo do save não encontrado.");

        var written = File.GetLastWriteTimeUtc(path);
        var bytes = File.ReadAllBytes(path);
        // O PKHeX pode descriptografar sobre o próprio vetor: o original fica numa cópia.
        var save = SaveReader.Open(bytes.ToArray())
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
        var content = save.File.Write().ToArray();
        if (SaveReader.Open(content.ToArray()) is null)
            throw new MoveException("O save gerado não pôde ser relido; nada foi gravado nele.");
        if (File.GetLastWriteTimeUtc(save.Path) != save.Written)
            throw new MoveException("O save foi alterado por outro programa. Tente de novo.");

        Backup(save);
        Files.Replace(save.Path, content);
        library.Forget(save.Path);
    }

    private void Backup(OpenSave save)
    {
        var folder = Path.Combine(dataFolder, "backups", save.Id);
        Directory.CreateDirectory(folder);
        File.WriteAllBytes(
            Path.Combine(folder, $"{DateTime.Now:yyyyMMdd-HHmmss-fff}-{Path.GetFileName(save.Path)}"),
            save.Original);

        foreach (var old in Directory.GetFiles(folder).OrderDescending().Skip(BackupsKept))
            File.Delete(old);
    }
}
