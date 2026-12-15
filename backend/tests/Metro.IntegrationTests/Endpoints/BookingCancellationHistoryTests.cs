using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Metro.Application.Abstractions.Booking;
using Metro.Application.Abstractions.Ticketing;
using Metro.Infrastructure.Persistence.Context;
using Metro.IntegrationTests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Metro.IntegrationTests.Endpoints;

public sealed partial class BookingEndpointsTests
{
    [PostgreSqlFact, Trait("Category", "PostgreSQL")]
    public async Task Cancellation_history_matches_payment_guards_and_cancel_rechecks_version_and_ownership()
    {
        var seed = await SeedAsync();
        using var buyer = await ClientAsync(seed.Buyer);
        using var other = await ClientAsync(seed.Other);
        var order = await Booking(await Send(buyer, HttpMethod.Post, $"/api/v1/orders?operatorCode={seed.Code}",
            new BookingSelection(seed.DayPass)), HttpStatusCode.Created);
        var path = $"/api/v1/orders/{order.Id}";
        async Task<bool> CanCancel() => (await buyer.GetFromJsonAsync<TicketPage<OrderHistoryItem>>(
            $"/api/v1/orders?operatorCode={seed.Code}"))!.Items.Single(x => x.Id == order.Id).CanCancel;

        Assert.True(await CanCancel());
        Assert.Empty((await other.GetFromJsonAsync<TicketPage<OrderHistoryItem>>($"/api/v1/orders?operatorCode={seed.Code}"))!.Items);
        await Expect(await Send(other, HttpMethod.Post, path + "/cancel", new CancelOrderRequest(1)), HttpStatusCode.Forbidden);
        await Booking(await Send(buyer, HttpMethod.Post, path + "/confirm", new ConfirmBookingRequest(1, order.TotalMinor)));
        Assert.True(await CanCancel());

        var paymentResponse = await buyer.PostAsJsonAsync("/api/v1/payments", new {
            orderId = order.Id, orderVersion = 1, idempotencyKey = Guid.NewGuid().ToString()
        });
        await Expect(paymentResponse, HttpStatusCode.Created);
        var payment = (await paymentResponse.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        Assert.False(await CanCancel());
        await Expect(await Send(buyer, HttpMethod.Post, path + "/cancel", new CancelOrderRequest(1)), HttpStatusCode.Conflict);

        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE metro.payments SET status='FAILED' WHERE id={payment}");
        Assert.False(await CanCancel());
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE metro.payments SET reconciliation_status='MATCHED' WHERE id={payment}");
        Assert.False(await CanCancel());
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE metro.payments SET verified_at=clock_timestamp() WHERE id={payment}");
        Assert.True(await CanCancel());
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE metro.payments SET succeeded_at=clock_timestamp() WHERE id={payment}");
        Assert.False(await CanCancel());
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE metro.payments SET succeeded_at=NULL WHERE id={payment}");

        await Expect(await Send(buyer, HttpMethod.Post, path + "/cancel", new CancelOrderRequest(2)), HttpStatusCode.Conflict);
        var key = Guid.NewGuid().ToString();
        var cancelled = await Booking(await Send(buyer, HttpMethod.Post, path + "/cancel", new CancelOrderRequest(1), key));
        Assert.Equal("CANCELLED", cancelled.Status);
        Assert.False(await CanCancel());
        Assert.Equal(cancelled, await Booking(await Send(buyer, HttpMethod.Post, path + "/cancel", new CancelOrderRequest(1), key)));
        Assert.Equal(1, await db.OrderVersions.IgnoreQueryFilters().CountAsync(x => x.OrderId == order.Id));
    }

    [PostgreSqlFact, Trait("Category", "PostgreSQL")]
    public async Task Cancellation_history_hides_expired_and_legacy_orders()
    {
        var seed = await SeedAsync();
        using var buyer = await ClientAsync(seed.Buyer);
        var order = await Booking(await Send(buyer, HttpMethod.Post, $"/api/v1/orders?operatorCode={seed.Code}",
            new BookingSelection(seed.DayPass)), HttpStatusCode.Created);
        async Task<bool> CanCancel() => (await buyer.GetFromJsonAsync<TicketPage<OrderHistoryItem>>(
            $"/api/v1/orders?operatorCode={seed.Code}"))!.Items.Single(x => x.Id == order.Id).CanCancel;
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE metro.orders SET created_at=clock_timestamp()-interval '25 hours' WHERE id={order.Id}");
        Assert.False(await CanCancel());
        await Expect(await Send(buyer, HttpMethod.Post, $"/api/v1/orders/{order.Id}/cancel", new CancelOrderRequest(1)), HttpStatusCode.Conflict);
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE metro.orders SET created_at=clock_timestamp(),fare_snapshot='{{}}'::jsonb WHERE id={order.Id}");
        Assert.False(await CanCancel());
        await Expect(await Send(buyer, HttpMethod.Post, $"/api/v1/orders/{order.Id}/cancel", new CancelOrderRequest(1)), HttpStatusCode.NotFound);
    }
}
