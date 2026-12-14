using System.Net;
using System.Security.Cryptography;
using System.Text;
using Metro.Application.Abstractions.Payment;
using Metro.Infrastructure.Payments;
using Microsoft.Extensions.Options;

namespace Metro.UnitTests.Payment;

public sealed class VnPayPaymentGatewayTests
{
    private const string Secret = "test-webhook-secret";

    private static VnPayPaymentGateway Gateway() => new(
        Options.Create(new VnPayOptions
        {
            TmnCode = "TMNCODE",
            HashSecret = Secret,
            BaseUrl = "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
            ReturnUrl = "http://localhost:5173/payment/result",
            IpnUrl = "https://example.test/api/v1/webhooks/vnpay",
        }),
        new FixedTimeProvider(new DateTimeOffset(2026, 1, 2, 3, 4, 5, TimeSpan.Zero)));

    [Fact]
    public async Task CreateTransactionAsync_builds_signed_checkout_url()
    {
        var gateway = Gateway();
        var paymentId = Guid.Parse("11111111-1111-1111-1111-111111111111");

        var (reference, checkoutUrl) = await gateway.CreateTransactionAsync(paymentId, "PAY-001", 15000, "idem-1", CancellationToken.None);

        Assert.Equal("PAY-001", reference);
        Assert.NotNull(checkoutUrl);
        Assert.Contains("https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?", checkoutUrl);
        Assert.Contains("vnp_TxnRef=PAY-001", checkoutUrl);
        Assert.Contains("vnp_Amount=1500000", checkoutUrl);
        Assert.Contains("vnp_SecureHash=", checkoutUrl);
        Assert.True(gateway.VerifySignature(checkoutUrl!.Split('?', 2)[1], ExtractHash(checkoutUrl)));
    }

    [Fact]
    public void VerifySignature_accepts_exact_hash_and_rejects_tampered_query()
    {
        var gateway = Gateway();
        var signed = BuildSignedQuery(new Dictionary<string, string>
        {
            ["vnp_Amount"] = "1500000",
            ["vnp_OrderInfo"] = "paymentId=11111111-1111-1111-1111-111111111111",
            ["vnp_ResponseCode"] = "00",
            ["vnp_TransactionNo"] = "evt-1",
            ["vnp_TransactionStatus"] = "00",
            ["vnp_TxnRef"] = "idem-1",
        }, Secret);
        var signature = ExtractHash("https://x.test/?" + signed);

        Assert.True(gateway.VerifySignature(signed, signature));
        Assert.False(gateway.VerifySignature(signed.Replace("1500000", "1500100", StringComparison.Ordinal), signature));
        Assert.False(gateway.VerifySignature(signed, "BAD"));
        Assert.False(gateway.VerifySignature(signed, string.Empty));
    }

    private static string ExtractHash(string url)
    {
        var query = url.Split('?', 2)[1];
        var pair = query.Split('&').Single(x => x.StartsWith("vnp_SecureHash=", StringComparison.Ordinal));
        return Uri.UnescapeDataString(pair["vnp_SecureHash=".Length..]);
    }

    private static string BuildSignedQuery(IDictionary<string, string> parameters, string secret)
    {
        var sorted = new SortedDictionary<string, string>(parameters, StringComparer.Ordinal);
        var signData = string.Join("&", sorted.Where(kv => !string.IsNullOrWhiteSpace(kv.Value))
            .Select(kv => $"{WebUtility.UrlEncode(kv.Key)}={WebUtility.UrlEncode(kv.Value)}"));
        var hash = Convert.ToHexString(HMACSHA512.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(signData))).ToUpperInvariant();
        return $"{signData}&vnp_SecureHash={WebUtility.UrlEncode(hash)}";
    }

    private sealed class FixedTimeProvider(DateTimeOffset utcNow) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => utcNow;
    }
}
