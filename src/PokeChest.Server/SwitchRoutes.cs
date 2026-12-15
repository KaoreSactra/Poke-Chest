using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using PokeChest.Core;
using PokeChest.Core.Switch;

namespace PokeChest.Server;

/// <summary>Conexão com o PokeChest do Switch: achar na rede, parear com o código e desconectar.</summary>
internal static class SwitchRoutes
{
    public static void Map(WebApplication app, SwitchLink link)
    {
        app.MapGet("/api/switch", () => link.Status());
        app.MapGet("/api/switch/find", (CancellationToken cancel) => SwitchLink.Find(cancel));
        app.MapPost("/api/switch/pair", async (PairRequest body, CancellationToken cancel) =>
        {
            try
            {
                await link.Pair(body.Address, body.Code, cancel);
                return Results.Ok(link.Status());
            }
            catch (Exception error) when (error is MoveException or IOException)
            {
                return Results.BadRequest(new { error = error.Message });
            }
        });
        app.MapDelete("/api/switch", () =>
        {
            link.Disconnect();
            return Results.NoContent();
        });
    }

    private sealed record PairRequest(string Address, string Code);
}
