using PKHeX.Core;

namespace PokeChest.Core;

/// <summary>
/// Converte um Pokémon para o formato de outro jogo de Switch pelo caminho do HOME (PKH do PKHeX),
/// e ajusta os golpes ao que o jogo de destino aceita.
/// </summary>
internal static class Converter
{
    public static (PKM Result, IReadOnlyList<string> Warnings) Convert(PKM source, SaveFile target)
    {
        var strings = GameInfo.Strings;
        var name = strings.Species[source.Species];
        if (source.IsEgg)
            throw new MoveException("Ovos não podem ir para outro jogo.");
        if (!DexReader.Exists(target.Context, source.Species, source.Form))
            throw new MoveException($"{name} não existe nesse jogo.");

        var home = PKH.ConvertFromPKM(source);
        PKM? converted = target.PKMType.Name switch
        {
            nameof(PB7) => home.ConvertToPB7(),
            nameof(PK8) => home.ConvertToPK8(),
            nameof(PB8) => home.ConvertToPB8(),
            nameof(PA8) => home.ConvertToPA8(),
            nameof(PK9) => home.ConvertToPK9(),
            nameof(PA9) => home.ConvertToPA9(),
            _ => throw new MoveException("Conversão para esse jogo não é suportada."),
        };
        var result = converted ?? throw new MoveException($"{name} não pode ser levado para esse jogo.");

        var allowed = DexReader.Learnable(target.Context, result);
        ushort[] original = [source.Move1, source.Move2, source.Move3, source.Move4];
        var kept = original.Where(move => move != 0 && allowed.Contains(move)).Distinct().ToList();
        var lost = original.Where(move => move != 0 && !allowed.Contains(move)).Select(move => strings.Move[move]).ToList();
        // Sem nenhum golpe que sirva, usa os últimos aprendidos por nível.
        if (kept.Count == 0)
            kept = DexReader.LevelMoves(target.Context, result);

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
}
