using Photino.NET;
using PokeChest.Core;

namespace PokeChest.Desktop;

/// <summary>
/// As janelas do app e a bandeja. No Windows, fechar a principal pode só escondê-la:
/// a sincronização, a Mini Pokédex e o Pokémon de mesa continuam.
/// </summary>
internal sealed class AppWindows : IDisposable
{
    private readonly PhotinoWindow main;
    private readonly Preferences preferences;
    private readonly RegisteredWaitHandle? wakeWait;
    private TrayIcon? tray;
    private bool quitting;

    public AppWindows(PhotinoWindow main, Preferences preferences, string url, string icon, EventWaitHandle? wake)
    {
        this.main = main;
        this.preferences = preferences;
        Mini = new MiniWindow(main, url, icon, Open, () => DesktopOnly);
        Pet = new PetWindow(main, Mini, url, icon, () => DesktopOnly);

        // A bandeja só existe depois que a janela principal foi criada.
        main.RegisterWindowCreatedHandler((_, _) => CreateTray(icon));
        main.RegisterWindowClosingHandler((_, _) =>
        {
            if (!HidesOnClose) return false;
            HideMain();
            return true;
        });

        // Outra tentativa de abrir o app só traz esta janela.
        if (wake is not null)
            wakeWait = ThreadPool.RegisterWaitForSingleObject(wake, (_, _) => Open(), null, Timeout.Infinite, false);
    }

    public MiniWindow Mini { get; }

    public PetWindow Pet { get; }

    private bool DesktopOnly => preferences.Read().DesktopOnly;

    private bool HidesOnClose => !quitting && OperatingSystem.IsWindows() && tray?.Visible == true && preferences.Read().CloseToTray;

    /// <summary>
    /// Depois de soltar algo que só aparece na área de trabalho, a janela principal sai da frente.
    /// </summary>
    public void RevealDesktop()
    {
        if (DesktopOnly) main.SetMinimized(true);
    }

    /// <summary>Pedido do botão de fechar da barra de título.</summary>
    public void CloseMain()
    {
        if (HidesOnClose) HideMain();
        else main.Close();
    }

    public void Dispose()
    {
        wakeWait?.Unregister(null);
        if (OperatingSystem.IsWindows()) tray?.Dispose();
    }

    private void HideMain()
    {
        if (OperatingSystem.IsWindows()) WindowsShell.HideWindow(main.WindowHandle);
    }

    private void Open() => OnMain(() =>
    {
        if (OperatingSystem.IsWindows()) WindowsShell.ShowAndFocus(main.WindowHandle);
        else main.SetMinimized(false);
    });

    private void OnMain(Action action)
    {
        try
        {
            main.Invoke(action);
        }
        catch (ApplicationException)
        {
            // O app está encerrando.
        }
    }

    private void CreateTray(string icon)
    {
        if (!OperatingSystem.IsWindows() || tray is not null) return;

        double Scale() => OperatingSystem.IsWindows() ? WindowsShell.GetDpiForWindow(main.WindowHandle) / 96.0 : 1;
        tray = new TrayIcon(icon,
        [
            new TrayItem("Abrir o PokeChest", Open),
            new TrayItem("Mini Pokédex", () => OnMain(() => Mini.Show(Scale()))),
            new TrayItem("Soltar ou guardar o Pokémon de mesa", () => OnMain(() => Pet.Toggle(Scale()))),
            null,
            new TrayItem("Sair", () => OnMain(() =>
            {
                quitting = true;
                main.Close();
            })),
        ]);
    }
}
