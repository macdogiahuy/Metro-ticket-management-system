using System.Text.Json;

namespace Metro.Application.Abstractions.Metro;

/// <summary>Metro-owned map contract. Never leaks VietMap response shapes.</summary>
public sealed record MetroMapResponse(
    string OperatorCode,
    DateTime DataAsOf,
    IReadOnlyList<MetroMapStation> Stations,
    IReadOnlyList<MetroMapLine> Lines,
    IReadOnlyList<MetroMapGeometry> Geometries,
    int StationsWithoutCoordinates);

public sealed record MetroMapStation(
    Guid Id, string Code, string Name, decimal? Latitude, decimal? Longitude,
    string StationType, string Status, bool IsInterchange,
    IReadOnlyList<MetroStationLineMembership> Lines);

public sealed record MetroStationLineMembership(
    Guid LineId, string LineCode, string LineName, short Direction, short SequenceNo);

public sealed record MetroMapLine(
    Guid Id, string Code, string Name, string? Color, string Status,
    IReadOnlyList<MetroMapLineStop> Stops, bool HasGeometry);

public sealed record MetroMapLineStop(
    Guid StationId, string StationCode, string StationName,
    short Direction, short SequenceNo, bool IsInterchange);

/// <summary>GeoJSON-compatible LineString: [longitude, latitude] pairs.</summary>
public sealed record MetroMapGeometry(
    Guid LineId, short Direction, string Type,
    IReadOnlyList<double[]> Coordinates, string Source, DateTime UpdatedAt);

public sealed record MetroStationSearchResponse(
    string Query, int Total, IReadOnlyList<MetroMapStation> Items);

public sealed record MetroLineDetailResponse(
    MetroMapLine Line, IReadOnlyList<MetroMapGeometry> Geometries);

public sealed record MetroLineStationsResponse(
    Guid LineId, string LineCode, string LineName, IReadOnlyList<MetroMapLineStop> Stations);

public sealed record UpsertLineGeometryRequest(
    short Direction, JsonElement Geometry, string Source, string? Notes, string Reason);

public sealed record UpdateLineColorRequest(string Color, string Reason);

public interface IMetroMapService
{
    Task<MetroMapResponse> GetOverviewAsync(string? operatorCode, CancellationToken ct);
    Task<MetroStationSearchResponse> SearchStationsAsync(string? query, Guid? lineId, string? operatorCode, CancellationToken ct);
    Task<MetroMapStation> GetStationAsync(Guid stationId, string? operatorCode, CancellationToken ct);
    Task<MetroLineDetailResponse> GetLineAsync(Guid lineId, string? operatorCode, CancellationToken ct);
    Task<MetroLineStationsResponse> GetLineStationsAsync(Guid lineId, string? operatorCode, CancellationToken ct);
}

public interface IMetroMapAdminService
{
    Task<MetroMapGeometry> UpsertGeometryAsync(Guid lineId, UpsertLineGeometryRequest request, string adminUserId, CancellationToken ct);
    Task<MetroMapLine> UpdateColorAsync(Guid lineId, UpdateLineColorRequest request, string adminUserId, CancellationToken ct);
}

public sealed class MetroMapException(string code, int status, string message) : Exception(message)
{
    public string Code { get; } = code;
    public int Status { get; } = status;
}
