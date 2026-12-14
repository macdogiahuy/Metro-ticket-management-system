using Metro.Application.Abstractions.Auth;
using Metro.Infrastructure.Identity;
using Metro.IntegrationTests.Infrastructure;
using Microsoft.Extensions.Options;
using Npgsql;

namespace Metro.IntegrationTests.Endpoints;

[Collection(DatabaseIntegrationCollection.Name)]
public sealed class CitizenRegistryTests
{
    [PostgreSqlFact]
    public async Task Registry_matches_normalized_identity_and_returns_unavailable_for_null_or_wrong_column_types()
    {
        var config = PostgreSqlTestConfiguration.LoadRequired();
        // Use only the dedicated test database; CI's application role needs no CREATEDB privilege.
        var settings = new NpgsqlConnectionStringBuilder(config.ConnectionString) { Pooling = false };
        var registry = new PostgresCitizenRegistry(Options.Create(new CitizenRegistryOptions { Enabled = true, ConnectionString = settings.ConnectionString }));
        await using var connection = new NpgsqlConnection(settings.ConnectionString);
        await connection.OpenAsync();
        await using (var schema = new NpgsqlCommand("CREATE SCHEMA identity_registry", connection))
            await schema.ExecuteNonQueryAsync();
        try
        {
            var cases = new (string NameType, string BirthType, string Name, string Birth, CitizenMatch Expected)[]
            {
                ("text", "date", "'  Nguyễn   Văn An  '", "DATE '2000-01-01'", CitizenMatch.Matched),
                ("text", "date", "'Other passenger'", "DATE '2000-01-01'", CitizenMatch.NotFound),
                ("text", "date", "NULL", "DATE '2000-01-01'", CitizenMatch.Unavailable),
                ("text", "date", "'Nguyễn Văn An'", "NULL", CitizenMatch.Unavailable),
                ("integer", "date", "42", "DATE '2000-01-01'", CitizenMatch.Unavailable),
                ("text", "text", "'Nguyễn Văn An'", "'2000-01-01'", CitizenMatch.Unavailable),
                ("text", "timestamp", "'Nguyễn Văn An'", "TIMESTAMP '2000-01-01'", CitizenMatch.Unavailable),
            };
            foreach (var sample in cases)
            {
                await using var seed = new NpgsqlCommand($"""
                    DROP TABLE IF EXISTS identity_registry.citizens;
                    CREATE TABLE identity_registry.citizens(citizen_id text, full_name {sample.NameType}, birth_date {sample.BirthType});
                    INSERT INTO identity_registry.citizens VALUES ('001200123456', {sample.Name}, {sample.Birth});
                    """, connection);
                await seed.ExecuteNonQueryAsync();
                Assert.Equal(sample.Expected, await registry.MatchAsync("001200123456", "nguyễn văn an", new DateOnly(2000, 1, 1), default));
                Assert.Equal(CitizenMatch.NotFound, await registry.MatchAsync("001200123457", "nguyễn văn an", new DateOnly(2000, 1, 1), default));
            }
            using var canceled = new CancellationTokenSource();
            canceled.Cancel();
            await Assert.ThrowsAnyAsync<OperationCanceledException>(() => registry.MatchAsync("001200123456", "Passenger", new DateOnly(2000, 1, 1), canceled.Token));
        }
        finally
        {
            await using var drop = new NpgsqlCommand("DROP SCHEMA identity_registry CASCADE", connection);
            await drop.ExecuteNonQueryAsync();
        }
    }
}
