namespace Metro.Application.Abstractions.Payment;

/// <summary>BE-08 contracts: POST /payments, /payments/{id}/retry, /webhooks/vnpay.</summary>
public sealed record CreatePaymentRequest(Guid OrderId, string? IdempotencyKey, int? OrderVersion = null);
public sealed record PaymentResponse(
    Guid Id, Guid OrderId, string PaymentCode, string Provider, string Status,
    long AmountMinor, string Currency, string? ProviderPaymentReference, string IdempotencyKey,
    DateTimeOffset InitiatedAt, string? CheckoutUrl, int? AttemptNumber = null, DateTimeOffset? WaitExpiresAt = null);

public sealed record RetryPaymentResult(PaymentResponse Payment, bool Retried);

/// <summary>Parsed, verified provider callback. All fields come from the signed provider body.</summary>
public sealed record PaymentCallback(
    string ProviderEventId, string EventIdempotencyKey, Guid PaymentId,
    long AmountMinor, string Currency, string PayloadHash, string RawBody);

public interface IPaymentService
{
    Task<PaymentResponse> CreateAsync(CreatePaymentRequest request, string userId, CancellationToken cancellationToken);
    Task<PaymentResponse> GetAsync(Guid paymentId, string userId, CancellationToken cancellationToken);
    Task<RetryPaymentResult> RetryAsync(Guid paymentId, string userId, CancellationToken cancellationToken);
    Task<int> HandleWebhookAsync(PaymentCallback callback, CancellationToken cancellationToken);
}

/// <summary>Outbound gateway + webhook signature check. Implementation owns provider HTTP details.</summary>
public interface IPaymentGateway
{
    /// <summary>Returns a provider reference and optional hosted-checkout URL.</summary>
    Task<(string ProviderReference, string? CheckoutUrl)> CreateTransactionAsync(
        Guid paymentId, string paymentCode, long amountMinor, string idempotencyKey, CancellationToken cancellationToken);

    /// <summary>True when the provider signature covers the exact raw body bytes received.</summary>
    bool VerifySignature(string rawBody, string signature);
}

public sealed class PaymentException(string code, int status, string message) : Exception(message)
{
    public string Code { get; } = code;
    public int Status { get; } = status;
}

public sealed class VnPayOptions
{
    public string Provider { get; set; } = "VNPAY_SANDBOX";
    public string BaseUrl { get; set; } = "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html";
    public string TmnCode { get; set; } = string.Empty;
    public string HashSecret { get; set; } = string.Empty;
    public string ReturnUrl { get; set; } = "http://localhost:5173/payment/result";
    public string IpnUrl { get; set; } = string.Empty;
    public string Version { get; set; } = "2.1.0";
    public string Locale { get; set; } = "vn";
    public string CurrencyCode { get; set; } = "VND";
}
