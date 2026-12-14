namespace Metro.Application.Abstractions.Auth;

public enum CitizenMatch { Unavailable, NotFound, Matched }

/// <summary>Read-only identity verification. An unavailable registry must never approve a request.</summary>
public interface ICitizenRegistry
{
    Task<CitizenMatch> MatchAsync(string citizenId, string fullName, DateOnly birthDate, CancellationToken ct);
}
