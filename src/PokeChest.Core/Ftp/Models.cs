namespace PokeChest.Core.Ftp;

/// <param name="IntervalMinutes">0: só ao abrir o app e quando pedido.</param>
public sealed record ConsoleInfo(
    string Id, string Name, string Host, int Port, string User, string Password, int IntervalMinutes);

/// <summary>Um jogo de um console: a pasta remota acompanhada.</summary>
/// <param name="SendBack">Enviar ao console depois que o app gravar no save.</param>
public sealed record ConsoleLink(string Id, string ConsoleId, string Folder, bool SendBack);

/// <summary>O que foi visto na última sincronização que deu certo.</summary>
/// <param name="RemoteName">Arquivo remoto que o local representa.</param>
/// <param name="LocalHash">Conteúdo local naquele momento: diferente disso, há mudança não enviada.</param>
public sealed record LinkState(string RemoteName, DateTime? RemoteDate, string LocalFile, string LocalHash);

public sealed record RemoteEntry(string Name, bool Folder);

/// <param name="Kind">"ok", "trabalhando", "pendente", "conflito" ou "erro".</param>
public sealed record LinkStatus(string Id, string Kind, string Message, DateTime At);

public sealed class SyncData
{
    public List<ConsoleInfo> Consoles { get; set; } = [];
    public List<ConsoleLink> Links { get; set; } = [];
    public Dictionary<string, LinkState> States { get; set; } = [];
}
