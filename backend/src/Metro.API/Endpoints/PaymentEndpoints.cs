using System.Security.Cryptography;
using System.Security.Claims;
using System.Text.Json;
using FluentValidation;
using Metro.Application.Abstractions.Payment;

namespace Metro.API.Endpoints;

public static class PaymentEndpoints
{
    public static IEndpointRouteBuilder MapPaymentEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1").WithTags("Payment");
        group.AddEndpointFilter(async (context, next) =>
        {
            context.HttpContext.Response.Headers.CacheControl = "no-store, private";
            return await next(context);
        });

        group.MapPost("/payments", CreateAsync)
            .WithName("CreatePayment").RequireAuthorization()
            .Produces<PaymentResponse>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status403Forbidden);

        group.MapGet("/payments/{id:guid}", GetAsync)
            .WithName("GetPayment").RequireAuthorization()
            .Produces<PaymentResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPost("/payments/{id:guid}/retry", RetryAsync)
            .WithName("RetryPayment").RequireAuthorization()
            .Produces<RetryPaymentResult>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status409Conflict);

        // Provider-called; authenticity is proven by the VNPay secure hash over query params.
        group.MapMethods("/webhooks/vnpay", ["GET", "POST"], VnPayWebhookAsync)
            .WithName("VnPayWebhook").AllowAnonymous()
            .Produces(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest);

        return app;
    }

    private static async Task<IResult> CreateAsync(
        CreatePaymentRequest request, IValidator<CreatePaymentRequest> validator,
        IPaymentService payments, ClaimsPrincipal principal, CancellationToken cancellationToken)
    {
        var invalid = await validator.ValidateAsync(request, cancellationToken);
        if (!invalid.IsValid)
            return Results.ValidationProblem(invalid.Errors
                .GroupBy(e => e.PropertyName)
                .ToDictionary(g => g.Key, g => g.Select(e => e.ErrorMessage).ToArray()),
                statusCode: StatusCodes.Status400BadRequest);

        var result = await payments.CreateAsync(request, UserId(principal), cancellationToken);
        return Results.Created($"/api/v1/payments/{result.Id}", result);
    }

    private static async Task<IResult> GetAsync(Guid id, IPaymentService payments, ClaimsPrincipal principal, CancellationToken cancellationToken) =>
        Results.Ok(await payments.GetAsync(id, UserId(principal), cancellationToken));

    private static async Task<IResult> RetryAsync(Guid id, IPaymentService payments, ClaimsPrincipal principal, CancellationToken cancellationToken) =>
        Results.Ok(await payments.RetryAsync(id, UserId(principal), cancellationToken));

    private static async Task<IResult> VnPayWebhookAsync(
        HttpRequest request, IPaymentService payments, IPaymentGateway gateway, CancellationToken cancellationToken)
    {
        // VNPay IPN/return sends signed params in the query string.
        var raw = request.QueryString.HasValue ? request.QueryString.Value!.TrimStart('?') : string.Empty;
        if (string.IsNullOrWhiteSpace(raw) && request.HasFormContentType)
        {
            var form = await request.ReadFormAsync(cancellationToken);
            raw = string.Join("&", form.Select(kv => $"{Uri.EscapeDataString(kv.Key)}={Uri.EscapeDataString(kv.Value.ToString())}"));
        }
        var signature = request.Query["vnp_SecureHash"].ToString();
        if (string.IsNullOrWhiteSpace(signature))
            throw new PaymentException("INVALID_WEBHOOK_SIGNATURE", StatusCodes.Status401Unauthorized, "Webhook signature is missing.");
        if (!gateway.VerifySignature(raw, signature))
            throw new PaymentException("INVALID_WEBHOOK_SIGNATURE", StatusCodes.Status401Unauthorized, "Webhook signature is invalid.");

        var parameters = ParseQuery(raw);
        var responseCode = GetParam(parameters, "vnp_ResponseCode");
        var transactionStatus = GetParam(parameters, "vnp_TransactionStatus");
        if (responseCode != "00" || transactionStatus != "00")
            return Results.Ok(new { RspCode = "00", Message = "Confirm Success" });

        if (!Guid.TryParse(GetParam(parameters, "vnp_OrderInfo").Replace("paymentId=", string.Empty, StringComparison.OrdinalIgnoreCase), out var paymentId))
            throw new PaymentException("INVALID_WEBHOOK_PAYLOAD", StatusCodes.Status400BadRequest, "Webhook payload is missing a valid payment id.");
        if (!long.TryParse(GetParam(parameters, "vnp_Amount"), out var rawAmount) || rawAmount % 100 != 0)
            throw new PaymentException("INVALID_WEBHOOK_PAYLOAD", StatusCodes.Status400BadRequest, "Webhook payload has an invalid amount.");

        var callback = new PaymentCallback(
            GetParam(parameters, "vnp_TransactionNo"),
            GetParam(parameters, "vnp_TxnRef"),
            paymentId,
            rawAmount / 100,
            "VND",
            Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(raw))).ToLowerInvariant(),
            raw);

        var issued = await payments.HandleWebhookAsync(callback, cancellationToken);
        return Results.Ok(new { RspCode = "00", Message = "Confirm Success", issuedTickets = issued });
    }

    private static string UserId(ClaimsPrincipal principal) =>
        principal.FindFirstValue(ClaimTypes.NameIdentifier)
        ?? principal.FindFirstValue("sub")
        ?? throw new PaymentException("UNAUTHENTICATED", StatusCodes.Status401Unauthorized, "Missing subject claim.");

    private static Dictionary<string, string> ParseQuery(string raw)
    {
        var result = new Dictionary<string, string>(StringComparer.Ordinal);
        var query = raw.TrimStart('?');
        if (string.IsNullOrWhiteSpace(query)) return result;
        foreach (var pair in query.Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var index = pair.IndexOf('=');
            if (index <= 0) continue;
            var key = Uri.UnescapeDataString(pair[..index].Replace("+", " "));
            var value = Uri.UnescapeDataString(pair[(index + 1)..].Replace("+", " "));
            result[key] = value;
        }
        return result;
    }

    private static string GetParam(IReadOnlyDictionary<string, string> values, string name) =>
        values.TryGetValue(name, out var value) && !string.IsNullOrWhiteSpace(value)
            ? value
            : throw new KeyNotFoundException(name);
}
