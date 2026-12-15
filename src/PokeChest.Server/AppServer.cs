using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using PokeChest.Core;
using PokeChest.Core.Ftp;
using PokeChest.Core.Switch;

namespace PokeChest.Server;

/// <summary>Servidor usado pela janela de desktop. Por enquanto só atende esta máquina.</summary>
public static class AppServer
{
    public static WebApplication Create(
        string url, string webRoot, SaveLibrary library, Storage storage, Preferences preferences, SyncService sync, Assets assets,
        SwitchLink link)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            ContentRootPath = AppContext.BaseDirectory,
            WebRootPath = webRoot,
        });
        builder.WebHost.UseUrls(url);
        // Antes de abrir para a rede: pareamento/autenticação e revisão desta lista.
        builder.Configuration["AllowedHosts"] = "127.0.0.1;localhost";

        var app = builder.Build();
        app.UseDefaultFiles();
        app.UseStaticFiles();
        // Sprites e textos baixados no primeiro uso; a interface pede pelos mesmos endereços.
        Directory.CreateDirectory(assets.Folder);
        app.UseStaticFiles(new StaticFileOptions { FileProvider = new PhysicalFileProvider(assets.Folder) });
        app.MapGet("/api/assets", () => assets.Status());
        app.MapPost("/api/assets/download", () =>
        {
            assets.Start();
            return Results.Accepted();
        });

        app.MapGet("/api/dex", () => Dex.All());

        // Descrições em outros idiomas, com o texto oficial dos jogos.
        var texts = new Texts(assets.Folder);
        app.Lifetime.ApplicationStopped.Register(texts.Dispose);
        app.MapGet("/api/texts/{language}", async (string language, CancellationToken cancel) =>
        {
            if (!Texts.IsOfficial(language)) return Results.NotFound();
            try
            {
                return Results.Bytes(await texts.ReadOfficial(language, cancel), "application/json");
            }
            catch (HttpRequestException failure)
            {
                return Results.Problem($"Não foi possível baixar os textos: {failure.Message}", statusCode: 502);
            }
        });

        app.MapGet("/api/dex/{number:int}", (int number, int form, string game) =>
            DexReader.Read(number, form, game) is { } entry ? Results.Ok(entry) : Results.NotFound());

        // Os saves são registrados pelo app de desktop; a API não recebe caminhos.
        // Os lugares do Switch conectado entram na mesma lista, depois dos saves do PC.
        app.MapGet("/api/saves", () => library.List().Concat(link.List()));
        app.MapGet("/api/saves/{id}", (string id) =>
        {
            try
            {
                var save = SwitchLink.IsPlace(id) ? link.Read(id) : library.Read(id);
                return save is not null ? Results.Ok(save) : Results.NotFound();
            }
            catch (Exception error) when (error is MoveException or IOException)
            {
                return Results.BadRequest(new { error = error.Message });
            }
        });
        app.MapDelete("/api/saves/{id}", (string id) =>
        {
            library.Remove(id);
            return Results.NoContent();
        });
        app.MapGet("/api/progress", () => storage.Progress());

        ConsoleRoutes.Map(app, sync);
        SwitchRoutes.Map(app, link);

        app.MapGet("/api/settings", () => preferences.Read());
        app.MapPut("/api/settings", (Settings settings) =>
        {
            preferences.Write(settings);
            return Results.NoContent();
        });
        app.MapGet("/api/owned", () => storage.Owned());
        app.MapGet("/api/vault", () => storage.VaultBoxes());
        app.MapGet("/api/pokemon", (string place, int box, int slot) =>
        {
            try
            {
                return storage.Inspect(new SlotRef(place, box, slot)) is { } details
                    ? Results.Ok(details)
                    : Results.NotFound();
            }
            catch (Exception error) when (error is MoveException or IOException or UnauthorizedAccessException)
            {
                return Results.BadRequest(new { error = error.Message });
            }
        });
        app.MapPost("/api/move-many", (MoveManyRequest move) =>
        {
            try
            {
                return Results.Ok(storage.MoveMany(move.Sources, move.Start));
            }
            catch (Exception error) when (error is MoveException or IOException or UnauthorizedAccessException)
            {
                return Results.BadRequest(new { error = error.Message });
            }
        });
        app.MapPost("/api/move", (MoveRequest move) =>
        {
            try
            {
                return Results.Ok(new { warnings = storage.Move(move.From, move.To, move.Hash) });
            }
            catch (Exception error) when (error is MoveException or IOException or UnauthorizedAccessException)
            {
                return Results.BadRequest(new { error = error.Message });
            }
        });

        return app;
    }

    private sealed record MoveRequest(SlotRef From, SlotRef To, string Hash);

    private sealed record MoveManyRequest(IReadOnlyList<Source> Sources, SlotRef Start);
}
