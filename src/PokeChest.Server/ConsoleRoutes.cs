using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using PokeChest.Core;
using PokeChest.Core.Ftp;

namespace PokeChest.Server;

internal static class ConsoleRoutes
{
    private sealed record LinkRequest(string Folder, bool SendBack, string Pattern = "", string UploadName = "");

    private sealed record ResolveRequest(bool KeepConsole);

    public static void Map(WebApplication app, SyncService sync)
    {
        app.MapGet("/api/sync", () => new
        {
            revision = sync.Revision,
            links = sync.Status(),
        });

        app.MapGet("/api/consoles", () =>
        {
            var data = sync.Read();
            return new
            {
                // A senha nunca volta para a interface.
                consoles = data.Consoles.OrderBy(console => console.Name).Select(console => new
                {
                    console.Id,
                    console.Name,
                    console.Host,
                    console.Port,
                    console.User,
                    console.IntervalMinutes,
                    hasPassword = console.Password.Length > 0,
                }),
                links = data.Links.Select(link => new
                {
                    link.Id,
                    link.ConsoleId,
                    link.Folder,
                    link.SendBack,
                    link.Pattern,
                    link.UploadName,
                    saveId = data.States.TryGetValue(link.Id, out var state) ? SaveLibrary.IdOf(state.LocalFile) : null,
                }),
            };
        });

        app.MapPut("/api/consoles", (ConsoleInfo console) => Run(() => sync.SaveConsole(console)));
        app.MapDelete("/api/consoles/{id}", (string id) => Run(() => sync.RemoveConsole(id)));
        app.MapGet("/api/consoles/{id}/browse", async (string id, string folder) =>
        {
            try
            {
                return Results.Ok(await sync.Browse(id, folder));
            }
            catch (MoveException error)
            {
                return Results.BadRequest(new { error = error.Message });
            }
        });
        app.MapGet("/api/consoles/{id}/preview", async (string id, string folder, string? pattern) =>
        {
            try
            {
                return Results.Ok(await sync.Preview(id, folder, pattern ?? ""));
            }
            catch (MoveException error)
            {
                return Results.BadRequest(new { error = error.Message });
            }
        });
        app.MapPost("/api/consoles/{id}/links", (string id, LinkRequest link) =>
            Run(() => sync.AddLink(id, link.Folder, link.SendBack, link.Pattern, link.UploadName)));
        app.MapPut("/api/links/{id}", (string id, LinkRequest body) =>
            Run(() => sync.UpdateLink(id, body.SendBack, body.Pattern, body.UploadName)));
        app.MapDelete("/api/links/{id}", (string id) => Run(() => sync.RemoveLink(id)));
        app.MapPost("/api/links/{id}/sync", (string id) => Run(() => sync.Request(id)));
        app.MapPost("/api/links/{id}/resolve", (string id, ResolveRequest body) =>
            Run(() => sync.Resolve(id, body.KeepConsole)));
    }

    private static IResult Run(Action action)
    {
        try
        {
            action();
            return Results.NoContent();
        }
        catch (Exception error) when (error is MoveException or IOException or UnauthorizedAccessException)
        {
            return Results.BadRequest(new { error = error.Message });
        }
    }
}
