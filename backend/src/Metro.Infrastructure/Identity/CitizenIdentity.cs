using System.Security.Cryptography;
using System.Text;
using Metro.Application.Abstractions.Auth;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Options;
using Npgsql;

namespace Metro.Infrastructure.Identity;

public sealed class CitizenIdentityOptions
{
    public string LookupKey { get; set; } = "";
}

public sealed class CitizenRegistryOptions
{
    public bool Enabled { get; set; }
    public string ConnectionString { get; set; } = "";
}

public sealed class CitizenIdentityProtection(IDataProtectionProvider provider, IOptions<CitizenIdentityOptions> options)
{
    private readonly IDataProtector _protector = provider.CreateProtector("Metro.CitizenIdentity.v1");
    public bool IsConfigured => Encoding.UTF8.GetByteCount(options.Value.LookupKey) >= 32;
    public string LookupHash(string citizenId) => IsConfigured
        ? Convert.ToHexStringLower(HMACSHA256.HashData(Encoding.UTF8.GetBytes(options.Value.LookupKey), Encoding.UTF8.GetBytes(citizenId)))
        : throw new InvalidOperationException("CitizenIdentity:LookupKey requires at least 32 bytes.");
    public byte[] Encrypt(string citizenId) => _protector.Protect(Encoding.UTF8.GetBytes(citizenId));
}

/// <summary>Optional, separate PostgreSQL registry. Disabled by default; no application DB fallback.</summary>
public sealed class PostgresCitizenRegistry(IOptions<CitizenRegistryOptions> options) : ICitizenRegistry
{
    public async Task<CitizenMatch> MatchAsync(string citizenId, string fullName, DateOnly birthDate, CancellationToken ct)
    {
        var config = options.Value;
        if (!config.Enabled || string.IsNullOrWhiteSpace(config.ConnectionString)) return CitizenMatch.Unavailable;
        try
        {
            var connectionOptions = new NpgsqlConnectionStringBuilder(config.ConnectionString);
            connectionOptions.Timeout = connectionOptions.Timeout == 0 ? 5 : Math.Min(connectionOptions.Timeout, 5);
            await using var connection = new NpgsqlConnection(connectionOptions.ConnectionString);
            await connection.OpenAsync(ct);
            await using var command = new NpgsqlCommand("SELECT full_name, birth_date FROM identity_registry.citizens WHERE citizen_id = @id", connection)
                { CommandTimeout = 5 };
            command.Parameters.AddWithValue("id", citizenId);
            await using var reader = await command.ExecuteReaderAsync(ct);
            if (!await reader.ReadAsync(ct)) return CitizenMatch.NotFound;
            var name = await reader.IsDBNullAsync(0, ct) ? null : reader.GetString(0);
            if (name is null || await reader.IsDBNullAsync(1, ct)) return CitizenMatch.Unavailable;
            var registryBirthDate = reader.GetFieldValue<DateOnly>(1);
            return Normalize(name) == Normalize(fullName) && registryBirthDate == birthDate
                ? CitizenMatch.Matched : CitizenMatch.NotFound;
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (NpgsqlException) { return CitizenMatch.Unavailable; }
        catch (TimeoutException) { return CitizenMatch.Unavailable; }
        catch (ArgumentException) { return CitizenMatch.Unavailable; }
        catch (InvalidCastException) { return CitizenMatch.Unavailable; }
        catch (FormatException) { return CitizenMatch.Unavailable; }
    }

    private static string Normalize(string value) => string.Join(" ", value.Normalize(NormalizationForm.FormKC)
        .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).ToUpperInvariant();
}
