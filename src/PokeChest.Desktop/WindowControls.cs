using System.Drawing;
using System.Text.Json;
using Photino.NET;
using PokeChest.Core;

namespace PokeChest.Desktop;

/// <summary>Atende os pedidos da interface que só a janela pode fazer.</summary>
internal static class WindowControls
{
    private sealed record Message(
        string Type, double Dx = 0, double Dy = 0, double Scale = 1, int[]? Indexes = null, string? Query = null);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static void Attach(PhotinoWindow window, SaveLibrary library, AppWindows app)
    {
        var origin = Point.Empty;
        var size = Size.Empty;
        var import = new SaveImport(window, library, Json);

        window.RegisterWebMessageReceivedHandler((_, text) =>
        {
            var message = JsonSerializer.Deserialize<Message>(text, Json);
            if (message is null) return;

            // No Windows a janela usa pixels físicos; a interface mede em pixels CSS.
            var scale = OperatingSystem.IsWindows() ? message.Scale : 1;
            var dx = (int)Math.Round(message.Dx * scale);
            var dy = (int)Math.Round(message.Dy * scale);

            switch (message.Type)
            {
                case "open-mini":
                    // Fora do tratamento da mensagem: criar uma WebView dentro dele pode travar.
                    Task.Run(() => window.Invoke(() =>
                    {
                        app.Mini.Show(message.Scale);
                        app.RevealDesktop();
                    }));
                    break;
                case "open-pet":
                    Task.Run(() => window.Invoke(() =>
                    {
                        app.Pet.Show(message.Scale, message.Query ?? "");
                        app.RevealDesktop();
                    }));
                    break;
                case "add-save":
                    import.AddFiles();
                    break;
                case "scan-folder":
                    import.ScanFolder();
                    break;
                case "import":
                    import.Add(message.Indexes ?? []);
                    break;
                case "minimize":
                    window.SetMinimized(true);
                    break;
                case "maximize":
                    window.SetMaximized(!window.Maximized);
                    break;
                case "close":
                    app.CloseMain();
                    break;
                case "grab":
                    origin = window.Location;
                    size = window.Size;
                    break;
                case "move" when !window.Maximized:
                    window.MoveTo(origin.X + dx, origin.Y + dy);
                    break;
                case "resize" when !window.Maximized:
                    window.SetSize(Math.Max(800, size.Width + dx), Math.Max(560, size.Height + dy));
                    break;
            }
        });
    }
}
