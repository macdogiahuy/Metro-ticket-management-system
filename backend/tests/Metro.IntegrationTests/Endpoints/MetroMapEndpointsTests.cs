using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Metro.Application.Abstractions.Metro;
using Metro.Application.Abstractions.MultiTenancy;
using Metro.Domain.Entities.Identity;
using Metro.Domain.Entities.Network;
using Metro.Infrastructure.Persistence.Context;
using Metro.IntegrationTests.Infrastructure;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace Metro.IntegrationTests.Endpoints;

[Collection(DatabaseIntegrationCollection.Name)]
public sealed class MetroMapEndpointsTests(MetroWebApplicationFactory factory)
{
    [PostgreSqlFact]
    [Trait("Category", "PostgreSQL")]
    public async Task Map_overview_returns_metro_owned_stations_lines_and_verified_geometry()
    {
        var seed = await SeedAsync();
        using var client = factory.CreateClient();

        var response = await client.GetAsync($"/api/v1/metro/map?operatorCode={seed.Code}");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var root = doc.RootElement;
        Assert.Equal(seed.Code, root.GetProperty("operatorCode").GetString());

        var stations = root.GetProperty("stations").EnumerateArray().ToArray();
        Assert.Equal(3, stations.Length); // active stations only
        Assert.Equal(1, root.GetProperty("stationsWithoutCoordinates").GetInt32());
        var first = stations.Single(s => s.GetProperty("code").GetString() == "MAP-S1");
        Assert.Equal(21.0m, first.GetProperty("latitude").GetDecimal());
        Assert.False(first.GetProperty("isInterchange").GetBoolean());
        Assert.NotEmpty(first.GetProperty("lines").EnumerateArray().ToArray());
        var interchange = stations.Single(s => s.GetProperty("code").GetString() == "MAP-S2");
        Assert.True(interchange.GetProperty("isInterchange").GetBoolean());

        var lines = root.GetProperty("lines").EnumerateArray().ToArray();
        Assert.Equal(2, lines.Length);
        Assert.Contains(lines, l => l.GetProperty("color").GetString() == "#112233");
        Assert.True(lines.Single(l => l.GetProperty("code").GetString() == "MAP-L1").GetProperty("hasGeometry").GetBoolean());
        Assert.False(lines.Single(l => l.GetProperty("code").GetString() == "MAP-L2").GetProperty("hasGeometry").GetBoolean());

        var geometries = root.GetProperty("geometries").EnumerateArray().ToArray();
        var geometry = Assert.Single(geometries);
        Assert.Equal("LineString", geometry.GetProperty("type").GetString());
        Assert.Equal("VERIFIED_IMPORT", geometry.GetProperty("source").GetString());
        var points = geometry.GetProperty("coordinates").EnumerateArray().ToArray();
        Assert.Equal(2, points.Length);
        Assert.Equal(105.8, points[0][0].GetDouble());
    }

    [PostgreSqlFact]
    [Trait("Category", "PostgreSQL")]
    public async Task Station_search_and_detail_handle_partial_keys_filters_and_invalid_ids()
    {
        var seed = await SeedAsync();
        using var client = factory.CreateClient();

        var found = await client.GetAsync($"/api/v1/metro/stations/search?q=cat%20linh&operatorCode={seed.Code}");
        Assert.Equal(HttpStatusCode.OK, found.StatusCode);
        using var doc = JsonDocument.Parse(await found.Content.ReadAsStringAsync());
        Assert.Equal(1, doc.RootElement.GetProperty("total").GetInt32());

        var byCode = await client.GetAsync($"/api/v1/metro/stations/search?q=MAP-S2&operatorCode={seed.Code}");
        Assert.Equal(HttpStatusCode.OK, byCode.StatusCode);
        using var codeDoc = JsonDocument.Parse(await byCode.Content.ReadAsStringAsync());
        Assert.Equal(1, codeDoc.RootElement.GetProperty("total").GetInt32());

        var filtered = await client.GetAsync($"/api/v1/metro/stations/search?q=MAP-S&lineId={seed.Line2}&operatorCode={seed.Code}");
        using var filterDoc = JsonDocument.Parse(await filtered.Content.ReadAsStringAsync());
        Assert.Equal(2, filterDoc.RootElement.GetProperty("total").GetInt32());

        var empty = await client.GetAsync($"/api/v1/metro/stations/search?operatorCode={seed.Code}");
        using var emptyDoc = JsonDocument.Parse(await empty.Content.ReadAsStringAsync());
        Assert.Equal(0, emptyDoc.RootElement.GetProperty("total").GetInt32());

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/v1/metro/stations/{seed.S1}?operatorCode={seed.Code}")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync($"/api/v1/metro/stations/{Guid.Empty}?operatorCode={seed.Code}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/v1/metro/stations/{Guid.NewGuid()}?operatorCode={seed.Code}")).StatusCode);

        var line = await client.GetAsync($"/api/v1/metro/lines/{seed.Line1}?operatorCode={seed.Code}");
        Assert.Equal(HttpStatusCode.OK, line.StatusCode);
        using var lineDoc = JsonDocument.Parse(await line.Content.ReadAsStringAsync());
        Assert.Equal(2, lineDoc.RootElement.GetProperty("line").GetProperty("stops").GetArrayLength());
        Assert.Single(lineDoc.RootElement.GetProperty("geometries").EnumerateArray().ToArray());
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/v1/metro/lines/{Guid.NewGuid()}?operatorCode={seed.Code}")).StatusCode);

        var stops = await client.GetAsync($"/api/v1/metro/lines/{seed.Line1}/stations?operatorCode={seed.Code}");
        using var stopDoc = JsonDocument.Parse(await stops.Content.ReadAsStringAsync());
        var items = stopDoc.RootElement.GetProperty("stations").EnumerateArray().ToArray();
        Assert.Equal("MAP-S1", items[0].GetProperty("stationCode").GetString());
        Assert.Equal("MAP-S2", items[1].GetProperty("stationCode").GetString());
    }

    [PostgreSqlFact]
    [Trait("Category", "PostgreSQL")]
    public async Task Admin_geometry_and_color_writes_are_validated_audited_and_idempotent()
    {
        var seed = await SeedAsync();
        using var anonymous = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PutAsJsonAsync(
            $"/api/v1/admin/metro/lines/{seed.Line1}/geometry", GeometryBody())).StatusCode);

        using var passenger = factory.CreateClient();
        passenger.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", await LoginAsync(passenger, seed.Passenger));
        Assert.Equal(HttpStatusCode.Forbidden, (await passenger.PutAsJsonAsync(
            $"/api/v1/admin/metro/lines/{seed.Line1}/geometry", GeometryBody())).StatusCode);

        using var admin = factory.CreateClient();
        admin.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", await LoginAsync(admin, seed.Admin));

        var invalid = await SendWithKeyAsync(admin, HttpMethod.Put,
            $"/api/v1/admin/metro/lines/{seed.Line1}/geometry", new
            {
                direction = (short)0,
                geometry = new { type = "Point", coordinates = new[] { 105.8, 21.0 } },
                source = "VERIFIED_IMPORT", notes = (string?)null, reason = "Bad geometry"
            }, $"bad-{seed.Suffix}");
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);

        var body = GeometryBody();
        var first = await SendWithKeyAsync(admin, HttpMethod.Put,
            $"/api/v1/admin/metro/lines/{seed.Line1}/geometry", body, $"geo-{seed.Suffix}");
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        var replay = await SendWithKeyAsync(admin, HttpMethod.Put,
            $"/api/v1/admin/metro/lines/{seed.Line1}/geometry", body, $"geo-{seed.Suffix}");
        Assert.Equal("true", replay.Headers.GetValues("X-Idempotency-Replayed").Single());

        var color = await SendWithKeyAsync(admin, HttpMethod.Put,
            $"/api/v1/admin/metro/lines/{seed.Line1}/color",
            new { color = "#ABCDEF", reason = "Line colour" }, $"color-{seed.Suffix}");
        Assert.Equal(HttpStatusCode.OK, color.StatusCode);
        using var colorDoc = JsonDocument.Parse(await color.Content.ReadAsStringAsync());
        Assert.Equal("#ABCDEF", colorDoc.RootElement.GetProperty("color").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, (await SendWithKeyAsync(admin, HttpMethod.Put,
            $"/api/v1/admin/metro/lines/{seed.Line1}/color", new { color = "red", reason = "Bad" }, $"badcolor-{seed.Suffix}")).StatusCode);

        await using var scope = factory.Services.CreateAsyncScope();
        scope.ServiceProvider.GetRequiredService<IOperatorContext>().CurrentOperatorId = seed.OperatorId;
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        Assert.True(await db.AuditLogs.IgnoreQueryFilters().AnyAsync(a =>
            a.Action == "UPSERT_LINE_GEOMETRY" && a.EntityId == $"{seed.Line1}:0"));
        Assert.True(await db.AuditLogs.IgnoreQueryFilters().AnyAsync(a =>
            a.Action == "UPDATE_LINE_COLOR" && a.EntityId == seed.Line1.ToString()));
        var logs = string.Join(Environment.NewLine, factory.TestLogs.Messages);
        Assert.DoesNotContain(seed.Admin.Email, logs, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(seed.Admin.Password, logs, StringComparison.Ordinal);
    }

    private static object GeometryBody() => new
    {
        direction = (short)0,
        geometry = new { type = "LineString", coordinates = new[] { new[] { 105.8, 21.0 }, new[] { 106.0, 21.1 } } },
        source = "MANUAL_VALIDATED", notes = "Synthetic test geometry", reason = "Map test"
    };

    private static async Task<HttpResponseMessage> SendWithKeyAsync(HttpClient client, HttpMethod method, string url, object body, string key)
    {
        using var request = new HttpRequestMessage(method, url) { Content = JsonContent.Create(body) };
        request.Headers.Add("Idempotency-Key", key);
        return await client.SendAsync(request);
    }

    private static async Task<string> LoginAsync(HttpClient client, Actor creds)
    {
        var response = await client.PostAsJsonAsync("/api/v1/auth/login", new { email = creds.Email, password = creds.Password });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return doc.RootElement.GetProperty("accessToken").GetString()!;
    }

    private static async Task<object?> Sql(string sql, params (string Name, object? Value)[] parameters)
    {
        await using var connection = new NpgsqlConnection(PostgreSqlTestConfiguration.LoadRequired().ConnectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        foreach (var (name, value) in parameters) command.Parameters.AddWithValue(name, value ?? DBNull.Value);
        var result = await command.ExecuteScalarAsync();
        return result is DBNull ? null : result;
    }

    private async Task<Seed> SeedAsync()
    {
        var suffix = Guid.NewGuid().ToString("N")[..10].ToUpperInvariant();
        var code = $"MAP-{suffix}";
        var op = Guid.NewGuid();
        var line1 = Guid.NewGuid();
        var line2 = Guid.NewGuid();
        var s1 = Guid.NewGuid();
        var s2 = Guid.NewGuid();
        var s3 = Guid.NewGuid();

        await using var scope = factory.Services.CreateAsyncScope();
        scope.ServiceProvider.GetRequiredService<IOperatorContext>().CurrentOperatorId = op;
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<IdentityUser>>();
        var roles = scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole>>();

        db.Operators.Add(new Operator { Id = op, Code = code, Name = "Map test", Status = "ACTIVE" });
        await db.SaveChangesAsync();
        var passenger = await CreateUserAsync(users, roles, db, op, "Passenger", "PASSENGER", $"mapp-{suffix}");
        var admin = await CreateUserAsync(users, roles, db, op, "Admin", "ADMIN", $"mapa-{suffix}");

        db.Lines.AddRange(
            new Line { Id = line1, OperatorId = op, Code = "MAP-L1", Name = "Line 1", Status = "ACTIVE", Color = "#112233" },
            new Line { Id = line2, OperatorId = op, Code = "MAP-L2", Name = "Line 2", Status = "ACTIVE" });
        db.Stations.AddRange(
            new Station { Id = s1, OperatorId = op, Code = "MAP-S1", Name = "Cat Linh", Status = "ACTIVE", Latitude = 21.0m, Longitude = 105.8m },
            new Station { Id = s2, OperatorId = op, Code = "MAP-S2", Name = "La Thanh", Status = "ACTIVE", StationType = "INTERCHANGE", Latitude = 21.1m, Longitude = 106.0m },
            new Station { Id = s3, OperatorId = op, Code = "MAP-S3", Name = "Thai Ha", Status = "ACTIVE", Latitude = null, Longitude = null },
            new Station { Id = Guid.NewGuid(), OperatorId = op, Code = "MAP-S4", Name = "Closed station", Status = "CLOSED", Latitude = 21.2m, Longitude = 106.1m });
        db.LineStations.AddRange(
            new LineStation { OperatorId = op, LineId = line1, StationId = s1, Direction = 0, SequenceNo = 1 },
            new LineStation { OperatorId = op, LineId = line1, StationId = s2, Direction = 0, SequenceNo = 2 },
            new LineStation { OperatorId = op, LineId = line2, StationId = s2, Direction = 0, SequenceNo = 1 },
            new LineStation { OperatorId = op, LineId = line2, StationId = s3, Direction = 0, SequenceNo = 2 });
        await db.SaveChangesAsync();

        // One verified geometry row (synthetic, clearly marked) for L1.
        await Sql("""
            INSERT INTO metro.line_geometries(operator_id,line_id,direction,geometry,source,notes)
            VALUES(@op,@line,0,'{"type":"LineString","coordinates":[[105.8,21.0],[106.0,21.1]]}'::jsonb,
                   'VERIFIED_IMPORT','Synthetic test geometry')
            """, ("op", op), ("line", line1));
        return new(suffix, code, op, line1, line2, s1, passenger, admin);
    }

    private static async Task<Actor> CreateUserAsync(
        UserManager<IdentityUser> users, RoleManager<IdentityRole> roles, ApplicationDbContext db,
        Guid opId, string role, string accountType, string prefix)
    {
        var id = Guid.NewGuid().ToString("N");
        var email = $"{prefix}@example.invalid";
        var password = $"Metro!{Guid.NewGuid():N}Aa1";
        var user = new IdentityUser { Id = id, UserName = email, Email = email, EmailConfirmed = true };
        Assert.True((await users.CreateAsync(user, password)).Succeeded);
        if (!await roles.RoleExistsAsync(role)) Assert.True((await roles.CreateAsync(new IdentityRole(role))).Succeeded);
        Assert.True((await users.AddToRoleAsync(user, role)).Succeeded);
        db.OperatorAccounts.Add(new OperatorAccount { OperatorId = opId, UserId = id, AccountType = accountType, Status = "ACTIVE", MfaRequired = role != "Passenger" });
        return new(id, email, password);
    }

    private sealed record Actor(string Id, string Email, string Password);
    private sealed record Seed(string Suffix, string Code, Guid OperatorId, Guid Line1, Guid Line2, Guid S1, Actor Passenger, Actor Admin);
}
