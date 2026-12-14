using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using Metro.Application.Abstractions.Auth;
using Metro.Infrastructure.Persistence.Context;
using Metro.IntegrationTests.Infrastructure;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Metro.IntegrationTests.Endpoints;

public sealed partial class ProfileEndpointsTests
{
    private static string NewCitizenId() => RandomNumberGenerator.GetInt32(0, 1000000000).ToString("D12");
    private static async Task<HttpResponseMessage> SendSubmissionAsync(HttpClient client, string category = "STUDENT",
        string? citizenId = null, bool includeImage = true, bool includeDates = true, DateOnly? validFrom = null)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(category), "category");
        if (includeDates)
        {
            form.Add(new StringContent((validFrom ?? today).ToString("yyyy-MM-dd")), "validFrom");
            if (category != "ELDERLY") form.Add(new StringContent(today.AddMonths(3).ToString("yyyy-MM-dd")), "validTo");
        }
        if (citizenId != "") form.Add(new StringContent(citizenId ?? NewCitizenId()), "citizenId");
        if (includeImage && category != "ELDERLY")
        {
            var image = new ByteArrayContent(Png("private student/birth certificate"));
            image.Headers.ContentType = new MediaTypeHeaderValue("image/png");
            form.Add(image, "files", "proof.png");
        }
        return await client.PostAsync("/api/v1/me/eligibility", form);
    }

    [PostgreSqlFact]
    public async Task Submission_requires_all_fields_before_creating_any_request_and_disabled_registry_leaves_pending()
    {
        var storage = new MemoryObjectStorage();
        using var app = CreateApp(storage);
        var owner = await CreatePassengerAsync(app);
        using var client = owner.Client;
        using var invalid = await ReadJsonAsync(await SendSubmissionAsync(client, citizenId: "", includeImage: false, includeDates: false), HttpStatusCode.BadRequest);
        foreach (var field in new[] { "citizenId", "validFrom", "validTo", "files" })
            Assert.True(invalid.RootElement.GetProperty("errors").TryGetProperty(field, out _));
        Assert.Empty(storage.Objects);
        using var empty = await ReadJsonAsync(await client.GetAsync("/api/v1/me/eligibility"), HttpStatusCode.OK);
        Assert.Equal(0, empty.RootElement.GetArrayLength());
        var number = NewCitizenId();
        using var created = await ReadJsonAsync(await SendSubmissionAsync(client, citizenId: number), HttpStatusCode.Created);
        Assert.Equal("PENDING", created.RootElement.GetProperty("status").GetString());
        Assert.Single(created.RootElement.GetProperty("attachments").EnumerateArray());
        await using var scope = app.Services.CreateAsyncScope();
        var profile = await scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().UserProfiles.AsNoTracking().SingleAsync(p => p.UserId == owner.UserId);
        Assert.Equal(number[^4..], profile.CitizenIdLast4);
        Assert.NotNull(profile.CitizenIdCiphertext);
        Assert.DoesNotContain(number, Encoding.UTF8.GetString(profile.CitizenIdCiphertext));
        Assert.Null(profile.CitizenIdVerifiedAt);
    }

    [PostgreSqlFact]
    public async Task Registry_mismatch_returns_exact_message_and_matched_student_still_requires_admin_review()
    {
        var registry = new StubCitizenRegistry { Result = CitizenMatch.NotFound };
        using var baseApp = CreateApp(new MemoryObjectStorage());
        using var app = baseApp.WithWebHostBuilder(b => b.ConfigureTestServices(s => { s.RemoveAll<ICitizenRegistry>(); s.AddSingleton<ICitizenRegistry>(registry); }));
        var owner = await CreatePassengerAsync(app);
        using var client = owner.Client;
        var number = NewCitizenId();
        using var mismatch = await ReadJsonAsync(await SendSubmissionAsync(client, citizenId: number), HttpStatusCode.UnprocessableEntity);
        Assert.Equal("không tìm thấy thông tin hành khách", mismatch.RootElement.GetProperty("detail").GetString());
        registry.Result = CitizenMatch.Matched;
        using var approved = await ReadJsonAsync(await SendSubmissionAsync(client, citizenId: number), HttpStatusCode.Created);
        var id = approved.RootElement.GetProperty("id").GetGuid();
        Assert.Equal("PENDING", approved.RootElement.GetProperty("status").GetString());
        Assert.Equal("MANUAL", approved.RootElement.GetProperty("verificationSource").GetString());
        Assert.Empty(approved.RootElement.GetProperty("decisions").EnumerateArray());
        Assert.Equal("Profile Test Passenger", registry.LastName);
        Assert.Equal(new DateOnly(2000, 1, 1), registry.LastBirthDate);
        using var blocked = await SendSubmissionAsync(client, citizenId: number);
        Assert.Equal(HttpStatusCode.Conflict, blocked.StatusCode);
        var outsider = await CreatePassengerAsync(app);
        using var other = outsider.Client;
        Assert.Equal(HttpStatusCode.NotFound, (await other.DeleteAsync($"/api/v1/me/eligibility/{id}")).StatusCode);
        using var admin = await CreateReviewerAsync(app);
        using var reviewed = await ReadJsonAsync(await DecideAsync(admin, id, "VERIFIED", "Student card reviewed"), HttpStatusCode.OK);
        Assert.Equal("VERIFIED", reviewed.RootElement.GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/v1/me/eligibility/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/v1/me/eligibility/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/v1/me/eligibility/{id}")).StatusCode);
        await using var scope = app.Services.CreateAsyncScope();
        var saved = await scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().EligibilityEvidence.Include(e => e.Decisions).AsNoTracking().SingleAsync(e => e.Id == id);
        Assert.NotNull(saved.DeletedAt);
        Assert.Equal("REVOKED", saved.Status);
        Assert.Contains(saved.Decisions, d => d.Status == "VERIFIED");
        Assert.Contains(saved.Decisions, d => d.Status == "REVOKED");
        Assert.All(saved.Decisions, d => Assert.NotNull(d.ActorUserId));
        Assert.NotNull((await scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().UserProfiles.AsNoTracking()
            .SingleAsync(p => p.UserId == owner.UserId)).CitizenIdVerifiedAt);
        using var replacement = await SendSubmissionAsync(client, citizenId: number);
        Assert.Equal(HttpStatusCode.Created, replacement.StatusCode);
    }

    [PostgreSqlFact]
    public async Task Registry_match_does_not_approve_child_certificate_but_can_verify_elderly_age()
    {
        var registry = new StubCitizenRegistry { Result = CitizenMatch.Matched };
        using var baseApp = CreateApp(new MemoryObjectStorage());
        using var app = baseApp.WithWebHostBuilder(b => b.ConfigureTestServices(s => { s.RemoveAll<ICitizenRegistry>(); s.AddSingleton<ICitizenRegistry>(registry); }));
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        foreach (var category in new[] { "CHILD_UNDER_6", "ELDERLY" })
        {
            var owner = await CreatePassengerAsync(app);
            using var client = owner.Client;
            var birth = today.AddYears(category == "ELDERLY" ? -65 : -5);
            Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync("/api/v1/me", new { fullName = "Profile Test Passenger", birthDate = birth, locale = "vi-VN" })).StatusCode);
            if (category == "ELDERLY")
            {
                using var backdated = await ReadJsonAsync(await SendSubmissionAsync(client, category, validFrom: today.AddDays(-1)), HttpStatusCode.BadRequest);
                Assert.True(backdated.RootElement.GetProperty("errors").TryGetProperty("validFrom", out _));
            }
            using var created = await ReadJsonAsync(await SendSubmissionAsync(client, category), HttpStatusCode.Created);
            var elderly = category == "ELDERLY";
            Assert.Equal(elderly ? "VERIFIED" : "PENDING", created.RootElement.GetProperty("status").GetString());
            Assert.Equal(elderly ? "REGISTRY" : "MANUAL", created.RootElement.GetProperty("verificationSource").GetString());
            Assert.Equal(elderly ? 1 : 0, created.RootElement.GetProperty("decisions").GetArrayLength());
            await using var scope = app.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            Assert.NotNull((await db.UserProfiles.SingleAsync(p => p.UserId == owner.UserId)).CitizenIdVerifiedAt);
            Assert.Equal(elderly ? 2 : 0, await db.Database.SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM metro.notifications WHERE recipient_user_id = {owner.UserId} AND notification_type = 'ELIGIBILITY_DECISION'").SingleAsync());
        }
    }

    [PostgreSqlFact]
    public async Task Concurrent_submissions_across_categories_allow_only_one_active_request_and_needs_info_still_blocks()
    {
        using var app = CreateApp(new MemoryObjectStorage());
        var owner = await CreatePassengerAsync(app);
        using var client = owner.Client;
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync("/api/v1/me", new { fullName = "Profile Test Passenger", birthDate = "1950-01-01", locale = "vi-VN" })).StatusCode);
        var responses = await Task.WhenAll(SendSubmissionAsync(client), SendSubmissionAsync(client, "ELDERLY"));
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Created);
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict);
        using var created = await ReadJsonAsync(responses.Single(r => r.StatusCode == HttpStatusCode.Created), HttpStatusCode.Created);
        var id = created.RootElement.GetProperty("id").GetGuid();
        using var admin = await CreateReviewerAsync(app);
        Assert.Equal(HttpStatusCode.OK, (await DecideAsync(admin, id, "NEEDS_INFO", "Please supplement proof")).StatusCode);
        using var blocked = await SendSubmissionAsync(client);
        Assert.Equal(HttpStatusCode.Conflict, blocked.StatusCode);
        foreach (var response in responses) response.Dispose();
    }

    [PostgreSqlFact]
    public async Task Child_without_citizen_id_requires_manual_birth_certificate_review_and_elderly_has_no_end_date()
    {
        using var app = CreateApp(new MemoryObjectStorage());
        var owner = await CreatePassengerAsync(app);
        using var client = owner.Client;
        using var admin = await CreateReviewerAsync(app);
        var birth = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7)).AddYears(-5);
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync("/api/v1/me", new { fullName = "Profile Test Passenger", birthDate = birth, locale = "vi-VN" })).StatusCode);
        using var child = await ReadJsonAsync(await SendSubmissionAsync(client, "CHILD_UNDER_6", citizenId: ""), HttpStatusCode.Created);
        var id = child.RootElement.GetProperty("id").GetGuid();
        Assert.Equal("PENDING", child.RootElement.GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, (await DecideAsync(admin, id, "VERIFIED", "Birth date required")).StatusCode);
        using var approved = await ReadJsonAsync(await admin.PostAsJsonAsync($"/api/v1/eligibility/{id}/decision", new { decision = "VERIFIED", reason = "Birth certificate reviewed", documentBirthDate = birth }), HttpStatusCode.OK);
        Assert.Equal("VERIFIED", approved.RootElement.GetProperty("status").GetString());

        var older = await CreatePassengerAsync(app);
        using var elderlyClient = older.Client;
        Assert.Equal(HttpStatusCode.OK, (await elderlyClient.PutAsJsonAsync("/api/v1/me", new { fullName = "Profile Test Passenger", birthDate = "1950-01-01", locale = "vi-VN" })).StatusCode);
        using var elderly = await ReadJsonAsync(await SendSubmissionAsync(elderlyClient, "ELDERLY"), HttpStatusCode.Created);
        Assert.Equal(System.Text.Json.JsonValueKind.Null, elderly.RootElement.GetProperty("validTo").ValueKind);
        var elderlyId = elderly.RootElement.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync($"/api/v1/eligibility/{elderlyId}/decision", new { decision = "VERIFIED", reason = "Verified elderly identity", documentBirthDate = "1950-01-01" })).StatusCode);
    }

    [PostgreSqlFact]
    public async Task Storage_failure_rolls_back_request_and_identity_and_removes_uncommitted_objects()
    {
        var storage = new MemoryObjectStorage { FailOnPut = 1 };
        using var app = CreateApp(storage);
        var owner = await CreatePassengerAsync(app);
        using var client = owner.Client;
        using var failed = await SendSubmissionAsync(client);
        Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        Assert.False(await db.EligibilityEvidence.AnyAsync(e => e.UserId == owner.UserId));
        Assert.Null((await db.UserProfiles.SingleAsync(e => e.UserId == owner.UserId)).CitizenIdCiphertext);
        Assert.Empty(storage.Objects);
    }

    [PostgreSqlFact]
    public async Task Owner_can_delete_legacy_rejected_and_needs_info_requests_with_missing_validity_dates()
    {
        using var app = CreateApp(new MemoryObjectStorage());
        var owner = await CreatePassengerAsync(app);
        using var client = owner.Client;
        var ids = new List<Guid>();
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            foreach (var status in new[] { "REJECTED", "NEEDS_INFO" })
            {
                var item = new Metro.Domain.Entities.Identity.EligibilityEvidence
                {
                    UserId = owner.UserId, Category = status == "REJECTED" ? "ELDERLY" : "STUDENT",
                    Status = status, DecidedAt = DateTime.UtcNow, DecidedByUserId = owner.UserId,
                    DecisionReason = "Legacy request without validity dates",
                };
                item.Decisions.Add(new Metro.Domain.Entities.Identity.EligibilityDecision
                {
                    RequestId = item.Id, Status = status, ActorUserId = owner.UserId, Reason = item.DecisionReason,
                });
                db.EligibilityEvidence.Add(item);
                ids.Add(item.Id);
            }
            await db.SaveChangesAsync();
        }
        foreach (var id in ids)
            Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/v1/me/eligibility/{id}")).StatusCode);
        using var list = await ReadJsonAsync(await client.GetAsync("/api/v1/me/eligibility"), HttpStatusCode.OK);
        Assert.Equal(0, list.RootElement.GetArrayLength());
        await using var check = app.Services.CreateAsyncScope();
        var saved = await check.ServiceProvider.GetRequiredService<ApplicationDbContext>().EligibilityEvidence
            .Include(x => x.Decisions).Where(x => ids.Contains(x.Id)).AsNoTracking().ToListAsync();
        Assert.Equal(2, saved.Count);
        Assert.All(saved, item =>
        {
            Assert.NotNull(item.DeletedAt);
            Assert.Equal("REVOKED", item.Status);
            Assert.Equal(2, item.Decisions.Count);
        });
    }

    private sealed class StubCitizenRegistry : ICitizenRegistry
    {
        public CitizenMatch Result { get; set; }
        public string? LastName { get; private set; }
        public DateOnly LastBirthDate { get; private set; }
        public Task<CitizenMatch> MatchAsync(string citizenId, string fullName, DateOnly birthDate, CancellationToken ct)
        {
            LastName = fullName; LastBirthDate = birthDate;
            return Task.FromResult(Result);
        }
    }
}
