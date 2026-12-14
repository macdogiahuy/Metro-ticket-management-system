using System.Net;
using System.Net.Http.Json;
using Metro.Domain.Entities.Identity;
using Metro.Infrastructure.Identity;
using Metro.Infrastructure.Persistence.Context;
using Metro.IntegrationTests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Metro.IntegrationTests.Endpoints;

public sealed partial class ProfileEndpointsTests
{
    [PostgreSqlFact]
    public async Task Identity_lock_preserves_verified_history_after_deletion_but_releases_never_approved_deleted_requests()
    {
        using var app = CreateApp(new MemoryObjectStorage());
        var scenarios = new (string Status, string? History, bool Deleted, bool CitizenVerified, bool Locked)[]
        {
            ("VERIFIED", null, false, false, true),
            ("REVOKED", null, false, false, true),
            ("REJECTED", "REVOKED", false, false, true),
            ("EXPIRED", "VERIFIED", false, false, true),
            ("REVOKED", "VERIFIED", true, false, true),
            ("REVOKED", "REVOKED", true, false, false),
            ("REVOKED", null, true, false, false),
            ("REVOKED", null, true, true, true),
        };
        foreach (var scenario in scenarios)
        {
            var owner = await CreatePassengerAsync(app);
            using var client = owner.Client;
            await using (var scope = app.Services.CreateAsyncScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
                var evidence = new EligibilityEvidence
                {
                    UserId = owner.UserId, Category = "STUDENT", Status = scenario.Status,
                    DecidedAt = DateTime.UtcNow, DecidedByUserId = owner.UserId,
                    DeletedAt = scenario.Deleted ? DateTime.UtcNow : null,
                    ValidFrom = DateOnly.FromDateTime(DateTime.UtcNow), ValidTo = DateOnly.FromDateTime(DateTime.UtcNow).AddMonths(1),
                };
                if (scenario.History is { } history)
                    evidence.Decisions.Add(new EligibilityDecision { RequestId = evidence.Id, Status = history,
                        ActorUserId = owner.UserId, Reason = "Identity lock regression fixture" });
                db.EligibilityEvidence.Add(evidence);
                if (scenario.CitizenVerified)
                {
                    var savedProfile = await db.UserProfiles.SingleAsync(p => p.UserId == owner.UserId);
                    var protection = scope.ServiceProvider.GetRequiredService<CitizenIdentityProtection>();
                    var number = NewCitizenId();
                    savedProfile.CitizenIdCiphertext = protection.Encrypt(number);
                    savedProfile.CitizenIdLookupHash = protection.LookupHash(number);
                    savedProfile.CitizenIdLast4 = number[^4..];
                    savedProfile.CitizenIdVerifiedAt = DateTime.UtcNow;
                }
                await db.SaveChangesAsync();
            }
            using var profile = await ReadJsonAsync(await client.GetAsync("/api/v1/me"), HttpStatusCode.OK);
            Assert.Equal(scenario.Locked, profile.RootElement.GetProperty("identityFieldsLocked").GetBoolean());
            using var update = await client.PutAsJsonAsync("/api/v1/me", new { fullName = "Changed identity", birthDate = "2001-01-01", locale = "vi-VN" });
            Assert.Equal(scenario.Locked ? HttpStatusCode.Conflict : HttpStatusCode.OK, update.StatusCode);
        }
    }
}
