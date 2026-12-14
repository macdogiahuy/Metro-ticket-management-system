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

    [PostgreSqlFact]
    [Trait("Category", "PostgreSQL")]
    public async Task Station_reference_returns_published_content_and_empty_collections_without_leaks()
    {
        var seed = await SeedAsync();
        await SeedReferenceAsync(seed);
        using var client = factory.CreateClient();

        var response = await client.GetAsync($"/api/v1/metro/stations/{seed.S1}/reference?operatorCode={seed.Code}");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var root = doc.RootElement;
        Assert.Equal(seed.Code, root.GetProperty("operatorCode").GetString());
        Assert.Equal("MAP-S1", root.GetProperty("stationCode").GetString());
        Assert.Equal("Cat Linh", root.GetProperty("stationName").GetString());

        var amenities = root.GetProperty("amenities").EnumerateArray().ToArray();
        Assert.Equal(2, amenities.Length);
        Assert.Equal("ELEV", amenities[0].GetProperty("code").GetString());
        Assert.Equal("Thang máy", amenities[0].GetProperty("name").GetString());
        Assert.True(amenities[0].GetProperty("isAvailable").GetBoolean());
        Assert.False(amenities[1].GetProperty("isAvailable").GetBoolean());
        Assert.Equal("Đang bảo trì", amenities[1].GetProperty("note").GetString());

        var exits = root.GetProperty("exits").EnumerateArray().ToArray();
        Assert.Equal(2, exits.Length);
        Assert.Equal("A", exits[0].GetProperty("exitCode").GetString());
        Assert.Equal("Giảng Võ", exits[0].GetProperty("name").GetString());
        Assert.Equal("B", exits[1].GetProperty("exitCode").GetString());

        var images = root.GetProperty("images").EnumerateArray().ToArray();
        Assert.Equal(2, images.Length);
        Assert.Equal("https://example.invalid/main.jpg", images[0].GetProperty("url").GetString());
        Assert.Equal("Sảnh chính", images[0].GetProperty("altText").GetString());

        var busRoutes = root.GetProperty("busRoutes").EnumerateArray().ToArray();
        var bus = Assert.Single(busRoutes);
        Assert.Equal("B01", bus.GetProperty("code").GetString());
        Assert.Equal("Bến xe Giáp Bát", bus.GetProperty("name").GetString());
        Assert.Equal("Hướng Giáp Bát", bus.GetProperty("directionNote").GetString());

        var pois = root.GetProperty("pois").EnumerateArray().ToArray();
        var poi = Assert.Single(pois);
        Assert.Equal($"ho-hoang-cau-{seed.Suffix.ToLowerInvariant()}", poi.GetProperty("slug").GetString());
        Assert.Equal("park", poi.GetProperty("categoryCode").GetString());
        Assert.Equal("Công viên", poi.GetProperty("categoryName").GetString());
        var hours = poi.GetProperty("openingHours").EnumerateArray().Select(x => x.GetString()).ToArray();
        Assert.Single(hours);
        Assert.Equal("06:00-22:00", hours[0]);

        var empty = await client.GetAsync($"/api/v1/metro/stations/{seed.S3}/reference?operatorCode={seed.Code}");
        Assert.Equal(HttpStatusCode.OK, empty.StatusCode);
        using var emptyDoc = JsonDocument.Parse(await empty.Content.ReadAsStringAsync());
        foreach (var name in new[] { "amenities", "exits", "images", "busRoutes", "pois" })
            Assert.Equal(0, emptyDoc.RootElement.GetProperty(name).GetArrayLength());

        // Reference rows bump operation_revisions, so the cached response is rebuilt.
        await Sql("""
            INSERT INTO metro.station_images(operator_id,station_id,url,alt_text,sort_order)
            VALUES(@op,@station,'https://example.invalid/extra.jpg','Lối ra',2)
            """, ("op", seed.OperatorId), ("station", seed.S1));
        var refreshed = await client.GetAsync($"/api/v1/metro/stations/{seed.S1}/reference?operatorCode={seed.Code}");
        using var refreshedDoc = JsonDocument.Parse(await refreshed.Content.ReadAsStringAsync());
        Assert.Equal(3, refreshedDoc.RootElement.GetProperty("images").GetArrayLength());

        Assert.Equal(HttpStatusCode.BadRequest,
            (await client.GetAsync($"/api/v1/metro/stations/{Guid.Empty}/reference?operatorCode={seed.Code}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await client.GetAsync($"/api/v1/metro/stations/{Guid.NewGuid()}/reference?operatorCode={seed.Code}")).StatusCode);
    }

    private static async Task SeedReferenceAsync(Seed seed)
    {
        var suffix = seed.Suffix;
        var elevator = Guid.NewGuid();
        var parking = Guid.NewGuid();
        var activeBus = Guid.NewGuid();
        var suspendedBus = Guid.NewGuid();
        var category = Guid.NewGuid();
        var activePoi = Guid.NewGuid();
        var hiddenPoi = Guid.NewGuid();

        await Sql("""
            INSERT INTO metro.amenity_types(id,operator_id,code,name,sort_order,status) VALUES
            (@elevator,@op,'ELEV','Thang máy',0,'ACTIVE'),
            (@parking,@op,'PARK','Bãi đỗ xe',1,'ACTIVE');
            INSERT INTO metro.station_amenities(operator_id,station_id,amenity_type_id,is_available,note) VALUES
            (@op,@station,@elevator,true,NULL),
            (@op,@station,@parking,false,'Đang bảo trì');
            INSERT INTO metro.station_exits(operator_id,station_id,exit_code,name,sort_order) VALUES
            (@op,@station,'B','Hào Nam',1),
            (@op,@station,'A','Giảng Võ',0);
            INSERT INTO metro.station_images(operator_id,station_id,url,alt_text,sort_order) VALUES
            (@op,@station,'https://example.invalid/second.jpg',NULL,1),
            (@op,@station,'https://example.invalid/main.jpg','Sảnh chính',0);
            INSERT INTO metro.bus_routes(id,operator_id,code,name,status) VALUES
            (@activeBus,@op,'B01','Bến xe Giáp Bát','ACTIVE'),
            (@suspendedBus,@op,'B02','Tuyến tạm ngừng','SUSPENDED');
            INSERT INTO metro.station_bus_routes(operator_id,station_id,bus_route_id,direction_note) VALUES
            (@op,@station,@activeBus,'Hướng Giáp Bát'),
            (@op,@station,@suspendedBus,NULL);
            INSERT INTO metro.poi_categories(id,operator_id,code,name,sort_order) VALUES
            (@category,@op,'park','Công viên',0);
            INSERT INTO metro.pois(id,operator_id,category_id,slug,name,address,opening_hours,status) VALUES
            (@activePoi,@op,@category,@slug,'Hồ Hoàng Cầu','Đống Đa, Hà Nội','["06:00-22:00"]'::jsonb,'ACTIVE'),
            (@hiddenPoi,@op,@category,@hiddenSlug,'POI ẩn',NULL,'[]'::jsonb,'HIDDEN');
            INSERT INTO metro.station_pois(operator_id,station_id,poi_id,sort_order) VALUES
            (@op,@station,@activePoi,0),
            (@op,@station,@hiddenPoi,1);
            """,
            ("op", seed.OperatorId), ("station", seed.S1),
            ("elevator", elevator), ("parking", parking),
            ("activeBus", activeBus), ("suspendedBus", suspendedBus),
            ("category", category), ("activePoi", activePoi), ("hiddenPoi", hiddenPoi),
            ("slug", $"ho-hoang-cau-{suffix.ToLowerInvariant()}"),
            ("hiddenSlug", $"poi-an-{suffix.ToLowerInvariant()}"));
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
        return new(suffix, code, op, line1, line2, s1, s3, passenger, admin);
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
    private sealed record Seed(string Suffix, string Code, Guid OperatorId, Guid Line1, Guid Line2, Guid S1, Guid S3, Actor Passenger, Actor Admin);
}
