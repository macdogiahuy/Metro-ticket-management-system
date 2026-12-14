using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using Metro.Application.Abstractions.Payment;

namespace Metro.IntegrationTests.Payments;

/// <summary>Provider stub: deterministic reference, real VNPay-style signature verification (no outbound HTTP).</summary>
public sealed class StubPaymentGateway : IPaymentGateway
{
    public const string Secret = "be08-webhook-secret";

    public Task<(string ProviderReference, string? CheckoutUrl)> CreateTransactionAsync(
        Guid paymentId, string paymentCode, long amountMinor, string idempotencyKey, CancellationToken cancellationToken) =>
        Task.FromResult((paymentCode, (string?)$"https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?stub={paymentId:D}"));

    public bool VerifySignature(string rawBody, string signature)
    {
        var parameters = ParseQuery(rawBody);
        parameters.Remove("vnp_SecureHash");
        parameters.Remove("vnp_SecureHashType");
        if (parameters.Count == 0 || string.IsNullOrWhiteSpace(signature)) return false;
        var expected = Sign(BuildSignData(new SortedDictionary<string, string>(parameters, StringComparer.Ordinal)), Secret);
        return CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(expected), Encoding.UTF8.GetBytes(signature.Trim()));
    }

    public static string BuildSignedQuery(IDictionary<string, string> parameters, string secret = Secret)
    {
        var sorted = new SortedDictionary<string, string>(parameters, StringComparer.Ordinal);
        var signData = BuildSignData(sorted);
        var hash = Sign(signData, secret);
        return $"{signData}&vnp_SecureHash={WebUtility.UrlEncode(hash)}";
    }

    private static Dictionary<string, string> ParseQuery(string raw)
    {
        var result = new Dictionary<string, string>(StringComparer.Ordinal);
        var query = raw.TrimStart('?');
        if (string.IsNullOrWhiteSpace(query)) return result;
        foreach (var pair in query.Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var index = pair.IndexOf('=');
            if (index <= 0) continue;
            var key = WebUtility.UrlDecode(pair[..index]);
            var value = WebUtility.UrlDecode(pair[(index + 1)..]);
            result[key] = value;
        }
        return result;
    }

    private static string BuildSignData(SortedDictionary<string, string> parameters) =>
        string.Join("&", parameters.Where(kv => !string.IsNullOrWhiteSpace(kv.Value))
            .Select(kv => $"{WebUtility.UrlEncode(kv.Key)}={WebUtility.UrlEncode(kv.Value)}"));

    private static string Sign(string rawData, string secret) =>
        Convert.ToHexString(HMACSHA512.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(rawData))).ToUpperInvariant();
}
