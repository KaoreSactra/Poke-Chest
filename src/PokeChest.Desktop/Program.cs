using Microsoft.Extensions.Hosting;
using Photino.NET;
using PokeChest.Core;
using PokeChest.Core.Ftp;
using PokeChest.Server;

namespace PokeChest.Desktop;

internal static class Program
{
    // Main síncrono: a janela precisa ficar na thread principal (Windows e macOS).
    [STAThread]
    private static void Main()
    {
        // Lista de saves, cofre e backups ficam aqui.
        var data = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData, Environment.SpecialFolderOption.Create),
            "PokeChest");
        var library = new SaveLibrary(Path.Combine(data, "saves.json"));
        var storage = new Storage(library, data);
        var preferences = new Preferences(Path.Combine(data, "settings.json"));
        using var sync = new SyncService(data, library, storage);

        // Porta 0: o sistema escolhe uma livre.
        var server = AppServer.Create("http://127.0.0.1:0", Path.Combine(AppContext.BaseDirectory, "wwwroot"), library, storage, preferences, sync);
        server.Start();
        // Em segundo plano: a janela abre sem esperar o console.
        sync.Start();

        // No macOS fica a moldura do sistema; nos demais, a barra de título é da interface.
        var ownFrame = !OperatingSystem.IsMacOS();
        var url = new Uri(server.Urls.First() + (ownFrame ? "/?moldura=propria" : "/"));

        var window = new PhotinoWindow()
            .SetTitle("PokeChest")
            .SetUseOsDefaultSize(false)
            .SetUseOsDefaultLocation(false)
            .SetSize(1200, 800)
            .SetMinSize(800, 560)
            .SetChromeless(ownFrame)
            .Center();

        WindowControls.Attach(window, library);
        window.Load(url);
        window.WaitForClose();

        server.StopAsync().GetAwaiter().GetResult();
    }
}
