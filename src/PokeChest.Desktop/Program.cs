using Microsoft.Extensions.Hosting;
using Photino.NET;
using PokeChest.Core;
using PokeChest.Core.Switch;
using PokeChest.Core.Ftp;
using PokeChest.Server;

namespace PokeChest.Desktop;

internal static class Program
{
    private const string InstanceName = "PokeChest.Desktop";

    // Main síncrono: a janela precisa ficar na thread principal (Windows e macOS).
    [STAThread]
    private static void Main(string[] args)
    {
        var background = args.Contains("--segundo-plano");
        // Uma instância só: com o app na bandeja, abrir de novo apenas traz a janela de volta.
        using var mutex = new Mutex(true, InstanceName, out var first);
        using var wake = OperatingSystem.IsWindows()
            ? new EventWaitHandle(false, EventResetMode.AutoReset, InstanceName + ".abrir")
            : null;
        if (!first && wake is not null)
        {
            // Aberto pelo Windows com o app já rodando: não traz a janela.
            if (!background) wake.Set();
            return;
        }

        // Lista de saves, cofre e backups ficam aqui.
        var data = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData, Environment.SpecialFolderOption.Create),
            "PokeChest");
        var library = new SaveLibrary(Path.Combine(data, "saves.json"));
        using var link = new SwitchLink();
        var storage = new Storage(library, data, link);
        var preferences = new Preferences(Path.Combine(data, "settings.json"));
        using var sync = new SyncService(data, library, storage);
        if (OperatingSystem.IsWindows())
        {
            preferences.Changed += settings =>
            {
                if (OperatingSystem.IsWindows()) Startup.Apply(settings.StartWithSystem);
            };
            // O executável pode ter mudado de lugar desde que a opção foi ligada.
            if (preferences.Read().StartWithSystem) Startup.Apply(true);
        }

        var webRoot = Path.Combine(AppContext.BaseDirectory, "wwwroot");
        using var assets = new Assets(Path.Combine(data, "assets"), webRoot);

        // Porta 0: o sistema escolhe uma livre.
        var server = AppServer.Create("http://127.0.0.1:0", webRoot, library, storage, preferences, sync, assets, link);
        server.Start();
        // Em segundo plano: a janela abre sem esperar o console.
        sync.Start();

        // No macOS fica a moldura do sistema; nos demais, a barra de título é da interface.
        var ownFrame = !OperatingSystem.IsMacOS();
        var address = server.Urls.First();
        var url = new Uri(address + (ownFrame ? "/?moldura=propria" : "/"));
        var icon = Path.Combine(AppContext.BaseDirectory, "assets", OperatingSystem.IsWindows() ? "app.ico" : "app.png");

        var window = new PhotinoWindow()
            .SetTitle("PokeChest")
            .SetIconFile(icon)
            .SetUseOsDefaultSize(false)
            .SetUseOsDefaultLocation(false)
            .SetSize(1200, 800)
            .SetMinSize(800, 560)
            .SetChromeless(ownFrame)
            .Center();

        var state = new DesktopState(Path.Combine(data, "desktop.json"));
        using var app = new AppWindows(window, preferences, address, icon, wake, state, background);
        WindowControls.Attach(window, library, app);
        window.Load(url);
        window.WaitForClose();

        server.StopAsync().GetAwaiter().GetResult();
    }
}
