using System.Drawing;
using System.Text.Json;
using Photino.NET;

namespace PokeChest.Desktop;

/// <summary>
/// Pokémon de mesa: uma janela transparente, sempre por cima, que anda sobre a barra de tarefas.
/// O movimento é feito aqui (a janela inteira se desloca); a interface só desenha.
/// </summary>
internal sealed class PetWindow(PhotinoWindow main, MiniWindow mini, string url, string icon, Func<bool> desktopOnly, DesktopState state)
{
    private sealed record Message(string Type, double Dx = 0, double Dy = 0, double Scale = 1);

    // Em pixels CSS.
    private const int Side = 112;
    private const double WalkSpeed = 36;
    private const double Gravity = 1400;
    // Parte transparente abaixo dos pés do sprite.
    private const int FootGap = 16;
    private const int TickMs = 40;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private PhotinoWindow? window;
    private CancellationTokenSource? ticking;
    private double factor = 1;
    private double x, y, fall;
    private int target;
    private double wait = 2;
    private bool held;
    private Point grabbed;
    private (bool Walking, int Facing) sent;
    private int facing = 1;
    // O último escolhido volta quando o Pokémon é solto pela bandeja.
    private string lastQuery = "";

    /// <param name="query">Qual Pokémon, como parâmetros de URL; vazio sorteia um do cofre.</param>
    public void Show(double scale, string query)
    {
        window?.Close();
        lastQuery = query;
        state.Write(open => open with { Pet = query });

        factor = OperatingSystem.IsWindows() ? scale : 1;
        var side = Px(Side);
        var area = main.MainMonitor.WorkArea;
        x = area.Right - side * 3;
        y = Floor(area);
        target = (int)x;
        sent = default;
        var onDesktop = desktopOnly();

        var pet = new PhotinoWindow(main)
            .SetTitle("PokeChest: Pokémon de mesa")
            .SetIconFile(icon)
            .SetUseOsDefaultSize(false)
            .SetUseOsDefaultLocation(false)
            .SetChromeless(true)
            .SetTransparent(true)
            .SetTopMost(!onDesktop)
            .SetResizable(false)
            .SetContextMenuEnabled(false)
            .SetSize(side, side)
            .MoveTo((int)x, (int)y);

        pet.RegisterWindowCreatedHandler((_, _) =>
        {
            if (OperatingSystem.IsWindows()) WindowsShell.Float(pet.WindowHandle, onDesktop);
        });
        pet.RegisterWindowClosingHandler((_, _) =>
        {
            Stop();
            return false;
        });
        pet.RegisterWebMessageReceivedHandler((_, text) => Receive(pet, text));

        window = pet;
        pet.Load(new Uri($"{url}/?pet=1&{query}"));
        pet.WaitForClose();

        StartTicking(pet);
    }

    /// <summary>
    /// Um tique por vez, numa thread só. Com um Timer cada tique ocupava uma thread do pool presa no
    /// Invoke; elas se acumulavam até o servidor local parar de responder.
    /// </summary>
    private void StartTicking(PhotinoWindow pet)
    {
        var stop = new CancellationTokenSource();
        ticking = stop;
        new Thread(() =>
        {
            while (!stop.Token.WaitHandle.WaitOne(TickMs))
                Tick(pet);
        })
        { IsBackground = true, Name = "PokeChest: Pokémon de mesa" }.Start();
    }

    public void Toggle(double scale)
    {
        if (window is not null) Dismiss(window);
        else Show(scale, lastQuery);
    }

    private void Dismiss(PhotinoWindow pet)
    {
        state.Write(open => open with { Pet = null });
        pet.Close();
    }

    private static void Move(PhotinoWindow pet, int x, int y)
    {
        if (OperatingSystem.IsWindows()) WindowsShell.MoveQuietly(pet.WindowHandle, x, y);
        else pet.MoveTo(x, y);
    }

    private int Px(double css) => (int)Math.Round(css * factor);

    private double Floor(Rectangle area) => area.Bottom - Px(Side) + Px(FootGap);

    private void Stop()
    {
        // Só cancela: a thread ainda lê o sinal ao acordar, então ele não é descartado aqui.
        ticking?.Cancel();
        ticking = null;
        window = null;
        held = false;
    }

    private void Receive(PhotinoWindow pet, string text)
    {
        var message = JsonSerializer.Deserialize<Message>(text, Json);
        if (message is null) return;

        switch (message.Type)
        {
            case "close":
                Dismiss(pet);
                break;
            case "open-mini":
                Task.Run(() => main.Invoke(() => mini.Show(message.Scale)));
                break;
            case "grab":
                held = true;
                grabbed = pet.Location;
                break;
            case "move" when held:
                x = grabbed.X + message.Dx * factor;
                y = grabbed.Y + message.Dy * factor;
                Move(pet, (int)x, (int)y);
                break;
            case "release":
                held = false;
                fall = 0;
                target = (int)x;
                break;
        }
    }

    private void Tick(PhotinoWindow pet)
    {
        try
        {
            pet.Invoke(() =>
            {
                if (window != pet || held) return;

                const double seconds = TickMs / 1000.0;
                var area = main.MainMonitor.WorkArea;
                var floor = Floor(area);
                var limit = area.Right - Px(Side);
                var walking = false;

                if (y < floor - 1)
                {
                    // Solto no ar: cai até o chão.
                    fall += Gravity * factor * seconds;
                    y = Math.Min(floor, y + fall * seconds);
                }
                else if (wait > 0)
                {
                    y = floor;
                    wait -= seconds;
                }
                else if (Math.Abs(target - x) < 3)
                {
                    wait = 2 + Random.Shared.NextDouble() * 6;
                    target = Random.Shared.Next(area.Left, Math.Max(area.Left + 1, limit));
                }
                else
                {
                    var step = WalkSpeed * factor * seconds;
                    facing = target > x ? -1 : 1;
                    x += Math.Sign(target - x) * Math.Min(step, Math.Abs(target - x));
                    walking = true;
                }

                x = Math.Clamp(x, area.Left, Math.Max(area.Left, limit));
                var location = new Point((int)x, (int)y);
                if (pet.Location != location) Move(pet, location.X, location.Y);

                if (sent != (walking, facing))
                {
                    sent = (walking, facing);
                    pet.SendWebMessage(JsonSerializer.Serialize(new { type = "pet", walking, facing }, Json));
                }
            });
        }
        catch (ApplicationException)
        {
            // A janela foi fechada entre o disparo do relógio e a execução.
        }
    }
}
