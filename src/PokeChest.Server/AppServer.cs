using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using PokeChest.Core;

namespace PokeChest.Server;

/// <summary>Servidor usado pela janela de desktop. Por enquanto só atende esta máquina.</summary>
public static class AppServer
{
    public static WebApplication Create(string url, string webRoot, SaveLibrary library, Storage storage)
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

        app.MapGet("/api/dex", () => Dex.All());

        app.MapGet("/api/dex/{number:int}", (int number, int form, string game) =>
            DexReader.Read(number, form, game) is { } entry ? Results.Ok(entry) : Results.NotFound());

        // Os saves são registrados pelo app de desktop; a API não recebe caminhos.
        app.MapGet("/api/saves", () => library.List());
        app.MapGet("/api/saves/{id}", (string id) =>
            library.Read(id) is { } save ? Results.Ok(save) : Results.NotFound());
        app.MapDelete("/api/saves/{id}", (string id) =>
        {
            library.Remove(id);
            return Results.NoContent();
        });
        app.MapGet("/api/progress", () => storage.Progress());

        app.MapGet("/api/vault", () => storage.VaultBoxes());
        app.MapPost("/api/move", (MoveRequest move) =>
        {
            try
            {
                storage.Move(move.From, move.To, move.Hash, move.Convert);
                return Results.NoContent();
            }
            catch (ConversionException conversion)
            {
                return Results.Conflict(new { warnings = conversion.Warnings });
            }
            catch (Exception error) when (error is MoveException or IOException or UnauthorizedAccessException)
            {
                return Results.BadRequest(new { error = error.Message });
            }
        });

        return app;
    }

    private sealed record MoveRequest(SlotRef From, SlotRef To, string Hash, bool Convert = false);
}
