using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Metro.Application.Abstractions.Metro;

namespace Metro.Application.Metro;

/// <summary>Validates the only geometry format we accept: a GeoJSON LineString with
/// [longitude, latitude] pairs. No geometry is ever generated from station order.</summary>
public static partial class MetroMapGeometryRules
{
    private const int MaxPoints = 5000;

    [GeneratedRegex(@"^#[0-9A-Fa-f]{6}$", RegexOptions.Compiled)]
    private static partial Regex HexColor();

    public static string ValidateColor(string? color)
    {
        var value = (color ?? string.Empty).Trim();
        if (!HexColor().IsMatch(value))
            throw new MetroMapException("INVALID_LINE_COLOR", 400,
                "Line color must be a #RRGGBB hex value.");
        return value.ToUpperInvariant();
    }

    public static double[][] ParseLineString(JsonElement geometry)
    {
        if (geometry.ValueKind != JsonValueKind.Object ||
            !geometry.TryGetProperty("type", out var type) ||
            type.ValueKind != JsonValueKind.String ||
            !string.Equals(type.GetString(), "LineString", StringComparison.Ordinal) ||
            !geometry.TryGetProperty("coordinates", out var coordinates) ||
            coordinates.ValueKind != JsonValueKind.Array ||
            coordinates.GetArrayLength() < 2 || coordinates.GetArrayLength() > MaxPoints)
            throw new MetroMapException("INVALID_GEOMETRY", 400,
                "Geometry must be a GeoJSON LineString with 2..5000 coordinate pairs.");

        var points = new List<double[]>(coordinates.GetArrayLength());
        foreach (var point in coordinates.EnumerateArray())
        {
            if (point.ValueKind != JsonValueKind.Array || point.GetArrayLength() != 2 ||
                point[0].ValueKind != JsonValueKind.Number || point[1].ValueKind != JsonValueKind.Number ||
                !point[0].TryGetDouble(out var lng) || !point[1].TryGetDouble(out var lat) ||
                double.IsNaN(lng) || double.IsNaN(lat) || double.IsInfinity(lng) || double.IsInfinity(lat) ||
                lng is < -180 or > 180 || lat is < -90 or > 90)
                throw new MetroMapException("INVALID_GEOMETRY", 400,
                    "Every coordinate must be a [longitude, latitude] pair within valid ranges.");
            points.Add([lng, lat]);
        }
        return [.. points];
    }

    public static string ValidateSource(string? source)
    {
        var value = (source ?? string.Empty).Trim().ToUpperInvariant();
        if (value is not ("VERIFIED_IMPORT" or "MANUAL_VALIDATED"))
            throw new MetroMapException("INVALID_GEOMETRY_SOURCE", 400,
                "Geometry source must be VERIFIED_IMPORT or MANUAL_VALIDATED.");
        return value;
    }

    public static string NormalizeQuery(string? query, int maxLength = 80)
    {
        var value = (query ?? string.Empty).Trim();
        if (value.Length > maxLength)
            throw new MetroMapException("INVALID_SEARCH_QUERY", 400,
                $"Search query must not exceed {maxLength} characters.");
        return value;
    }
}
