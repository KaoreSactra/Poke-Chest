using PKHeX.Core;

namespace PokeChest.Core;

/// <summary>
/// Converte um Pokémon para o formato de outro jogo, só pelos caminhos oficiais (sempre para a frente):
/// entre jogos antigos pelas transferências do PKHeX (Pal Park, Poké Transfer, Poké Bank, Virtual Console;
/// Gen 1 e 2 trocam entre si como na Time Capsule) e entre jogos de Switch pelo HOME. Depois ajusta os
/// golpes ao que o jogo de destino aceita.
/// </summary>
internal static class Converter
{
    public static (PKM Result, IReadOnlyList<string> Warnings) Convert(PKM source, SaveFile target)
    {
        var strings = GameInfo.Strings;
        var name = strings.Species[source.Species];
        if (source.IsEgg)
            throw new MoveException("Ovos não podem ir para outro jogo.");
        if (!DexReader.Exists(target, source.Species, source.Form))
            throw new MoveException($"{name} não existe nesse jogo.");

        var result = IsSwitch(target.PKMType) ? ToSwitch(source, target, name) : ToClassic(source, target, name);

        var allowed = DexReader.Learnable(target, result);
        ushort[] original = [source.Move1, source.Move2, source.Move3, source.Move4];
        var kept = original.Where(move => move != 0 && allowed.Contains(move)).Distinct().ToList();
        var lost = original.Where(move => move != 0 && !allowed.Contains(move)).Select(move => strings.Move[move]).ToList();
        // Sem nenhum golpe que sirva, usa os últimos aprendidos por nível.
        if (kept.Count == 0)
            kept = DexReader.LevelMoves(target, result);

        var moves = new ushort[4];
        kept.Take(4).ToArray().CopyTo(moves, 0);
        result.SetMoves(moves);
        result.RefreshChecksum();

        var warnings = new List<string>();
        if (lost.Count > 0)
            warnings.Add($"Golpes que o jogo não aceita e serão trocados ou removidos: {string.Join(", ", lost)}.");
        if (source.HeldItem != 0 && result.HeldItem == 0)
            warnings.Add("O item segurado não vai junto.");
        return (result, warnings);
    }

    private static bool IsSwitch(Type type) =>
        type.Name is nameof(PB7) or nameof(PK8) or nameof(PB8) or nameof(PA8) or nameof(PK9) or nameof(PA9);

    /// <summary>Pelo HOME. Quem vem de um jogo antigo chega primeiro à 7ª geração, como pelo Poké Bank.</summary>
    private static PKM ToSwitch(PKM source, SaveFile target, string name)
    {
        var home = source;
        if (!IsSwitch(source.GetType()))
        {
            var bank = EntityConverter.ConvertToType(source, typeof(PK7), out var outcome);
            home = bank is not null && outcome == EntityConverterResult.Success
                ? bank
                : throw new MoveException($"{name} não tem caminho oficial desse jogo até o Switch.");
        }

        var converted = PKH.ConvertFromPKM(home);
        PKM? result = target.PKMType.Name switch
        {
            nameof(PB7) => converted.ConvertToPB7(),
            nameof(PK8) => converted.ConvertToPK8(),
            nameof(PB8) => converted.ConvertToPB8(),
            nameof(PA8) => converted.ConvertToPA8(),
            nameof(PK9) => converted.ConvertToPK9(),
            nameof(PA9) => converted.ConvertToPA9(),
            _ => null,
        };
        return result ?? throw new MoveException($"{name} não pode ser levado para esse jogo.");
    }

    /// <summary>Entre jogos de GB a 3DS. Voltar no tempo (ex.: da Gen 7 para a 3) não tem caminho oficial.</summary>
    private static PKM ToClassic(PKM source, SaveFile target, string name)
    {
        if (IsSwitch(source.GetType()))
            throw new MoveException($"{name} veio de um jogo de Switch e não volta para jogos antigos.");

        var result = EntityConverter.ConvertToType(source, target.PKMType, out var outcome);
        return result is not null && outcome == EntityConverterResult.Success
            ? result
            : throw new MoveException(
                $"{name} não pode ir para esse jogo: as transferências oficiais só levam para jogos mais novos.");
    }
}
