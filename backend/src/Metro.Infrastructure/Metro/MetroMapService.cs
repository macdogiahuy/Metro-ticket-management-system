using System.Text.Json;
using Metro.Application.Abstractions.Catalog;
using Metro.Application.Abstractions.Metro;
using Metro.Application.Abstractions.MultiTenancy;
using Metro.Application.Metro;
using Metro.Infrastructure.Persistence.Context;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Metro.Infrastructure.MapIntegration;

/// <summary>Read model for the custom Metro map. Reuses catalog rules/caching and
/// never calls VietMap: the backend owns station, line, geometry and trip data.</summary>
public sealed class MetroMapService(
    ApplicationDbContext db,
    IOperatorContext operatorContext,
    ICatalogCache cache,
    IOptions<CatalogCacheOptions> cacheOptions) : IMetroMapService
{
    private TimeSpan Ttl => TimeSpan.FromSeconds(Math.Max(0, cacheOptions.Value.LinesAndStationsTtlSeconds));

    public async Task<MetroMapResponse> GetOverviewAsync(string? operatorCode, CancellationToken ct)
    {
        var op = await ResolveOperatorAsync(operatorCode, ct);
        if (op is null) return new(string.Empty, DateTime.UtcNow, [], [], [], 0);
        var revision = await RevisionAsync(op.Value.Id, ct);
        return await cache.GetOrCreateAsync($"metro:overview:{op.Value.Id:N}:rev={revision}", Ttl, async token =>
        {
            var stations = await LoadStationsAsync(op.Value.Id, null, null, null, true, token);
            var lines = await LoadLinesAsync(op.Value.Id, token);
            var geometries = await LoadGeometriesAsync(op.Value.Id, token);
            var geometryByLine = geometries.GroupBy(g => g.LineId).ToDictionary(g => g.Key, _ => true);
            var linesWithGeometry = lines.Select(l => l with { HasGeometry = geometryByLine.ContainsKey(l.Id) }).ToArray();
            return new MetroMapResponse(op.Value.Code, DateTime.UtcNow, stations, linesWithGeometry, geometries,
                stations.Count(s => s.Latitude is null || s.Longitude is null));
        }, ct);
    }

    public async Task<MetroStationSearchResponse> SearchStationsAsync(
        string? query, Guid? lineId, string? operatorCode, CancellationToken ct)
    {
        var normalized = MetroMapGeometryRules.NormalizeQuery(query);
        if (normalized.Length == 0) return new(string.Empty, 0, []);
        var op = await ResolveOperatorAsync(operatorCode, ct);
        if (op is null) return new(normalized, 0, []);
        var stations = await LoadStationsAsync(op.Value.Id, lineId, normalized, null, false, ct);
        return new(normalized, stations.Count, stations.Take(50).ToArray());
    }

    public async Task<MetroMapStation> GetStationAsync(Guid stationId, string? operatorCode, CancellationToken ct)
    {
        if (stationId == Guid.Empty)
            throw new MetroMapException("INVALID_STATION_ID", StatusCodes.Status400BadRequest, "stationId is required.");
        var op = await ResolveOperatorAsync(operatorCode, ct);
        if (op is null) throw new MetroMapException("STATION_NOT_FOUND", StatusCodes.Status404NotFound, "Station was not found.");
        return (await LoadStationsAsync(op.Value.Id, null, null, stationId, false, ct)).FirstOrDefault()
            ?? throw new MetroMapException("STATION_NOT_FOUND", StatusCodes.Status404NotFound, "Station was not found.");
    }

    public async Task<MetroLineDetailResponse> GetLineAsync(Guid lineId, string? operatorCode, CancellationToken ct)
    {
        var op = await ResolveOperatorAsync(operatorCode, ct);
        if (op is null) throw new MetroMapException("LINE_NOT_FOUND", StatusCodes.Status404NotFound, "Line was not found.");
        var line = (await LoadLinesAsync(op.Value.Id, ct)).FirstOrDefault(l => l.Id == lineId)
            ?? throw new MetroMapException("LINE_NOT_FOUND", StatusCodes.Status404NotFound, "Line was not found.");
        var geometries = (await LoadGeometriesAsync(op.Value.Id, ct)).Where(g => g.LineId == lineId).ToArray();
        return new(line with { HasGeometry = geometries.Length > 0 }, geometries);
    }

    public async Task<MetroLineStationsResponse> GetLineStationsAsync(Guid lineId, string? operatorCode, CancellationToken ct)
    {
        var op = await ResolveOperatorAsync(operatorCode, ct);
        if (op is null) throw new MetroMapException("LINE_NOT_FOUND", StatusCodes.Status404NotFound, "Line was not found.");
        var line = (await LoadLinesAsync(op.Value.Id, ct)).FirstOrDefault(l => l.Id == lineId)
            ?? throw new MetroMapException("LINE_NOT_FOUND", StatusCodes.Status404NotFound, "Line was not found.");
        return new(line.Id, line.Code, line.Name, line.Stops);
    }

    private async Task<(Guid Id, string Code)?> ResolveOperatorAsync(string? operatorCode, CancellationToken ct)
    {
        if (!string.IsNullOrWhiteSpace(operatorCode))
        {
            var code = operatorCode.Trim();
            var matched = await db.Operators.AsNoTracking().Where(o => o.Code == code && o.Status == "ACTIVE")
                .Select(o => new ValueTuple<Guid, string>(o.Id, o.Code)).SingleOrDefaultAsync(ct);
            if (matched == default) return null;
            operatorContext.CurrentOperatorId = matched.Item1;
            return (matched.Item1, matched.Item2);
        }
        if (operatorContext.CurrentOperatorId is { } id && id != Guid.Empty)
        {
            var current = await db.Operators.AsNoTracking().Where(o => o.Id == id && o.Status == "ACTIVE")
                .Select(o => new ValueTuple<Guid, string>(o.Id, o.Code)).SingleOrDefaultAsync(ct);
            if (current != default) { operatorContext.CurrentOperatorId = current.Item1; return (current.Item1, current.Item2); }
        }
        var fallback = await db.Operators.AsNoTracking().Where(o => o.Status == "ACTIVE")
            .OrderBy(o => o.CreatedAt).ThenBy(o => o.Id)
            .Select(o => new ValueTuple<Guid, string>(o.Id, o.Code)).FirstOrDefaultAsync(ct);
        if (fallback == default) return null;
        operatorContext.CurrentOperatorId = fallback.Item1;
        return (fallback.Item1, fallback.Item2);
    }

    private Task<long> RevisionAsync(Guid op, CancellationToken ct) => db.Database.SqlQuery<long>($"""
        SELECT COALESCE((SELECT revision FROM metro.operation_revisions WHERE operator_id={op}),0) AS "Value"
        """).SingleAsync(ct);

    private async Task<List<MetroMapStation>> LoadStationsAsync(
        Guid opId, Guid? lineId, string? search, Guid? stationId, bool activeOnly, CancellationToken ct)
    {
        var links = await db.LineStations.AsNoTracking().Include(ls => ls.Line).ToListAsync(ct);
        var interchanges = links.GroupBy(x => x.StationId)
            .Where(g => g.Select(x => x.LineId).Distinct().Count() > 1).Select(g => g.Key).ToHashSet();
        var memberships = links.GroupBy(x => x.StationId).ToDictionary(g => g.Key, g => g
            .OrderBy(x => x.Line.Code).ThenBy(x => x.Direction).ThenBy(x => x.SequenceNo)
            .Select(x => new MetroStationLineMembership(x.LineId, x.Line.Code, x.Line.Name, x.Direction, x.SequenceNo)).ToArray());

        var query = db.Stations.AsNoTracking();
        if (activeOnly) query = query.Where(s => s.Status == "ACTIVE");
        if (stationId.HasValue) query = query.Where(s => s.Id == stationId.Value);
        var stations = await query.OrderBy(s => s.Code).ThenBy(s => s.Name).ToListAsync(ct);
        if (lineId.HasValue)
        {
            var onLine = links.Where(x => x.LineId == lineId.Value).Select(x => x.StationId).ToHashSet();
            stations = stations.Where(s => onLine.Contains(s.Id)).ToList();
        }
        if (!string.IsNullOrEmpty(search))
            stations = stations.Where(s => s.Name.Contains(search, StringComparison.OrdinalIgnoreCase)
                || s.Code.Contains(search, StringComparison.OrdinalIgnoreCase)).ToList();

        return stations.Select(s => new MetroMapStation(s.Id, s.Code, s.Name, s.Latitude, s.Longitude,
            s.StationType, s.Status, interchanges.Contains(s.Id)
                || s.StationType.Equals("INTERCHANGE", StringComparison.OrdinalIgnoreCase),
            memberships.GetValueOrDefault(s.Id) ?? [])).ToList();
    }

    private async Task<MetroMapLine[]> LoadLinesAsync(Guid opId, CancellationToken ct)
    {
        var lines = await db.Lines.AsNoTracking().OrderBy(l => l.Code).ThenBy(l => l.Name).ToListAsync(ct);
        var links = await db.LineStations.AsNoTracking().Include(ls => ls.Station).ToListAsync(ct);
        var interchanges = links.GroupBy(x => x.StationId)
            .Where(g => g.Select(x => x.LineId).Distinct().Count() > 1).Select(g => g.Key).ToHashSet();
        var byLine = links.GroupBy(x => x.LineId).ToDictionary(g => g.Key, g => g
            .OrderBy(x => x.Direction).ThenBy(x => x.SequenceNo).ToArray());
        return lines.Select(l =>
        {
            var stops = byLine.GetValueOrDefault(l.Id) ?? [];
            return new MetroMapLine(l.Id, l.Code, l.Name, l.Color, l.Status,
                stops.Select(x => new MetroMapLineStop(x.StationId, x.Station.Code, x.Station.Name,
                    x.Direction, x.SequenceNo, interchanges.Contains(x.StationId))).ToArray(), false);
        }).ToArray();
    }

    private async Task<MetroMapGeometry[]> LoadGeometriesAsync(Guid opId, CancellationToken ct)
    {
        var rows = await db.Database.SqlQuery<GeometryRow>($"""
            SELECT line_id AS "LineId", direction AS "Direction", geometry::text AS "Geometry",
                   source AS "Source", updated_at AS "UpdatedAt"
            FROM metro.line_geometries WHERE operator_id={opId} ORDER BY line_id, direction
            """).ToListAsync(ct);
        return rows.Select(r =>
        {
            using var doc = JsonDocument.Parse(r.Geometry);
            var points = MetroMapGeometryRules.ParseLineString(doc.RootElement);
            return new MetroMapGeometry(r.LineId, r.Direction, "LineString", points, r.Source, r.UpdatedAt);
        }).ToArray();
    }

    private sealed record GeometryRow(Guid LineId, short Direction, string Geometry, string Source, DateTime UpdatedAt);
}
