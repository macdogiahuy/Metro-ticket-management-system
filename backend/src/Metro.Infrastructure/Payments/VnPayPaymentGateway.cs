using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using Metro.Application.Abstractions.Payment;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Options;

namespace Metro.Infrastructure.Payments;

/// <summary>
/// VNPay sandbox gateway. Builds signed payment URLs and verifies IPN/return signatures.
/// No credentials or provider payloads are logged.
/// </summary>
public sealed class VnPayPaymentGateway(IOptions<VnPayOptions> options, TimeProvider timeProvider) : IPaymentGateway
{
    public Task<(string ProviderReference, string? CheckoutUrl)> CreateTransactionAsync(
        Guid paymentId, string paymentCode, long amountMinor, string idempotencyKey, CancellationToken cancellationToken)
    {
        var config = options.Value;
        if (string.IsNullOrWhiteSpace(config.TmnCode) || string.IsNullOrWhiteSpace(config.HashSecret))
            throw new PaymentException("PAYMENT_PROVIDER_NOT_CONFIGURED", StatusCodes.Status503ServiceUnavailable,
                "Payment provider credentials are not configured.");

        var now = timeProvider.GetUtcNow().ToOffset(TimeSpan.FromHours(7));
        var parameters = new SortedDictionary<string, string>(StringComparer.Ordinal)
        {
            ["vnp_Version"] = config.Version,
            ["vnp_Command"] = "pay",
            ["vnp_TmnCode"] = config.TmnCode,
            ["vnp_Amount"] = checked(amountMinor * 100).ToString(CultureInfo.InvariantCulture),
            ["vnp_CurrCode"] = config.CurrencyCode,
            ["vnp_TxnRef"] = paymentCode,
            ["vnp_OrderInfo"] = $"paymentId={paymentId:D}",
            ["vnp_OrderType"] = "other",
            ["vnp_Locale"] = config.Locale,
            ["vnp_ReturnUrl"] = config.ReturnUrl,
            ["vnp_IpAddr"] = "127.0.0.1",
            ["vnp_CreateDate"] = now.ToString("yyyyMMddHHmmss", CultureInfo.InvariantCulture),
            ["vnp_ExpireDate"] = now.AddMinutes(15).ToString("yyyyMMddHHmmss", CultureInfo.InvariantCulture),
        };
        if (!string.IsNullOrWhiteSpace(config.IpnUrl))
            parameters["vnp_IpnUrl"] = config.IpnUrl;

        var signData = BuildSignData(parameters);
        var secureHash = Sign(signData, config.HashSecret);
        var checkoutUrl = $"{config.BaseUrl}?{signData}&vnp_SecureHash={WebUtility.UrlEncode(secureHash)}";
        return Task.FromResult((paymentCode, (string?)checkoutUrl));
    }

    public bool VerifySignature(string rawBody, string signature)
    {
        var secret = options.Value.HashSecret;
        if (string.IsNullOrWhiteSpace(secret) || string.IsNullOrWhiteSpace(signature)) return false;

        var parameters = ParseQuery(rawBody);
        parameters.Remove("vnp_SecureHash");
        parameters.Remove("vnp_SecureHashType");
        if (parameters.Count == 0) return false;

        var expected = Sign(BuildSignData(new SortedDictionary<string, string>(parameters, StringComparer.Ordinal)), secret);
        return CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(expected),
            Encoding.UTF8.GetBytes(signature.Trim()));
    }

    internal static SortedDictionary<string, string> ParseQuery(string raw)
    {
        var result = new SortedDictionary<string, string>(StringComparer.Ordinal);
        var query = raw.TrimStart('?');
        if (string.IsNullOrWhiteSpace(query)) return result;

        foreach (var pair in query.Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var index = pair.IndexOf('=');
            if (index <= 0) continue;
            var key = WebUtility.UrlDecode(pair[..index]);
            var value = WebUtility.UrlDecode(pair[(index + 1)..]);
            if (!string.IsNullOrEmpty(key))
                result[key] = value;
        }
        return result;
    }

    internal static string BuildSignData(SortedDictionary<string, string> parameters)
    {
        return string.Join("&", parameters
            .Where(kv => !string.IsNullOrWhiteSpace(kv.Value))
            .Select(kv => $"{WebUtility.UrlEncode(kv.Key)}={WebUtility.UrlEncode(kv.Value)}"));
    }

    internal static string Sign(string rawData, string secretKey)
    {
        var bytes = HMACSHA512.HashData(Encoding.UTF8.GetBytes(secretKey), Encoding.UTF8.GetBytes(rawData));
        return Convert.ToHexString(bytes).ToUpperInvariant();
    }
}

