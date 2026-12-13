using System.Security.Cryptography;
using PKHeX.Core;

namespace PokeChest.Core;

/// <param name="Tag">Sufixo da forma (ver <see cref="DexSpecies"/>).</param>
/// <param name="Hash">Identifica o conteúdo do espaço, para não mover outro Pokémon por engano.</param>
public sealed record PokemonInfo(
    int Species, int Form, string Tag, string Name, string Nickname, int Level, bool Shiny, bool Egg, string Hash,
    string? Item, bool Gigantamax, bool Alpha)
{
    internal static PokemonInfo? From(PKM pk) => pk.Species == 0
        ? null
        : new PokemonInfo(
            pk.Species,
            pk.Form,
            Dex.Find(pk.Species, pk.Form)?.Tag ?? "",
            GameInfo.Strings.Species[pk.Species],
            pk.Nickname,
            pk.CurrentLevel,
            pk.IsShiny,
            pk.IsEgg,
            HashOf(pk),
            pk.HeldItem > 0 && pk.HeldItem < GameInfo.Strings.Item.Count ? GameInfo.Strings.Item[pk.HeldItem] : null,
            pk is IGigantamax { CanGigantamax: true },
            pk is IAlpha { IsAlpha: true });

    internal static string HashOf(PKM pk) => Convert.ToHexString(SHA256.HashData(StoredBytes(pk)))[..16];

    /// <summary>Os bytes de box (descriptografados), no formato do jogo.</summary>
    internal static byte[] StoredBytes(PKM pk) => pk.Data[..pk.SIZE_STORED].ToArray();
}
