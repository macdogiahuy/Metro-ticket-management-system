using System.Text.Json;
using Metro.Application.Abstractions.Metro;
using Metro.Application.Metro;

namespace Metro.UnitTests.Map;

public sealed class MetroMapGeometryRulesTests
{
    private static JsonElement Geometry(params double[][] points) => JsonDocument.Parse(
        JsonSerializer.Serialize(new { type = "LineString", coordinates = points })).RootElement.Clone();

    [Fact]
    public void Valid_line_string_is_parsed_as_lng_lat_pairs()
    {
        var points = MetroMapGeometryRules.ParseLineString(Geometry([105.8, 21.0], [106.0, 21.1]));
        Assert.Equal(2, points.Length);
        Assert.Equal(105.8, points[0][0]);
        Assert.Equal(21.0, points[0][1]);
    }

    [Fact]
    public void Rejects_wrong_type_too_few_points_and_out_of_range_coordinates()
    {
        Assert.Throws<MetroMapException>(() => MetroMapGeometryRules.ParseLineString(
            JsonDocument.Parse("""{"type":"Point","coordinates":[105.8,21.0]}""").RootElement));
        Assert.Throws<MetroMapException>(() => MetroMapGeometryRules.ParseLineString(Geometry([105.8, 21.0])));
        Assert.Throws<MetroMapException>(() => MetroMapGeometryRules.ParseLineString(Geometry([181, 21.0], [106, 21.1])));
        Assert.Throws<MetroMapException>(() => MetroMapGeometryRules.ParseLineString(Geometry([105.8, 91], [106, 21.1])));
        Assert.Throws<MetroMapException>(() => MetroMapGeometryRules.ParseLineString(Geometry([105.8], [106, 21.1])));
    }

    [Fact]
    public void Color_source_and_query_are_validated()
    {
        Assert.Equal("#AABBCC", MetroMapGeometryRules.ValidateColor("#aabbcc"));
        Assert.Throws<MetroMapException>(() => MetroMapGeometryRules.ValidateColor("red"));
        Assert.Equal("VERIFIED_IMPORT", MetroMapGeometryRules.ValidateSource("verified_import"));
        Assert.Throws<MetroMapException>(() => MetroMapGeometryRules.ValidateSource("guess"));
        Assert.Equal("Cát Linh", MetroMapGeometryRules.NormalizeQuery("  Cát Linh "));
        Assert.Throws<MetroMapException>(() => MetroMapGeometryRules.NormalizeQuery(new string('x', 81)));
    }
}
