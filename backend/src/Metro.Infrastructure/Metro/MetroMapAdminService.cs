using System.Text.Json;
using Metro.Application.Abstractions.Catalog;
using Metro.Application.Abstractions.Metro;
using Metro.Application.Abstractions.MultiTenancy;
using Metro.Application.Metro;
using Metro.Domain.Entities.Identity;
using Metro.Infrastructure.Network;
using Metro.Infrastructure.Persistence.Context;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;

namespace Metro.Infrastructure.MapIntegration;

/// <summary>Admin writes for verified railway geometry and line display colour.
/// All writes are audited and bump the catalog revision via a DB trigger.</summary>
public sealed class MetroMapAdminService(
    ApplicationDbContext db,
    IOperatorContext operatorContext,
    ICatalogCache catalogCache) : IMetroMapAdminService
{
    public async Task<MetroMapGeometry> UpsertGeometryAsync(
        Guid lineId, UpsertLineGeometryRequest request, string adminUserId, CancellationToken ct)
    {
        var opId = await NetworkAdminHelper.ResolveAdminOperatorAsync(db, operatorContext, adminUserId, ct);
        var line = await db.Lines.AsNoTracking().SingleOrDefaultAsync(l => l.Id == lineId, ct)
            ?? throw new MetroMapException("LINE_NOT_FOUND", StatusCodes.Status404NotFound, "Line was not found.");
        if (request.Direction is not (0 or 1))
            throw new MetroMapException("INVALID_GEOMETRY_DIRECTION", StatusCodes.Status400BadRequest, "Direction must be 0 or 1.");
        var points = MetroMapGeometryRules.ParseLineString(request.Geometry);
        var source = MetroMapGeometryRules.ValidateSource(request.Source);
        var reason = RequireReason(request.Reason);
        var now = DateTime.UtcNow;

        await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO metro.line_geometries (operator_id, line_id, direction, geometry, source, notes, updated_by_user_id, updated_at)
                VALUES ({opId}, {lineId}, {request.Direction}, {JsonSerializer.Serialize(new { type = "LineString", coordinates = points })}::jsonb,
                        {source}, {request.Notes?.Trim()}, {adminUserId}, {now})
                ON CONFLICT (operator_id, line_id, direction) DO UPDATE SET
                    geometry = EXCLUDED.geometry, source = EXCLUDED.source, notes = EXCLUDED.notes,
                    updated_by_user_id = EXCLUDED.updated_by_user_id, updated_at = EXCLUDED.updated_at
                """, ct);
            db.AuditLogs.Add(new AuditLog
            {
                OperatorId = opId, ActorUserId = adminUserId, Action = "UPSERT_LINE_GEOMETRY",
                EntityType = "LINE_GEOMETRY", EntityId = $"{lineId}:{request.Direction}",
                ChangedFields = ["geometry", "source", "notes"], Reason = reason, Outcome = "SUCCEEDED",
                OccurredAt = now,
            });
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        });
        await catalogCache.InvalidateOperatorAsync(opId, ct);
        return new(lineId, request.Direction, "LineString", points, source, now);
    }

    public async Task<MetroMapLine> UpdateColorAsync(
        Guid lineId, UpdateLineColorRequest request, string adminUserId, CancellationToken ct)
    {
        await NetworkAdminHelper.ResolveAdminOperatorAsync(db, operatorContext, adminUserId, ct);
        var line = await db.Lines.SingleOrDefaultAsync(l => l.Id == lineId, ct)
            ?? throw new MetroMapException("LINE_NOT_FOUND", StatusCodes.Status404NotFound, "Line was not found.");
        var color = MetroMapGeometryRules.ValidateColor(request.Color);
        var reason = RequireReason(request.Reason);
        var before = line.Color;
        line.Color = color;
        line.UpdatedByUserId = adminUserId;
        line.UpdatedAt = DateTime.UtcNow;
        db.AuditLogs.Add(new AuditLog
        {
            OperatorId = line.OperatorId, ActorUserId = adminUserId, Action = "UPDATE_LINE_COLOR",
            EntityType = "LINE", EntityId = lineId.ToString(), ChangedFields = ["color"],
            Reason = reason, Outcome = "SUCCEEDED", OccurredAt = DateTime.UtcNow,
        });
        await db.SaveChangesAsync(ct);
        await catalogCache.InvalidateOperatorAsync(line.OperatorId, ct);
        var stops = await db.LineStations.AsNoTracking().Where(x => x.LineId == lineId)
            .OrderBy(x => x.Direction).ThenBy(x => x.SequenceNo).ToListAsync(ct);
        return new(line.Id, line.Code, line.Name, color, line.Status,
            stops.Select(x => new MetroMapLineStop(x.StationId, string.Empty, string.Empty,
                x.Direction, x.SequenceNo, false)).ToArray(), false);
    }

    private static string RequireReason(string? reason)
    {
        var value = (reason ?? string.Empty).Trim();
        if (value.Length is 0 or > 1000)
            throw new MetroMapException("REASON_REQUIRED", StatusCodes.Status400BadRequest, "A reason (max 1000 chars) is required.");
        return value;
    }
}
