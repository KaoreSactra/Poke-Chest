using System.Text.Json;
using Photino.NET;
using PokeChest.Core;

namespace PokeChest.Desktop;

/// <summary>
/// Escolha de saves no computador. Os caminhos ficam aqui: a interface só devolve a posição
/// dos itens encontrados na última busca.
/// </summary>
internal sealed class SaveImport(PhotinoWindow window, SaveLibrary library, JsonSerializerOptions json)
{
    private IReadOnlyList<Candidate> found = [];

    public void AddFiles()
    {
        var paths = window.ShowOpenFile("Escolha os saves (main, SaveData.bin, .sav, .dsv ou .zip do JKSV)", multiSelect: true);
        var rejected = paths
            .Where(path => !string.IsNullOrEmpty(path) && !library.Add(path))
            .Select(Path.GetFileName)
            .ToList();
        Send(new { type = "saves-changed", rejected });
    }

    public void ScanFolder()
    {
        var folder = window.ShowOpenFolder("Pasta onde procurar saves").FirstOrDefault();
        if (string.IsNullOrEmpty(folder)) return;

        Send(new { type = "scanning" });
        // Fora da thread da janela: pastas grandes demoram.
        Task.Run(() =>
        {
            try
            {
                found = SaveScanner.Scan(folder, library.Paths());
                Send(new { type = "scan-result", candidates = found });
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
                Send(new { type = "scan-result", candidates = Array.Empty<Candidate>(), error = error.Message });
            }
        });
    }

    public void Add(IReadOnlyList<int> indexes)
    {
        var rejected = indexes
            .Where(index => index >= 0 && index < found.Count)
            .Select(index => found[index].Path)
            .Where(path => !library.Add(path))
            .Select(Path.GetFileName)
            .ToList();
        Send(new { type = "saves-changed", rejected });
    }

    private void Send(object message) => window.SendWebMessage(JsonSerializer.Serialize(message, json));
}
