using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Metro.Application.Abstractions.Gates;
using Metro.IntegrationTests.Infrastructure;

namespace Metro.IntegrationTests.Endpoints;

public sealed partial class GateEndpointsTests
{
    [PostgreSqlFact, Trait("Category", "PostgreSQL")]
    public async Task Device_list_is_station_operator_action_and_active_status_scoped()
    {
        using var staff = await AccountAsync("StationStaff");
        var n = await NetworkAsync(staff);
        var other = await NetworkAsync(staff);
        await Sql("""
            INSERT INTO metro.gate_devices(operator_id,station_id,code,name,gate_action,status)
            VALUES(@op,@a,'ENTRY-ONLY','Entry','ENTRY','ACTIVE'),(@op,@a,'EXIT-ONLY','Exit','EXIT','ACTIVE'),
                  (@op,@a,'DISABLED','Disabled','BOTH','DISABLED'),(@op,@a,'MAINTENANCE','Maintenance','BOTH','MAINTENANCE')
            """, ("op", n.Op), ("a", n.A));
        var devices = await staff.Client.GetFromJsonAsync<GateDeviceList>(Url(n, "devices") + $"&stationId={n.A}&action=ENTRY");
        Assert.Equal(new[] { "BE10-A", "ENTRY-ONLY" }, devices!.Items.Select(d => d.Code));
        Assert.All(devices.Items, d => Assert.Equal(n.A, d.StationId));
        Assert.True(devices.Items.Single(d => d.Code == "BE10-A").IsSimulated);
        var exits = await staff.Client.GetFromJsonAsync<GateDeviceList>(Url(n, "devices") + $"&stationId={n.A}&action=EXIT");
        Assert.Equal(new[] { "BE10-A", "EXIT-ONLY" }, exits!.Items.Select(d => d.Code));
        Assert.Equal(HttpStatusCode.NotFound, (await staff.Client.GetAsync(Url(n, "devices") + $"&stationId={other.A}")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await staff.Client.GetAsync(Url(n, "devices") + $"&stationId={n.A}&action=INVALID")).StatusCode);
        await Sql("UPDATE metro.gate_devices SET status='DISABLED' WHERE operator_id=@op AND station_id=@a", ("op", n.Op), ("a", n.A));
        Assert.Empty((await staff.Client.GetFromJsonAsync<GateDeviceList>(Url(n, "devices") + $"&stationId={n.A}"))!.Items);
        using var admin = await AccountAsync("Admin");
        await Sql("INSERT INTO metro.operator_accounts(operator_id,user_id,account_type,mfa_required) VALUES(@op,@id,'ADMIN',true)", ("op", n.Op), ("id", admin.Id));
        Assert.Equal(HttpStatusCode.OK, (await admin.Client.GetAsync(Url(n, "devices") + $"&stationId={n.B}")).StatusCode);
    }

    [PostgreSqlFact, Trait("Category", "PostgreSQL")]
    public async Task Unregistered_wrong_station_inactive_or_wrong_action_device_cannot_scan()
    {
        foreach (var (code, status, action, error, expected) in new (string, string?, string?, string, HttpStatusCode)[] {
            ("UNKNOWN", null, null, "GATE_DEVICE_NOT_FOUND", HttpStatusCode.NotFound),
            ("BE10-B", null, null, "GATE_DEVICE_STATION_MISMATCH", HttpStatusCode.Conflict),
            ("BE10-A", "DISABLED", null, "GATE_DEVICE_UNAVAILABLE", HttpStatusCode.Conflict),
            ("BE10-A", "MAINTENANCE", null, "GATE_DEVICE_UNAVAILABLE", HttpStatusCode.Conflict),
            ("BE10-A", null, "EXIT", "GATE_DEVICE_ACTION_MISMATCH", HttpStatusCode.Conflict),
        })
        {
        using var staff = await AccountAsync("StationStaff");
        using var holder = await AccountAsync();
        var n = await NetworkAsync(staff);
        var ticket = await Issue(n, holder);
        await Sql("UPDATE metro.gate_devices SET status=COALESCE(@status::text,status),gate_action=COALESCE(@action::text,gate_action) WHERE operator_id=@op AND code=@code",
            ("op", n.Op), ("code", code), ("status", status), ("action", action));
        var scan = Entry(n, ticket.Qr) with { DeviceCode = code };
        using var request = new HttpRequestMessage(HttpMethod.Post, Url(n, "scans")) { Content = JsonContent.Create(scan) };
        request.Headers.Add("Idempotency-Key", scan.RequestId.ToString());
        var response = await staff.Client.SendAsync(request);
        Assert.Equal(expected, response.StatusCode);
        Assert.Equal(error, (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
        Assert.Equal(0L, await Sql("SELECT count(*) FROM metro.journeys WHERE operator_id=@op", ("op", n.Op)));
        Assert.Equal("ACTIVE", await Sql("SELECT status FROM metro.tickets WHERE id=@id", ("id", ticket.Id)));
        }
    }

    [PostgreSqlFact, Trait("Category", "PostgreSQL")]
    public async Task Accepted_scan_replay_survives_device_deactivation_but_new_scan_is_rejected()
    {
        using var staff = await AccountAsync("StationStaff");
        using var holder = await AccountAsync();
        var n = await NetworkAsync(staff);
        var ticket = await Issue(n, holder);
        var entry = Entry(n, ticket.Qr);
        var accepted = await Scan(staff, n, entry);
        Assert.Equal("Allow", accepted.Decision);
        Assert.Equal("BE10-A", await Sql("SELECT device_code FROM metro.afc_events WHERE ticket_id=@id", ("id", ticket.Id)));
        await Sql("UPDATE metro.gate_devices SET status='DISABLED' WHERE operator_id=@op AND code='BE10-A'", ("op", n.Op));
        var replay = await Scan(staff, n, entry);
        Assert.Equal(accepted.Passages.Single(), replay.Passages.Single());
        Assert.Equal(1L, await Sql("SELECT count(*) FROM metro.journeys WHERE ticket_id=@id", ("id", ticket.Id)));
        var next = entry with { RequestId = Guid.NewGuid() };
        using var request = new HttpRequestMessage(HttpMethod.Post, Url(n, "scans")) { Content = JsonContent.Create(next) };
        request.Headers.Add("Idempotency-Key", next.RequestId.ToString());
        var rejected = await staff.Client.SendAsync(request);
        Assert.Equal(HttpStatusCode.Conflict, rejected.StatusCode);
        Assert.Equal("GATE_DEVICE_UNAVAILABLE", (await rejected.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
        Assert.Equal("Allow", (await Scan(staff, n, Exit(n, ticket.Qr))).Decision);
    }
}
