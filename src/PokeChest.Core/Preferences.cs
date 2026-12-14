using System.Text.Json;

namespace PokeChest.Core;

public sealed record Settings(bool PokemonMode = false, bool Animations = true, bool CloseToTray = true, bool DesktopOnly = true, bool StartWithSystem = false,
    string Language = "en");

/// <summary>
/// Preferências num arquivo. Não dá para usar o armazenamento do navegador:
/// a porta do servidor local muda a cada abertura.
/// </summary>
public sealed class Preferences(string file)
{
    private readonly Lock gate = new();

    public event Action<Settings>? Changed;

    public Settings Read()
    {
        lock (gate)
        {
            return File.Exists(file)
                ? JsonSerializer.Deserialize<Settings>(File.ReadAllBytes(file)) ?? new Settings()
                : new Settings();
        }
    }

    public void Write(Settings settings)
    {
        lock (gate) Files.Replace(file, JsonSerializer.SerializeToUtf8Bytes(settings));
        Changed?.Invoke(settings);
    }
}
