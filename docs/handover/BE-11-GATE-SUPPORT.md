# BE-11 — Hỗ trợ tại cổng: tra vé theo mã/SĐT, cấp lại QR có audit

## Phạm vi (issue #31, UC19, phụ thuộc BE-10)

BE-10 đã phát hành các endpoints `POST /api/v1/gate/lookup`, QR challenge/support
và image. BE-11 bổ sung **tra cứu bằng số điện thoại hành khách** cho lookup,
giữ nguyên hợp đồng cũ (`ticketCode` vẫn dùng được) và chuẩn hoá audit.

- `GateLookupRequest` có thêm `phone` (tuỳ chọn). **Bắt buộc đúng một định danh**:
  `ticketCode`, `phone` hoặc `qrToken`; gửi nhiều hơn một hoặc không có → `400 INVALID_GATE_LOOKUP`.
- `GateLookupRules.NormalizePhone` đưa `0912...`, `+84 912...`, `84912...` về cùng
  khoá `912...`; SQL chuẩn hoá cả `AspNetUsers."PhoneNumber"` trước khi so sánh.
- Lookup vẫn trả payload tối thiểu (không QR, không SĐT, không birthDate/payment)
  và ghi `GATE_LOOKUP` audit với actor, reason và ticket id.
- Cấp lại QR (`qr-challenges` → `qr-support` → QR image) đã ở BE-10; BE-11 bổ sung
  kiểm chứng audit `REPLACE_TICKET_QR` và idempotency của request ghi.

## Bổ sung tra cứu bằng QR (15/12/2026)

`/staff/lookup` dùng chung camera và bộ đọc ảnh với soát vé tại cổng. Có thể bấm **Camera tra cứu vé**, **Chọn ảnh QR tra cứu**, chọn cách tra cứu **Mã QR**, hoặc đưa nội dung QR từ máy đọc vào ô mã vé. Ảnh được đọc tại trình duyệt. Đọc thành công chỉ điền đầu vào; nhân viên vẫn nhập lý do và bấm **Tra cứu vé**. Bắt đầu đọc mã mới xóa kết quả cũ; ảnh không đọc được không được dùng lại vé trước đó.

`POST /api/v1/gate/lookup` nhận `{ "qrToken": "M1.…", "reason": "…" }`. Backend kiểm tra cấu trúc, operator, reference vé, credential, phiên bản, key id và hash; credential bị thu hồi/thay thế không được chấp nhận. Quyền staff/membership và audit giữ nguyên. Phản hồi không chứa QR, không cấp lại QR và không ghi nhận lượt vào/ra. Vé hết hạn hoặc đã dùng vẫn có thể được tra cứu nếu credential hiện hành còn ACTIVE; đây là tra cứu hỗ trợ, không phải quyết định cho qua cổng.

## Bằng chứng (28/11/2026)

| Hạng mục | Kết quả |
| --- | --- |
| `dotnet build backend/Metro.sln -c Release --warnaserror` | 0 warning / 0 error |
| Unit test | **236 passed, 0 failed, 0 skipped** (thêm 7 test `GateLookupRulesTests`) |
| Integration test trên PostgreSQL riêng `metro_test_be11_*` (`deploy.sql` + `09_verify.sql`) | **176 passed, 0 failed, 0 skipped** (thêm 3 test) |
| 401/403 | `GateEndpointsTests.All_routes_require_staff...` phủ lookup/solutions cho anonymous, passenger và staff ngoài operator |
| Idempotency | `Verified_email_replacement_revokes_old_QR...` gửi cùng request hai lần, cùng receipt, một credential ACTIVE |
| PII | Test phone lookup khẳng định SĐT không xuất hiện trong response và `TestLogs.Messages` |

Không dùng Docker/InMemory hay DB dùng chung/production; không migration mới.
Swagger summary và Postman collection (`Audited lookup by passenger phone`)
đều đã cập nhật theo contract mới.
