using System.Drawing;
using System.Text.Json;
using Photino.NET;
using PokeChest.Core;

namespace PokeChest.Desktop;

/// <summary>Atende os pedidos da interface que só a janela pode fazer.</summary>
internal static class WindowControls
{
    private sealed record Message(string Type, double Dx = 0, double Dy = 0, double Scale = 1);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static void Attach(PhotinoWindow window, SaveLibrary library)
    {
        var origin = Point.Empty;
        var size = Size.Empty;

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
                case "add-save":
                    AddSaves(window, library);
                    break;
                case "minimize":
                    window.SetMinimized(true);
                    break;
                case "maximize":
                    window.SetMaximized(!window.Maximized);
                    break;
                case "close":
                    window.Close();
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

    private static void AddSaves(PhotinoWindow window, SaveLibrary library)
    {
        var paths = window.ShowOpenFile("Escolha os saves (main, SaveData.bin, savedata.bin)", multiSelect: true);
        var rejected = paths
            .Where(path => !string.IsNullOrEmpty(path) && !library.Add(path))
            .Select(Path.GetFileName)
            .ToList();

        window.SendWebMessage(JsonSerializer.Serialize(new { type = "saves-changed", rejected }, Json));
    }
}
