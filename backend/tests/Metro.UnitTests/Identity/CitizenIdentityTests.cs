using System.Text;
using Metro.Application.Abstractions.Auth;
using Metro.Infrastructure.Identity;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Options;

namespace Metro.UnitTests.Identity;

public sealed class CitizenIdentityTests
{
    [Fact]
    public void Citizen_number_is_encrypted_and_lookup_is_stable_keyed_and_purpose_isolated()
    {
        var provider = new EphemeralDataProtectionProvider();
        var options = Options.Create(new CitizenIdentityOptions { LookupKey = "test-key-at-least-thirty-two-bytes-long" });
        var protection = new CitizenIdentityProtection(provider, options);
        const string number = "001200123456";
        var encrypted = protection.Encrypt(number);
        Assert.DoesNotContain(number, Encoding.UTF8.GetString(encrypted));
        Assert.Equal(number, Encoding.UTF8.GetString(provider.CreateProtector("Metro.CitizenIdentity.v1").Unprotect(encrypted)));
        Assert.Throws<System.Security.Cryptography.CryptographicException>(() => provider.CreateProtector("Metro.Other").Unprotect(encrypted));
        var hash = protection.LookupHash(number);
        Assert.Matches("^[0-9a-f]{64}$", hash);
        Assert.Equal(hash, new CitizenIdentityProtection(provider, options).LookupHash(number));
        Assert.NotEqual(hash, protection.LookupHash("001200123457"));
        Assert.NotEqual(hash, new CitizenIdentityProtection(provider, Options.Create(new CitizenIdentityOptions { LookupKey = "another-test-key-thirty-two-bytes-long" })).LookupHash(number));
    }

    [Fact]
    public void Missing_lookup_secret_cannot_store_an_unkeyed_identifier()
    {
        var protection = new CitizenIdentityProtection(new EphemeralDataProtectionProvider(), Options.Create(new CitizenIdentityOptions()));
        Assert.False(protection.IsConfigured);
        Assert.Throws<InvalidOperationException>(() => protection.LookupHash("001200123456"));
    }

    [Fact]
    public async Task Disabled_registry_is_unavailable_and_never_matches_or_connects()
    {
        var registry = new PostgresCitizenRegistry(Options.Create(new CitizenRegistryOptions { Enabled = false, ConnectionString = "invalid connection string" }));
        Assert.Equal(CitizenMatch.Unavailable, await registry.MatchAsync("001200123456", "Passenger", new DateOnly(2000, 1, 1), default));
    }
}
