using System.Drawing;
using System.Text.Json;
using Photino.NET;

namespace PokeChest.Desktop;

/// <summary>
/// A Mini Pokédex: janela pequena, sempre por cima, que encolhe até virar um ícone.
/// Sem botão na barra de tarefas: o app fica na bandeja.
/// </summary>
internal sealed class MiniWindow(PhotinoWindow main, string url, string icon, Action openMain, Func<bool> desktopOnly, DesktopState state)
{
    private sealed record Message(string Type, double Dx = 0, double Dy = 0, double Scale = 1);

    // Tamanhos em pixels CSS.
    private static readonly Size Open = new(360, 600);
    private static readonly Size Collapsed = new(76, 76);
    private const int Margin = 16;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private PhotinoWindow? window;

    public void Show(double scale)
    {
        state.Write(open => open with { Mini = true });
        if (window is not null)
        {
            window.SetMinimized(false);
            return;
        }

        // No macOS fica a moldura do sistema, como na janela principal.
        var ownFrame = !OperatingSystem.IsMacOS();
        var size = Physical(Open, scale);
        var area = main.MainMonitor.WorkArea;
        var origin = Point.Empty;
        var onDesktop = desktopOnly();

        var mini = new PhotinoWindow(main)
            .SetTitle("Mini Pokédex")
            .SetIconFile(icon)
            .SetUseOsDefaultSize(false)
            .SetUseOsDefaultLocation(false)
            .SetChromeless(ownFrame)
            .SetTopMost(!onDesktop)
            .SetResizable(false)
            .SetSize(size.Width, size.Height)
            .MoveTo(area.Right - size.Width - Margin, area.Bottom - size.Height - Margin);

        mini.RegisterWindowCreatedHandler((_, _) =>
        {
            if (!OperatingSystem.IsWindows()) return;
            WindowsShell.HideFromTaskbar(mini.WindowHandle);
            if (onDesktop) WindowsShell.PinToDesktop(mini.WindowHandle);
        });
        mini.RegisterWindowClosingHandler((_, _) =>
        {
            window = null;
            return false;
        });
        mini.RegisterWebMessageReceivedHandler((_, text) =>
        {
            var message = JsonSerializer.Deserialize<Message>(text, Json);
            if (message is null) return;

            var factor = OperatingSystem.IsWindows() ? message.Scale : 1;
            switch (message.Type)
            {
                case "close":
                    state.Write(open => open with { Mini = false });
                    mini.Close();
                    break;
                case "minimize":
                    mini.SetMinimized(true);
                    break;
                case "grab":
                    origin = mini.Location;
                    break;
                case "move":
                    mini.MoveTo(origin.X + (int)Math.Round(message.Dx * factor), origin.Y + (int)Math.Round(message.Dy * factor));
                    break;
                case "mini-collapse":
                    Resize(mini, Physical(Collapsed, message.Scale));
                    break;
                case "mini-expand":
                    Resize(mini, Physical(Open, message.Scale));
                    break;
                case "mini-full":
                    openMain();
                    break;
            }
        });

        window = mini;
        mini.Load(new Uri(url + (ownFrame ? "/?mini=1&moldura=propria" : "/?mini=1")));
        // Numa janela filha, só cria a janela; o laço de mensagens é o da principal.
        mini.WaitForClose();
    }

    private static Size Physical(Size size, double scale)
    {
        var factor = OperatingSystem.IsWindows() ? scale : 1;
        return new Size((int)Math.Round(size.Width * factor), (int)Math.Round(size.Height * factor));
    }

    /// <summary>Muda o tamanho mantendo o canto de baixo à direita no lugar.</summary>
    private static void Resize(PhotinoWindow mini, Size size)
    {
        var corner = new Point(mini.Location.X + mini.Size.Width, mini.Location.Y + mini.Size.Height);
        mini.SetSize(size.Width, size.Height);
        mini.MoveTo(corner.X - size.Width, corner.Y - size.Height);
    }
}
