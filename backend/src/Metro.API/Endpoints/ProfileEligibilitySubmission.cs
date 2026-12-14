using System.Globalization;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Metro.Application.Abstractions.Auth;
using Metro.Application.Abstractions.Storage;
using Metro.Application.Fare;
using Metro.Domain.Entities.Identity;
using Metro.Infrastructure.Identity;
using Metro.Infrastructure.Persistence.Context;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.EntityFrameworkCore;

namespace Metro.API.Endpoints;

public static partial class ProfileEndpoints
{
    private static Task<bool> HasActiveEligibilityAsync(ApplicationDbContext db, string userId, Guid? except, CancellationToken ct)
        => db.EligibilityEvidence.AnyAsync(x => x.UserId == userId && x.Id != except && x.DeletedAt == null &&
            (x.Status == "PENDING" || x.Status == "NEEDS_INFO" || x.Status == "VERIFIED" && (x.ValidTo == null || x.ValidTo >= Today)), ct);

    private static async Task<IResult?> SetCitizenIdAsync(string citizenId, UserProfile profile, ApplicationDbContext db,
        CitizenIdentityProtection protection, CancellationToken ct)
    {
        if (!Regex.IsMatch(citizenId, "^[0-9]{12}$", RegexOptions.CultureInvariant))
            return Invalid("INVALID_CITIZEN_ID", "CCCD phải gồm đúng 12 chữ số.");
        if (!protection.IsConfigured)
            return Results.Problem(statusCode: 503, detail: "Chưa cấu hình khóa bảo vệ CCCD.", extensions: new Dictionary<string, object?> { ["code"] = "CITIZEN_ID_NOT_CONFIGURED" });
        var hash = protection.LookupHash(citizenId);
        if (profile.CitizenIdLookupHash == hash) return null;
        if (await IdentityLockedAsync(db, profile, ct) || await HasActiveEligibilityAsync(db, profile.UserId, null, ct))
            return Conflict("CITIZEN_ID_LOCKED", "Không thể đổi CCCD khi hồ sơ ưu tiên đang hoạt động hoặc danh tính đã được xác minh.");
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({hash}, 5))", ct);
        if (await db.UserProfiles.AnyAsync(x => x.UserId != profile.UserId && x.CitizenIdLookupHash == hash, ct))
            return Conflict("CITIZEN_ID_ALREADY_USED", "CCCD đã được sử dụng cho tài khoản khác.");
        profile.CitizenIdCiphertext = protection.Encrypt(citizenId);
        profile.CitizenIdLookupHash = hash;
        profile.CitizenIdLast4 = citizenId[^4..];
        profile.CitizenIdVerifiedAt = null;
        profile.UpdatedAt = DateTime.UtcNow;
        return null;
    }

    private static async Task<IResult> SubmitEligibilityAsync(HttpRequest http, ClaimsPrincipal principal,
        ApplicationDbContext db, CitizenIdentityProtection protection, ICitizenRegistry registry,
        IObjectStorage storage, ILoggerFactory loggers, CancellationToken ct)
    {
        if (!http.HasFormContentType) return Invalid("MULTIPART_REQUIRED", "Gửi thông tin cùng ảnh minh chứng bằng multipart/form-data.");
        if (http.ContentLength > MaxEvidenceFiles * MaxEvidenceBytes + 65536) return TooLarge();
        var sizeFeature = http.HttpContext.Features.Get<IHttpMaxRequestBodySizeFeature>();
        if (sizeFeature is { IsReadOnly: false }) sizeFeature.MaxRequestBodySize = MaxEvidenceFiles * MaxEvidenceBytes + 65536;
        IFormCollection form;
        try { form = await http.ReadFormAsync(ct); }
        catch (InvalidDataException) { return Invalid("INVALID_EVIDENCE_FILE", "Ảnh minh chứng không hợp lệ hoặc quá lớn."); }
        var category = form["category"].ToString();
        var citizenId = form["citizenId"].ToString().Trim();
        var errors = new Dictionary<string, string[]>();
        if (!Categories.Contains(category)) errors["category"] = ["Vui lòng chọn nhóm ưu đãi hợp lệ."];
        var startValid = DateOnly.TryParseExact(form["validFrom"], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var start);
        if (!startValid) errors["validFrom"] = ["Vui lòng chọn hiệu lực từ."];
        else if (category == "ELDERLY" && start < Today) errors["validFrom"] = ["Ngày bắt đầu hiệu lực không được trước hôm nay."];
        DateOnly? end = null;
        if (category != "ELDERLY")
        {
            if (!DateOnly.TryParseExact(form["validTo"], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsedEnd))
                errors["validTo"] = ["Vui lòng chọn hiệu lực đến."];
            else if (parsedEnd < Today || startValid && parsedEnd < start)
                errors["validTo"] = ["Ngày hết hiệu lực phải từ ngày bắt đầu và không trước hôm nay."];
            else end = parsedEnd;
        }
        if (category != "CHILD_UNDER_6" && citizenId.Length == 0) errors["citizenId"] = ["Vui lòng nhập CCCD."];
        else if (citizenId.Length > 0 && !Regex.IsMatch(citizenId, "^[0-9]{12}$", RegexOptions.CultureInvariant))
            errors["citizenId"] = ["CCCD phải gồm đúng 12 chữ số."];
        if (category != "ELDERLY" && form.Files.Count == 0)
            errors["files"] = [category == "CHILD_UNDER_6" ? "Vui lòng tải ảnh giấy khai sinh." : "Vui lòng tải ảnh thẻ học sinh/sinh viên."];
        if (category == "ELDERLY" && form.Files.Count > 0) errors["files"] = ["Người cao tuổi không cần ảnh minh chứng."];
        if (errors.Count > 0) return Results.ValidationProblem(errors, detail: "Vui lòng bổ sung các thông tin bắt buộc.", extensions: new Dictionary<string, object?> { ["code"] = "ELIGIBILITY_INFORMATION_REQUIRED" });
        var (uploads, uploadError) = await ValidateUploadsAsync(form.Files, ct);
        if (uploadError is not null) return uploadError;
        // IDs survive execution-strategy retries; any uncommitted objects are compensated below.
        var requestId = Guid.NewGuid();
        var attachmentIds = uploads.Select(_ => Guid.NewGuid()).ToArray();
        var storedKeys = new List<string>();
        try
        {
            return await ForUserAsync(db, UserId(principal), async () =>
            {
                var replay = await Requests(db).SingleOrDefaultAsync(x => x.Id == requestId, ct);
                if (replay is not null) return Results.Created($"/api/v1/me/eligibility/{requestId}", ToResponse(replay));
                var profile = await db.UserProfiles.SingleOrDefaultAsync(x => x.UserId == UserId(principal), ct);
                if (profile is null) return Missing();
                if (await HasActiveEligibilityAsync(db, profile.UserId, null, ct))
                    return Conflict("ELIGIBILITY_ALREADY_ACTIVE", "Bạn đã có một hồ sơ ưu tiên đang hoạt động.");
                var age = FareRules.CalculateAgeYears(profile.BirthDate, start);
                if (profile.BirthDate > start || category == "ELDERLY" && age < 60 || category == "CHILD_UNDER_6" && age >= 6)
                    return Invalid("AGE_NOT_ELIGIBLE", "Ngày sinh đã đăng ký không đáp ứng điều kiện tuổi của nhóm ưu đãi.");
                CitizenMatch match = CitizenMatch.Unavailable;
                if (citizenId.Length > 0)
                {
                    match = await registry.MatchAsync(citizenId, profile.FullName, profile.BirthDate, ct);
                    if (match == CitizenMatch.NotFound)
                        return Results.Problem(statusCode: 422, detail: "không tìm thấy thông tin hành khách", extensions: new Dictionary<string, object?> { ["code"] = "CITIZEN_ID_NOT_FOUND" });
                    var citizenError = await SetCitizenIdAsync(citizenId, profile, db, protection, ct);
                    if (citizenError is not null) return citizenError;
                    if (match == CitizenMatch.Matched) profile.CitizenIdVerifiedAt = DateTime.UtcNow;
                    db.AuditLogs.Add(Audit(principal, "PROFILE_CITIZEN_ID_SUBMITTED", "user_profiles", profile.UserId, ["citizen_id"], null, HashProfile(profile, null)));
                }
                // The registry proves identity/age, not student status or a birth certificate.
                var approved = category == "ELDERLY" && match == CitizenMatch.Matched;
                var item = new EligibilityEvidence
                {
                    Id = requestId, UserId = profile.UserId, Category = category, ValidFrom = start, ValidTo = end,
                    Status = approved ? "VERIFIED" : "PENDING", VerificationSource = approved ? "REGISTRY" : "MANUAL",
                    DecidedAt = approved ? DateTime.UtcNow : null,
                    DecisionReason = approved ? "Thông tin hành khách khớp dữ liệu đối chiếu CCCD."
                        : match == CitizenMatch.Matched ? "Danh tính đã được đối chiếu CCCD; minh chứng chờ quản trị viên kiểm tra."
                        : citizenId.Length > 0 ? "Chưa kết nối được DB đối chiếu CCCD; hồ sơ chờ quản trị viên kiểm tra." : null,
                };
                for (var i = 0; i < uploads.Count; i++)
                {
                    var upload = uploads[i];
                    var attachment = new EligibilityAttachment
                    {
                        Id = attachmentIds[i], RequestId = requestId, Slot = i + 1, FileName = upload.Name,
                        ContentType = upload.Type, Size = upload.Bytes.Length,
                        Sha256 = Convert.ToHexStringLower(SHA256.HashData(upload.Bytes)),
                        ObjectKey = $"eligibility/{requestId:N}/{attachmentIds[i]:N}{upload.Extension}",
                    };
                    storedKeys.Add(attachment.ObjectKey);
                    using var content = new MemoryStream(upload.Bytes, writable: false);
                    await storage.PutAsync(attachment.ObjectKey, content, upload.Type, ct);
                    item.Attachments.Add(attachment);
                }
                if (approved) item.Decisions.Add(new EligibilityDecision
                {
                    RequestId = requestId, Status = "VERIFIED", Reason = item.DecisionReason!,
                    ValidFrom = start, ValidTo = end,
                });
                db.EligibilityEvidence.Add(item);
                db.AuditLogs.Add(Audit(principal, approved ? "ELIGIBILITY_AUTO_VERIFIED" : "ELIGIBILITY_SUBMITTED", EntityType,
                    requestId.ToString(), ["category", "valid_from", "valid_to", "status", "attachments"], null, HashEvidence(item)));
                await db.SaveChangesAsync(ct);
                if (approved) await NotifyDecisionAsync(db, item, ct);
                return Results.Created($"/api/v1/me/eligibility/{requestId}", ToResponse(item));
            }, ct);
        }
        finally
        {
            await CleanupUploadsAsync(storedKeys, db, storage, loggers);
        }
    }

    private static async Task CleanupUploadsAsync(IEnumerable<string> storedKeys, ApplicationDbContext db, IObjectStorage storage, ILoggerFactory loggers)
    {
        foreach (var key in storedKeys.Distinct(StringComparer.Ordinal))
        {
            // A lost commit acknowledgement may have persisted the reference.
            try
            {
                using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
                if (!await db.Set<EligibilityAttachment>().AsNoTracking().AnyAsync(x => x.ObjectKey == key, timeout.Token))
                    await storage.DeleteAsync(key, timeout.Token);
            }
            catch { loggers.CreateLogger("ProfileEvidence").LogWarning("Evidence cleanup requires a retry; no document data is logged."); }
        }
    }

    private static Task<IResult> DeleteEligibilityAsync(Guid id, ClaimsPrincipal principal, ApplicationDbContext db, CancellationToken ct)
        => ForUserAsync(db, UserId(principal), async () =>
        {
            var item = await db.EligibilityEvidence.Include(x => x.Decisions).Include(x => x.Attachments)
                .SingleOrDefaultAsync(x => x.Id == id && x.UserId == UserId(principal), ct);
            if (item is null) return Missing();
            if (item.DeletedAt is not null) return Results.NoContent();
            var before = HashEvidence(item);
            item.DeletedAt = item.UpdatedAt = DateTime.UtcNow;
            item.Status = "REVOKED";
            item.DecidedAt = item.DeletedAt;
            item.DecidedByUserId = UserId(principal);
            item.DecisionReason = "Hành khách đã xóa yêu cầu; ngừng ưu đãi cho lần mua vé tiếp theo.";
            var history = new EligibilityDecision { RequestId = id, Status = "REVOKED", Reason = item.DecisionReason,
                ActorUserId = UserId(principal), ValidFrom = item.ValidFrom, ValidTo = item.ValidTo };
            item.Decisions.Add(history);
            db.Set<EligibilityDecision>().Add(history);
            db.AuditLogs.Add(Audit(principal, "ELIGIBILITY_DELETED", EntityType, id.ToString(), ["deleted_at", "status"], before, HashEvidence(item)));
            await db.SaveChangesAsync(ct);
            await NotifyDecisionAsync(db, item, ct);
            return Results.NoContent();
        }, ct);

    private static async Task NotifyDecisionAsync(ApplicationDbContext db, EligibilityEvidence item, CancellationToken ct)
    {
        var payload = System.Text.Json.JsonSerializer.Serialize(new { requestId = item.Id, status = item.Status });
        foreach (var channel in new[] { "IN_APP", "EMAIL_MOCK" })
            await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO metro.notifications (recipient_user_id, notification_type, channel, template_code, content_reference, mandatory) VALUES ({item.UserId}, 'ELIGIBILITY_DECISION', {channel}, 'ELIGIBILITY_DECISION', CAST({payload} AS jsonb), true)", ct);
    }
    private static async Task<(List<(byte[] Bytes, string Type, string Extension, string Name)> Uploads, IResult? Error)> ValidateUploadsAsync(IFormFileCollection files, CancellationToken ct)
    {
        if (files.Count > MaxEvidenceFiles) return ([], Invalid("INVALID_EVIDENCE_FILE", "Mỗi hồ sơ chấp nhận tối đa 3 ảnh."));
        var uploads = new List<(byte[] Bytes, string Type, string Extension, string Name)>();
        foreach (var file in files)
        {
            if (file.Length > MaxEvidenceBytes) return (uploads, TooLarge());
            if (file.Length <= 0 || !AllowedTypes.Contains(file.ContentType)) return (uploads, Invalid("INVALID_EVIDENCE_FILE", "Chỉ chấp nhận ảnh JPG hoặc PNG."));
            var validated = await ReadAndValidateAsync(file, ct);
            if (validated is null) return (uploads, Invalid("FILE_CONTENT_MISMATCH", "File content does not match the declared type."));
            var safeName = Path.GetFileName(file.FileName.Replace('\\', '/'));
            if (string.IsNullOrWhiteSpace(safeName) || safeName.Length > 200 || safeName.Any(char.IsControl)) return (uploads, Invalid("INVALID_FILE_NAME", "File name is invalid."));
            var extension = Path.GetExtension(safeName).ToLowerInvariant();
            if (extension != validated.Value.Extension && !(validated.Value.Extension == ".jpg" && extension == ".jpeg"))
                return (uploads, Invalid("FILE_CONTENT_MISMATCH", "File extension does not match the document format."));
            uploads.Add((validated.Value.Bytes, validated.Value.Type, validated.Value.Extension, safeName));
        }
        return (uploads, null);
    }
}
