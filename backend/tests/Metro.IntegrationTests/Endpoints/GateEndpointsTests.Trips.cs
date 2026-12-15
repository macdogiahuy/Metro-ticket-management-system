using System.Net;
using System.Net.Http.Json;
using Metro.Application.Abstractions.Gates;
using Metro.IntegrationTests.Infrastructure;

namespace Metro.IntegrationTests.Endpoints;

public sealed partial class GateEndpointsTests
{
    [PostgreSqlFact, Trait("Category", "PostgreSQL")]
    public async Task Boarding_trip_list_uses_actual_station_context_and_operator_membership()
    {
        using var staff = await AccountAsync("StationStaff");
        var n = await NetworkAsync(staff);
        var other = await NetworkAsync(staff);
        var list = await staff.Client.GetFromJsonAsync<GateBoardingTripList>(Url(n, "trips") + $"&stationId={n.A}");
        var trip = Assert.Single(list!.Items);
        Assert.Equal(n.Trip, trip.Id);
        Assert.Equal(n.A, trip.StationId);
        Assert.Equal("T", trip.TripCode);
        Assert.Equal("L", trip.LineCode);
        Assert.Equal("Other", trip.DestinationStationName);
        Assert.Equal(0, trip.Direction);
        Assert.Equal("AVAILABLE", trip.LoadStatus);
        Assert.True(trip.IsSimulated);
        Assert.Empty((await staff.Client.GetFromJsonAsync<GateBoardingTripList>(Url(n, "trips") + $"&stationId={n.B}"))!.Items);
        Assert.Equal(HttpStatusCode.NotFound, (await staff.Client.GetAsync(Url(n, "trips") + $"&stationId={other.A}")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await staff.Client.GetAsync(Url(n, "trips") + $"&stationId={Guid.Empty}")).StatusCode);
        using var admin = await AccountAsync("Admin");
        await Sql("INSERT INTO metro.operator_accounts(operator_id,user_id,account_type,mfa_required) VALUES(@op,@id,'ADMIN',true)", ("op", n.Op), ("id", admin.Id));
        Assert.Single((await admin.Client.GetFromJsonAsync<GateBoardingTripList>(Url(n, "trips") + $"&stationId={n.A}"))!.Items);
    }

    [PostgreSqlFact, Trait("Category", "PostgreSQL")]
    public async Task Boarding_trip_list_refreshes_load_and_excludes_closed_or_departed_trips()
    {
        using var staff = await AccountAsync("StationStaff");
        var n = await NetworkAsync(staff);
        var url = Url(n, "trips") + $"&stationId={n.A}";
        await Sql("UPDATE metro.load_observations SET observed_load_kg=18000 WHERE operator_id=@op", ("op", n.Op));
        Assert.Equal("FULL", Assert.Single((await staff.Client.GetFromJsonAsync<GateBoardingTripList>(url))!.Items).LoadStatus);
        await Sql("UPDATE metro.planned_trips SET load_profile_id=NULL WHERE operator_id=@op", ("op", n.Op));
        Assert.Equal("NO_LIMIT", Assert.Single((await staff.Client.GetFromJsonAsync<GateBoardingTripList>(url))!.Items).LoadStatus);
        await Sql("UPDATE metro.planned_trips SET boarding_status='CLOSED' WHERE operator_id=@op", ("op", n.Op));
        Assert.Empty((await staff.Client.GetFromJsonAsync<GateBoardingTripList>(url))!.Items);
        await Sql("UPDATE metro.planned_trips SET boarding_status='OPEN' WHERE operator_id=@op; UPDATE metro.actual_stop_times SET actual_departure_at=clock_timestamp() WHERE operator_id=@op", ("op", n.Op));
        Assert.Empty((await staff.Client.GetFromJsonAsync<GateBoardingTripList>(url))!.Items);
    }
}
