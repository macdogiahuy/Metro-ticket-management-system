using System.Security.Claims;
using Metro.API.Filters;
using Metro.Application.Abstractions.Metro;
using Microsoft.AspNetCore.Mvc;

namespace Metro.API.Endpoints;

/// <summary>Metro-owned map data contract consumed by the custom VietMap GL JS frontend.</summary>
public static class MetroMapEndpoints
{
    public static IEndpointRouteBuilder MapMetroMapEndpoints(this IEndpointRouteBuilder app)
    {
        var map = app.MapGroup("/api/v1/metro").WithTags("Metro map (VietMap)").AllowAnonymous();

        map.MapGet("/map", (string? operatorCode, IMetroMapService service, CancellationToken ct) =>
                service.GetOverviewAsync(operatorCode, ct))
            .WithName("GetMetroMapOverview")
            .WithSummary("Map initialization: stations with coordinates, ordered lines, verified rail geometry, interchange flags")
            .Produces<MetroMapResponse>().ProducesProblem(StatusCodes.Status404NotFound);

        map.MapGet("/stations/search", (string? q, Guid? lineId, string? operatorCode, IMetroMapService service, CancellationToken ct) =>
                service.SearchStationsAsync(q, lineId, operatorCode, ct))
            .WithName("SearchMetroMapStations")
            .WithSummary("Station name/code autocomplete from Metro data (not VietMap)")
            .Produces<MetroStationSearchResponse>().ProducesProblem(StatusCodes.Status400BadRequest);

        map.MapGet("/stations/{stationId:guid}", (Guid stationId, string? operatorCode, IMetroMapService service, CancellationToken ct) =>
                service.GetStationAsync(stationId, operatorCode, ct))
            .WithName("GetMetroMapStation")
            .Produces<MetroMapStation>().ProducesProblem(StatusCodes.Status400BadRequest).ProducesProblem(StatusCodes.Status404NotFound);

        map.MapGet("/stations/{stationId:guid}/reference", (Guid stationId, string? operatorCode, IMetroMapService service, CancellationToken ct) =>
                service.GetStationReferenceAsync(stationId, operatorCode, ct))
            .WithName("GetMetroStationReference")
            .WithSummary("Published station reference content: amenities, exits, images, city bus routes and nearby POIs")
            .Produces<MetroStationReferenceResponse>().ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status404NotFound);

        map.MapGet("/lines/{lineId:guid}", (Guid lineId, string? operatorCode, IMetroMapService service, CancellationToken ct) =>
                service.GetLineAsync(lineId, operatorCode, ct))
            .WithName("GetMetroMapLine")
            .Produces<MetroLineDetailResponse>().ProducesProblem(StatusCodes.Status404NotFound);

        map.MapGet("/lines/{lineId:guid}/stations", (Guid lineId, string? operatorCode, IMetroMapService service, CancellationToken ct) =>
                service.GetLineStationsAsync(lineId, operatorCode, ct))
            .WithName("GetMetroMapLineStations")
            .Produces<MetroLineStationsResponse>().ProducesProblem(StatusCodes.Status404NotFound);

        var admin = app.MapGroup("/api/v1/admin/metro").WithTags("Metro map admin (VietMap)")
            .RequireAuthorization("Admin");
        admin.AddEndpointFilter(async (context, next) =>
        {
            context.HttpContext.Response.Headers.CacheControl = "no-store";
            return await next(context);
        });

        admin.MapPut("/lines/{lineId:guid}/geometry", async (Guid lineId, UpsertLineGeometryRequest request,
                [FromHeader(Name = "Idempotency-Key")] string? key, ClaimsPrincipal principal,
                IMetroMapAdminService service, CancellationToken ct) =>
            Results.Ok(await service.UpsertGeometryAsync(lineId, request, UserId(principal), ct)))
            .AddEndpointFilter<IdempotencyEndpointFilter>()
            .WithName("UpsertMetroLineGeometry")
            .WithSummary("Import/update VERIFIED GeoJSON LineString rail geometry (admin only)")
            .Produces<MetroMapGeometry>().ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status403Forbidden).ProducesProblem(StatusCodes.Status404NotFound);

        admin.MapPut("/lines/{lineId:guid}/color", async (Guid lineId, UpdateLineColorRequest request,
                [FromHeader(Name = "Idempotency-Key")] string? key, ClaimsPrincipal principal,
                IMetroMapAdminService service, CancellationToken ct) =>
            Results.Ok(await service.UpdateColorAsync(lineId, request, UserId(principal), ct)))
            .AddEndpointFilter<IdempotencyEndpointFilter>()
            .WithName("UpdateMetroLineColor")
            .WithSummary("Set line display colour as #RRGGBB (admin only)")
            .Produces<MetroMapLine>().ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status403Forbidden).ProducesProblem(StatusCodes.Status404NotFound);

        return app;
    }

    private static string UserId(ClaimsPrincipal principal) =>
        principal.FindFirstValue(ClaimTypes.NameIdentifier) ?? principal.FindFirstValue("sub")
        ?? throw new MetroMapException("UNAUTHENTICATED", StatusCodes.Status401Unauthorized, "Missing subject claim.");
}
