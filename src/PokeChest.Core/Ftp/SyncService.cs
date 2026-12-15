using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text.Json;
using System.Threading.Channels;

namespace PokeChest.Core.Ftp;

/// <summary>
/// Sincroniza os saves dos consoles em segundo plano. Um trabalho por vez: o servidor FTP do console
/// aceita uma única conexão.
/// Regra de segurança: se o console e o app mudaram o mesmo save, nada é sobrescrito sem o usuário escolher.
/// </summary>
public sealed class SyncService : IDisposable
{
    private enum Keep { Automatic, Console, App }

    public const string DefaultUploadName = "PokeChest - {data}_{hora}.zip";

    private readonly string dataFolder;
    private readonly string file;
    private readonly SaveLibrary library;
    private readonly Storage storage;
    private readonly Lock gate = new();
    private readonly SemaphoreSlim connection = new(1, 1);
    private readonly Channel<(string Link, Keep Keep)> queue = Channel.CreateUnbounded<(string, Keep)>();
    private readonly Dictionary<string, LinkStatus> status = [];
    private readonly Dictionary<string, DateTime> lastRun = [];
    private readonly CancellationTokenSource stop = new();
    private int revision;

    public SyncService(string dataFolder, SaveLibrary library, Storage storage)
    {
        this.dataFolder = dataFolder;
        this.library = library;
        this.storage = storage;
        file = Path.Combine(dataFolder, "consoles.json");
        storage.SaveWritten += OnSaveWritten;
    }

    /// <summary>Muda quando um save local é trocado por um do console.</summary>
    public int Revision => revision;

    public void Start()
    {
        foreach (var link in Read().Links) Request(link.Id);
        _ = Task.Run(Work);
        _ = Task.Run(Schedule);
    }

    public void Dispose()
    {
        stop.Cancel();
        storage.SaveWritten -= OnSaveWritten;
    }

    // ---------- configuração ----------

    public SyncData Read()
    {
        lock (gate)
        {
            return File.Exists(file)
                ? JsonSerializer.Deserialize<SyncData>(File.ReadAllBytes(file)) ?? new SyncData()
                : new SyncData();
        }
    }

    private void Change(Action<SyncData> change)
    {
        lock (gate)
        {
            var data = Read();
            change(data);
            Files.Replace(file, JsonSerializer.SerializeToUtf8Bytes(data));
        }
    }

    public IReadOnlyList<LinkStatus> Status()
    {
        lock (status) return status.Values.ToList();
    }

    /// <summary>Senha em branco mantém a que já estava.</summary>
    public void SaveConsole(ConsoleInfo console)
    {
        if (string.IsNullOrWhiteSpace(console.Host)) throw new MoveException("Informe o endereço do console.");
        Change(data =>
        {
            var previous = data.Consoles.FirstOrDefault(item => item.Id == console.Id);
            var saved = console with
            {
                Id = previous?.Id ?? Guid.NewGuid().ToString("N")[..12],
                Name = string.IsNullOrWhiteSpace(console.Name) ? console.Host.Trim() : console.Name.Trim(),
                Host = console.Host.Trim(),
                Password = string.IsNullOrEmpty(console.Password) ? previous?.Password ?? "" : console.Password,
                IntervalMinutes = Math.Clamp(console.IntervalMinutes, 0, 1440),
            };
            data.Consoles.RemoveAll(item => item.Id == saved.Id);
            data.Consoles.Add(saved);
        });
    }

    public void RemoveConsole(string id)
    {
        foreach (var link in Read().Links.Where(link => link.ConsoleId == id)) RemoveLink(link.Id);
        Change(data => data.Consoles.RemoveAll(item => item.Id == id));
    }

    public void AddLink(string consoleId, string folder, bool sendBack, string pattern, string uploadName)
    {
        var path = "/" + folder.Replace('\\', '/').Trim('/');
        var link = Checked(new ConsoleLink(Guid.NewGuid().ToString("N")[..12], consoleId, path, sendBack, pattern, uploadName));
        Change(data =>
        {
            if (data.Consoles.All(item => item.Id != consoleId)) throw new MoveException("Console não encontrado.");
            if (data.Links.Any(item => item.ConsoleId == consoleId && item.Folder == path && item.Pattern == link.Pattern))
                throw new MoveException("Essa pasta já está sendo acompanhada com esse filtro.");
            data.Links.Add(link);
        });
        Request(link.Id);
    }

    public void UpdateLink(string id, bool sendBack, string pattern, string uploadName)
    {
        Change(data =>
        {
            var index = data.Links.FindIndex(link => link.Id == id);
            if (index < 0) throw new MoveException("Vínculo não encontrado.");
            data.Links[index] = Checked(data.Links[index] with { SendBack = sendBack, Pattern = pattern, UploadName = uploadName });
        });
        Request(id);
    }

    private static ConsoleLink Checked(ConsoleLink link)
    {
        var name = link.UploadName.Trim();
        if (name.Any(char.IsControl) || name.IndexOfAny(['/', '\\']) >= 0)
            throw new MoveException("O nome de envio não pode ter barras.");
        var checkedLink = link with { Pattern = link.Pattern.Trim(), UploadName = name };
        _ = Matcher(checkedLink.Pattern);
        return checkedLink;
    }

    private static Func<string, bool> Matcher(string pattern)
    {
        if (pattern.Length == 0)
            // Os mesmos nomes da busca em pasta: JKSV/Checkpoint e saves de emulador (.sav do GBA etc.).
            // O tamanho é conferido ao baixar, quando o PKHeX abre o arquivo.
            return name => SaveContainer.IsCandidate(name, 0);
        try
        {
            var regex = FtpClient.PatternToRegex(pattern);
            return name => regex.IsMatch(name);
        }
        catch (ArgumentException)
        {
            throw new MoveException("Filtro inválido: confira a expressão regular.");
        }
    }

    /// <summary>Para de acompanhar. O arquivo baixado fica no disco, só sai da lista de saves.</summary>
    public void RemoveLink(string id)
    {
        Change(data =>
        {
            if (data.States.Remove(id, out var state)) library.RemovePath(state.LocalFile);
            data.Links.RemoveAll(link => link.Id == id);
        });
        lock (status) status.Remove(id);
        Interlocked.Increment(ref revision);
    }

    // ---------- pedidos ----------

    public void Request(string linkId) => queue.Writer.TryWrite((linkId, Keep.Automatic));

    /// <summary>Resolve um conflito. keepConsole: vale o do console; senão, o do app.</summary>
    public void Resolve(string linkId, bool keepConsole) =>
        queue.Writer.TryWrite((linkId, keepConsole ? Keep.Console : Keep.App));

    public Task<IReadOnlyList<RemoteEntry>> Browse(string consoleId, string folder) =>
        Ask<IReadOnlyList<RemoteEntry>>(consoleId, folder, async client => await client.ListEntries(folder));

    /// <summary>Os arquivos que o filtro aceita, do mais novo ao mais antigo: o primeiro é o que será baixado.</summary>
    public Task<IReadOnlyList<RemoteFile>> Preview(string consoleId, string folder, string pattern)
    {
        var matches = Matcher(pattern.Trim());
        return Ask<IReadOnlyList<RemoteFile>>(consoleId, folder, async client => await Matching(client, folder, matches));
    }

    /// <summary>Uma consulta pedida pela tela, na vez dela na única conexão.</summary>
    private async Task<T> Ask<T>(string consoleId, string folder, Func<FtpClient, Task<T>> query)
    {
        var console = Read().Consoles.FirstOrDefault(item => item.Id == consoleId)
            ?? throw new MoveException("Console não encontrado.");
        if (folder.Any(char.IsControl)) throw new MoveException("Pasta inválida.");

        if (!await connection.WaitAsync(TimeSpan.FromSeconds(30), stop.Token))
            throw new MoveException("O console está ocupado sincronizando. Tente de novo.");
        try
        {
            await using var client = await FtpClient.Connect(console);
            return await query(client);
        }
        catch (Exception error) when (IsNetwork(error))
        {
            throw new MoveException(error.Message);
        }
        finally
        {
            connection.Release();
        }
    }

    private void OnSaveWritten(string path)
    {
        var data = Read();
        foreach (var link in data.Links.Where(link => data.States.TryGetValue(link.Id, out var state) && state.LocalFile == path))
        {
            if (link.SendBack) Request(link.Id);
            else Report(link.Id, "pendente", "Alterado no app; ainda não enviado ao console.");
        }
    }

    private async Task Schedule()
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(20));
        try
        {
            while (await timer.WaitForNextTickAsync(stop.Token))
            {
                var data = Read();
                foreach (var link in data.Links)
                {
                    var minutes = data.Consoles.FirstOrDefault(item => item.Id == link.ConsoleId)?.IntervalMinutes ?? 0;
                    lock (status)
                    {
                        if (minutes == 0 || DateTime.Now - lastRun.GetValueOrDefault(link.Id) < TimeSpan.FromMinutes(minutes)) continue;
                        lastRun[link.Id] = DateTime.Now;
                    }

                    Request(link.Id);
                }
            }
        }
        catch (OperationCanceledException)
        {
        }
    }

    private async Task Work()
    {
        try
        {
            await foreach (var (id, keep) in queue.Reader.ReadAllAsync(stop.Token))
            {
                await connection.WaitAsync(stop.Token);
                try
                {
                    await Sync(id, keep);
                }
                catch (Exception error) when (IsNetwork(error) || error is MoveException or UnauthorizedAccessException)
                {
                    Report(id, "erro", error.Message);
                }
                catch (Exception error) when (error is not OperationCanceledException)
                {
                    // Um erro inesperado não pode parar a fila.
                    Report(id, "erro", $"Falha inesperada: {error.Message}");
                }
                finally
                {
                    connection.Release();
                }
            }
        }
        catch (OperationCanceledException)
        {
        }
    }

    private static bool IsNetwork(Exception error) =>
        error is IOException or SocketException or FtpException or OperationCanceledException;

    private async Task Sync(string id, Keep keep)
    {
        var data = Read();
        var link = data.Links.FirstOrDefault(item => item.Id == id);
        var console = data.Consoles.FirstOrDefault(item => item.Id == link?.ConsoleId);
        if (link is null || console is null) return;
        lock (status) lastRun[id] = DateTime.Now;
        var state = data.States.GetValueOrDefault(id);

        Report(id, "trabalhando", $"Conectando a {console.Name}…");
        await using var client = await FtpClient.Connect(console);

        var newest = (await Matching(client, link.Folder, Matcher(link.Pattern))).FirstOrDefault()
            ?? throw new MoveException($"Nenhum arquivo em {link.Folder} passa no filtro.");
        var local = state is not null && File.Exists(state.LocalFile)
            ? storage.Exclusive(() => File.ReadAllBytes(state.LocalFile))
            : null;
        var changedHere = local is not null && Hash(local) != state!.LocalHash;
        // Um arquivo mais antigo que o já visto (o novo foi apagado) não conta como novidade.
        var changedThere = state is null || local is null
            || ((newest.Name != state.RemoteName || newest.Date != state.RemoteDate)
                && !(newest.Date < state.RemoteDate));

        if (keep == Keep.Automatic && changedHere && changedThere)
        {
            Report(id, "conflito", "O save mudou no console e no app. Escolha qual vale.");
            return;
        }

        if (keep == Keep.Console || (keep == Keep.Automatic && changedThere && !changedHere))
            await Download(client, link, state, newest, local);
        else if (local is not null && (keep == Keep.App || (changedHere && link.SendBack)))
            await Upload(client, link, state!, local);
        else if (changedHere)
            Report(id, "pendente", "Alterado no app; ainda não enviado ao console.");
        else
            Report(id, "ok", "Em dia.");
    }

    /// <summary>Do mais novo ao mais antigo, pela data do arquivo no console.</summary>
    private static async Task<List<RemoteFile>> Matching(FtpClient client, string folder, Func<string, bool> matches)
    {
        return await client.WithRetry(() => List(client, folder, matches));
    }

    private static async Task<List<RemoteFile>> List(FtpClient client, string folder, Func<string, bool> matches)
    {
        // Sem data no servidor, o nome do JKSV (que leva data e hora) serve de ordem.
        var names = (await client.ListFileNames(folder))
            // Um envio interrompido não é um save.
            .Where(name => !name.EndsWith(FtpClient.PartialSuffix, StringComparison.OrdinalIgnoreCase) && matches(name))
            .OrderByDescending(name => name, StringComparer.OrdinalIgnoreCase)
            .Take(60);
        var dated = new List<RemoteFile>();
        foreach (var name in names)
            dated.Add(new RemoteFile(name, await client.GetModifiedDate(folder, name)));

        return dated.OrderByDescending(item => item.Date ?? DateTime.MinValue).ToList();
    }

    private async Task Download(FtpClient client, ConsoleLink link, LinkState? state, RemoteFile remote, byte[]? local)
    {
        Report(link.Id, "trabalhando", $"Baixando {remote.Name}…");
        var content = await client.Download(link.Folder, remote.Name);
        var name = SaveContainer.IsZip(remote.Name) ? "save.zip" : Path.GetFileName(remote.Name);
        var target = Path.GetFullPath(Path.Combine(dataFolder, "console", link.Id, name));

        var bytes = SaveContainer.Extract(target, content);
        if (bytes is null || SaveReader.Open(bytes) is null)
            throw new MoveException($"{remote.Name} não é um save de Pokémon reconhecido.");

        storage.Exclusive(() =>
        {
            // Um movimento pode ter gravado enquanto o arquivo descia.
            if (local is not null && Hash(File.ReadAllBytes(state!.LocalFile)) != Hash(local))
                throw new MoveException("O save mudou durante o download. Sincronize de novo.");
            if (local is not null) storage.Backup(SaveLibrary.IdOf(target), target, local);
            Files.Replace(target, content);
            library.Forget(target);
            return true;
        });

        if (state is not null && state.LocalFile != target) library.RemovePath(state.LocalFile);
        library.Add(target);
        Change(data => data.States[link.Id] = new LinkState(remote.Name, remote.Date, target, Hash(content)));
        Interlocked.Increment(ref revision);
        Report(link.Id, "ok", $"Recebido do console: {remote.Name}");
    }

    private async Task Upload(FtpClient client, ConsoleLink link, LinkState state, byte[] content)
    {
        var name = UploadNameFor(link, state);
        Report(link.Id, "trabalhando", $"Enviando {name}…");
        await client.Upload(link.Folder, name, content);

        // Fica registrado o que o filtro vê como mais novo agora: o envio pode não passar nele,
        // e nesse caso um backup antigo não pode parecer novidade.
        var newest = (await Matching(client, link.Folder, Matcher(link.Pattern))).FirstOrDefault();
        Change(data => data.States[link.Id] = state with
        {
            RemoteName = newest?.Name ?? name,
            RemoteDate = newest?.Date,
            LocalHash = Hash(content),
        });
        // Um .zip é backup do JKSV; um save solto (ex.: .sav de emulador) já substituiu o do jogo.
        Report(link.Id, "ok", SaveContainer.IsZip(name) ? $"Enviado: {name}. Restaure no console pelo JKSV." : $"Enviado: {name}.");
    }

    private static string UploadNameFor(ConsoleLink link, LinkState state)
    {
        var zip = SaveContainer.IsZip(state.LocalFile);
        // Save solto, sem nome escolhido: volta com o mesmo nome. Um .zip ganha nome novo, sem apagar os outros.
        var template = link.UploadName.Length > 0 ? link.UploadName : zip ? DefaultUploadName : state.RemoteName;
        var name = template
            .Replace("{data}", DateTime.Now.ToString("yyyy-MM-dd"))
            .Replace("{hora}", DateTime.Now.ToString("HH-mm-ss"));
        return zip && !SaveContainer.IsZip(name) ? name + ".zip" : name;
    }

    private void Report(string id, string kind, string message)
    {
        lock (status) status[id] = new LinkStatus(id, kind, message, DateTime.Now);
    }

    private static string Hash(byte[] content) => Convert.ToHexString(SHA256.HashData(content));
}
