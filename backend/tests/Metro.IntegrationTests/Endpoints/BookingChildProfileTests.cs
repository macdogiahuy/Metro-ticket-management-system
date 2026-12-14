using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Metro.Application.Abstractions.Booking;
using Metro.Infrastructure.Persistence.Context;
using Metro.IntegrationTests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace Metro.IntegrationTests.Endpoints;

public sealed partial class BookingEndpointsTests
{
    [PostgreSqlFact, Trait("Category", "PostgreSQL")]
    public async Task Child_profile_prevents_guardian_fallback_until_verified_in_pricing_confirmation_and_sql()
    {
        var seed = await SeedAsync();
        using var guardian = await ClientAsync(seed.Buyer);
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var birth = seed.Date.AddYears(-4);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE metro.user_profiles SET birth_date={birth} WHERE user_id={seed.Recipient};
            INSERT INTO metro.guardian_links(operator_id,guardian_user_id,child_user_id,relationship,status,verified_by_user_id,verified_at,valid_from,valid_to)
            VALUES ({seed.Op},{seed.Buyer},{seed.Recipient},'PARENT','ACTIVE',{seed.Other},now(),{seed.Date.AddDays(-1)},{seed.Date.AddMonths(1)});
            """);
        var selection = new BookingSelection(seed.Single, seed.Recipient, seed.Date, seed.Origin, seed.Destination, EligibilityGroup: "CHILD_UNDER_6");
        var create = $"/api/v1/orders?operatorCode={seed.Code}";
        var order = await Booking(await Send(guardian, HttpMethod.Post, create, selection), HttpStatusCode.Created);
        var evidence = Guid.NewGuid();
        await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO metro.profile_eligibility_requests(id,user_id,category,status) VALUES ({evidence},{seed.Recipient},'CHILD_UNDER_6','PENDING')");
        foreach (var status in new[] { "PENDING", "REJECTED", "EXPIRED", "REVOKED" })
        {
            if (status != "PENDING")
                await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE metro.profile_eligibility_requests SET status={status},decided_at=now(),decided_by_user_id={seed.Other},deleted_at=CASE WHEN {status}='REVOKED' THEN now() ELSE NULL END WHERE id={evidence}");
            using var blockedCreate = await Send(guardian, HttpMethod.Post, create, selection);
            await Expect(blockedCreate, HttpStatusCode.UnprocessableEntity);
            Assert.Equal("CHILD_PROFILE_REQUIRED", (await blockedCreate.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
            using var blockedConfirm = await Send(guardian, HttpMethod.Post, $"/api/v1/orders/{order.Id}/confirm", new ConfirmBookingRequest(1, 0));
            await Expect(blockedConfirm, HttpStatusCode.UnprocessableEntity);
            Assert.Equal("CHILD_PROFILE_REQUIRED", (await blockedConfirm.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
            var error = await Assert.ThrowsAsync<PostgresException>(() => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE metro.orders SET free_confirmed_at=now() WHERE id={order.Id}"));
            Assert.Equal("22023", error.SqlState);
            Assert.Equal("CHILD_PROFILE_REQUIRED", error.MessageText);
        }
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE metro.profile_eligibility_requests SET status='VERIFIED',deleted_at=NULL,valid_from={seed.Date.AddDays(-1)},valid_to={seed.Date.AddMonths(1)} WHERE id={evidence}");
        Assert.True((await Booking(await Send(guardian, HttpMethod.Post, create, selection), HttpStatusCode.Created)).IsFreeChild);
    }
}
