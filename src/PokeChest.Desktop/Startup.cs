using System.Runtime.Versioning;
using System.Text.Json;
using Microsoft.Win32;

namespace PokeChest.Desktop;

/// <summary>Iniciar junto com o Windows, pela chave "Run" do próprio usuário.</summary>
[SupportedOSPlatform("windows")]
internal static class Startup
{
    public const string BackgroundArgument = "--segundo-plano";

    private const string Key = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string Name = "PokeChest";

    /// <summary>Registra o executável atual (ou remove o registro).</summary>
    public static void Apply(bool enabled)
    {
        using var run = Registry.CurrentUser.CreateSubKey(Key);
        if (!enabled)
        {
            run.DeleteValue(Name, throwOnMissingValue: false);
            return;
        }

        var command = $"\"{Environment.ProcessPath}\" {BackgroundArgument}";
        if (run.GetValue(Name) as string != command) run.SetValue(Name, command);
    }
}

/// <summary>O que estava solto na área de trabalho, para voltar na próxima vez.</summary>
internal sealed class DesktopState(string file)
{
    public sealed record Open(bool Mini = false, string? Pet = null);

    public Open Read()
    {
        try
        {
            return File.Exists(file) ? JsonSerializer.Deserialize<Open>(File.ReadAllBytes(file)) ?? new Open() : new Open();
        }
        catch (Exception error) when (error is JsonException or IOException)
        {
            return new Open();
        }
    }

    public void Write(Func<Open, Open> change)
    {
        try
        {
            File.WriteAllBytes(file, JsonSerializer.SerializeToUtf8Bytes(change(Read())));
        }
        catch (IOException)
        {
            // Só se perde a lembrança das janelas soltas.
        }
    }
}
