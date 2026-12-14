# Tổng hợp API Backend — Metro Ticket Management System (Dùng cho Figma & Đồng bộ FE)

> Tài liệu đối chiếu trực tiếp từ source code `backend/src/Metro.API/Endpoints/*` và `backend/src/Metro.Application/Abstractions/*`.  
> Dùng để thiết kế/tinh chỉnh prototype trên **Figma** và giúp các thành viên **FE** đồng bộ contract, tránh gọi sai route hoặc lệch payload.

---

## 1. Quy ước chung

| Hạng mục | Quy ước thực tế trong Backend |
|---|---|
| **Base URL (Local Dev)** | `http://localhost:5192` (`VITE_API_BASE_URL`) |
| **Prefix API** | `/api/v1` (trừ `/health`, `/health/live`) |
| **Authentication** | Header `Authorization: Bearer <accessToken>` (JWT) |
| **Idempotency-Key** | Bắt buộc trên các thao tác ghi Booking (`/api/v1/orders*`) và `POST /api/v1/orders/{id}/issue-free`: **8–120 ký tự ASCII hiển thị, không khoảng trắng**. Hỗ trợ replay trên các endpoint Admin ghi (`IdempotencyEndpointFilter`, 1–128 ký tự). Cùng key + cùng payload → trả lại response cũ; cùng key + khác payload → `409 Conflict`. |
| **Format lỗi (Error)** | Chuẩn **RFC 9457 `ProblemDetails`** (`status`, `title`, `detail`, `code`). |
| **Múi giờ nghiệp vụ** | `UTC+7` (`Asia/Ho_Chi_Minh`) cho `serviceDate` / `travelDate`. |
| **Tiền tệ** | Đơn vị nhỏ nhất `Minor` (VND nguyên đồng, ví dụ `15000`). |
| **CORS mặc định** | `http://localhost:5173` (`Frontend:AllowedOrigins`). |

---

## 2. Luồng màn hình chính cho Figma & FE-04 (Mua vé → Thanh toán → Kết quả)

```text
[Bước 1: Chọn vé & Hành trình]
   ├─ (Public) GET /api/v1/lines?operatorCode=...
   ├─ (Public) GET /api/v1/stations?lineId=...&operatorCode=...
   ├─ (Public) GET /api/v1/journeys?originStationId=...&destinationStationId=...&operatorCode=...
   └─ (Public/Auth) GET /api/v1/fares/quote?... (xem giá dự kiến trước khi tạo đơn)
          │
          ▼ Nhấn "Tiếp tục"
[Bước 2: Tạo đơn & Xác nhận]
   ├─ POST /api/v1/orders?operatorCode=...  (Header: Idempotency-Key) -> status: DRAFT
   ├─ (Nếu sửa đơn) PUT /api/v1/orders/{id} (Header: Idempotency-Key) -> tăng orderVersion
   ├─ (Nếu mua hộ người khác) Người nhận xác nhận qua POST /api/v1/orders/{id}/consent
   ├─ (Nếu hủy đơn chưa thu) DELETE /api/v1/orders/{id}?orderVersion=... (Header: Idempotency-Key)
   └─ Nhấn "Xác nhận": POST /api/v1/orders/{id}/confirm (Header: Idempotency-Key)
          │
          ├──► Nếu trẻ dưới 6 tuổi miễn phí (isFreeChild = true / totalMinor = 0):
          │       └─ Tự phát hành miễn phí -> status: PENDING_ISSUE / ISSUED
          │          (hoặc POST /api/v1/orders/{id}/issue-free) -> sang [Bước 4: Kết quả]
          │
          └──► Nếu có phí (totalMinor > 0):
                  └─ POST /api/v1/payments -> nhận id (paymentId), checkoutUrl, attemptNumber, waitExpiresAt (5 phút)
                         │
                         ▼
[Bước 3: Thanh toán MoMo & Polling]
   ├─ Mở checkoutUrl hoặc hiển thị QR / thông tin thanh toán + đếm ngược waitExpiresAt
   ├─ Polling định kỳ: GET /api/v1/payments/{paymentId}
   └─ (Backend nhận callback từ MoMo qua POST /api/v1/webhooks/momo)
          │
          ▼
[Bước 4: Kết quả & Vé điện tử]
   ├─ Nếu SUCCEEDED:
   │    ├─ GET /api/v1/tickets?operatorCode=...
   │    ├─ GET /api/v1/tickets/{ticketId}
   │    ├─ GET /api/v1/tickets/{ticketId}/qr  (trả về image/png)
   │    └─ GET /api/v1/orders/{orderId}/suggestion (Gợi ý chuyến — holdsCapacity: false)
   │
   └─ Nếu FAILED / EXPIRED / CANCELLED (tối đa 3 lần thử / đơn):
        ├─ Khi số lần thử < 3: Nút "Thanh toán lại" -> POST /api/v1/payments/{paymentId}/retry (KHÔNG tạo đơn mới)
        └─ Khi đủ 3 lần hoặc muốn bỏ: Hủy đơn chưa thu (DELETE /api/v1/orders/{id}?orderVersion=...) hoặc tạo đơn mới
```

---

## 3. Danh sách toàn bộ API theo Module

### 3.1. Auth (`/api/v1/auth`) — Công khai trừ `/me`

| Method | Endpoint | Auth | Request Body / Query | Response chính |
|---|---|---|---|---|
| `POST` | `/api/v1/auth/register` | Public | `{ email, password, fullName, birthDate }` (`YYYY-MM-DD`) | `201`: `{ userId, devVerificationCode }` |
| `POST` | `/api/v1/auth/verify-email` | Public | `{ email, code }` | `204 No Content` |
| `POST` | `/api/v1/auth/login` | Public | `{ email, password }` | `200`: `{ accessToken, refreshToken, expiresAt }` |
| `POST` | `/api/v1/auth/refresh` | Public | `{ refreshToken }` | `200`: `{ accessToken, refreshToken, expiresAt }` |
| `POST` | `/api/v1/auth/logout` | Public | `{ refreshToken }` | `204 No Content` |
| `GET` | `/api/v1/auth/me` | JWT | — | `200`: `{ userId, email, fullName, roles[], profileStatus }` |

---

### 3.2. Profile & Đối tượng ưu đãi (`/api/v1/me`, `/api/v1/eligibility`)

**Phía Hành khách (`RequireAuthorization`):**

| Method | Endpoint | Mô tả | Request | Response |
|---|---|---|---|---|
| `GET` | `/api/v1/me` | Xem hồ sơ cá nhân | — | `{ fullName, birthDate, locale, emailNotifications, citizenIdLast4, bankCode, bankAccountLast4, bankHolderName, status, updatedAt, email, phoneNumber, identityFieldsLocked }` |
| `PUT` | `/api/v1/me` | Cập nhật hồ sơ | `{ fullName, locale, emailNotifications, birthDate?, phoneNumber?, email? }` | `ProfileResponse` |
| `GET` | `/api/v1/me/eligibility` | Danh sách hồ sơ ưu đãi của tôi | — | `EvidenceResponse[]` |
| `GET` | `/api/v1/me/eligibility/{id}` | Chi tiết 1 hồ sơ ưu đãi | — | `EvidenceResponse` |
| `POST` | `/api/v1/me/eligibility` | Tạo đơn xin ưu đãi | `{ category: "STUDENT" \| "ELDERLY", validFrom?, validTo? }` | `201`: `EvidenceResponse` |
| `POST` | `/api/v1/me/eligibility/{id}/evidence` | Upload minh chứng (tối đa 3 file, ≤ 5 MiB/file, JPG/PNG/PDF) | `multipart/form-data` (`?replaceEvidenceId=` tùy chọn) | `EvidenceResponse` |
| `GET` | `/api/v1/me/eligibility/{id}/evidence` | Tải lại file minh chứng của mình | `?evidenceId=` (tùy chọn) | File stream |

**Phía Admin duyệt hồ sơ (`RequireAuthorization("Admin")`):**

| Method | Endpoint | Mô tả | Request / Query |
|---|---|---|---|
| `GET` | `/api/v1/eligibility/` | Danh sách chờ duyệt | `?status=&page=1&pageSize=20` |
| `GET` | `/api/v1/eligibility/{id}` | Chi tiết hồ sơ duyệt | — |
| `GET` | `/api/v1/eligibility/{id}/evidence` | Tải file minh chứng | `?evidenceId=` |
| `POST` | `/api/v1/eligibility/{id}/decision` | Duyệt / từ chối / yêu cầu bổ sung / thu hồi | `{ decision: "VERIFIED" \| "REJECTED" \| "REVOKED" \| "NEEDS_INFO", reason, validFrom?, validTo?, documentBirthDate? }` |
| `PUT` | `/api/v1/eligibility/{id}/hold` | Bật/tắt giữ minh chứng | `{ hold: boolean, reason }` |

---

### 3.3. Catalog & Tra cứu giá công khai (`/api/v1`, `AllowAnonymous`)

| Method | Endpoint | UC | Query Params | Response chính |
|---|---|---|---|---|
| `GET` | `/api/v1/lines` | UC07 | `status?`, `operatorCode?` | `{ operatorCode, dataAsOf, lines: [{ id, code, name, status, openedOn, stationCount, updatedAt, stops[] }] }` |
| `GET` | `/api/v1/stations` | UC07 | `lineId?`, `status?`, `search?`, `operatorCode?` | `{ operatorCode, dataAsOf, stations: [{ id, code, name, stationType, status, latitude, longitude, minTransferSeconds, isInterchange, lines[] }] }` |
| `GET` | `/api/v1/journeys` | UC08 | `originStationId`, `destinationStationId`, `operatorCode?` | `{ operatorCode, origin, destination, dataAsOf, options: [{ optionIndex, segmentCount, transferCount, estimatedDurationSeconds, estimatedDurationMinutes, totalDistanceMeters, legs[], transfers[] }] }` |
| `GET` | `/api/v1/service-status` | UC10 | `lineId?`, `stationId?`, `operatorCode?` | `{ operatorCode, overallStatus, dataAsOf, etaAvailable, lines[], stations[], activeIncidents[], notices[], etaUpdates[] }` |
| `GET` | `/api/v1/metro/stations/{stationId}/reference` | UC07 | `operatorCode?` | `{ operatorCode, dataAsOf, stationId, stationCode, stationName, amenities: [{ code, name, isAvailable, note }], exits: [{ exitCode, name }], images: [{ url, altText }], busRoutes: [{ code, name, directionNote }], pois: [{ slug, name, address, thumbnailUrl, categoryCode, categoryName, categoryIconUrl, openingHours[] }] }` |
| `GET` | `/api/v1/fares/quote` | UC09 | `ticketProductId?`, `productCode?`, `originStationId?`, `destinationStationId?`, `travelDate?`, `eligibilityGroup?`, `paymentChannel?`, `birthDate?`, `farePolicyVersionId?`, `scopeKey?`, `operatorCode?` | `{ operatorCode, quotedAtUtc, isReferenceQuote, farePolicy, product, journey?, baseAmountMinor, discountAmountMinor, totalAmountMinor, currency, requestedEligibilityGroup, appliedEligibilityGroup, pricingSource, isFreeTicket, fallbackToOrdinary, verificationRequired, eligibilityNote }` |

> **Lưu ý cho Figma / FE:** Hiện backend **chưa** có endpoint public `GET /api/v1/products` (chỉ có `GET /api/v1/admin/products` cho Admin). Khi cần hiển thị giá/thông tin sản phẩm vé cho hành khách, FE dùng `GET /api/v1/fares/quote` (theo `productCode` hoặc `ticketProductId`), hoặc cần bổ sung public products endpoint nếu muốn lấy danh sách động.

---

### 3.4. Booking / Orders (`/api/v1/orders`, `RequireAuthorization`)

> Tất cả endpoint ghi dưới đây yêu cầu header `Idempotency-Key` (8–120 ký tự ASCII, không khoảng trắng) và trả `Cache-Control: no-store, private`.

| Method | Endpoint | Mô tả | Request | Response / Status |
|---|---|---|---|---|
| `POST` | `/api/v1/orders?operatorCode=...` | Tạo đơn nháp (phiên bản 1) | `BookingSelection`: `{ ticketProductId, beneficiaryUserId?, beneficiaryEmail?, serviceDate?, originStationId?, destinationStationId?, journeyOptionIndex?, eligibilityGroup: "ORDINARY" \| "STUDENT" \| "ELDERLY" \| "CHILD_UNDER_6" }` | `201`: `BookingResponse` |
| `GET` | `/api/v1/orders/{id}` | Xem chi tiết đơn (người đặt hoặc người nhận) | — | `200`: `BookingResponse` |
| `PUT` | `/api/v1/orders/{id}` | Sửa đơn trước khi thanh toán (tăng `orderVersion`) | `{ orderVersion, selection: BookingSelection }` | `200`: `BookingResponse` |
| `POST` | `/api/v1/orders/{id}/confirm` | Xác nhận giá & phiên bản; nếu trẻ `<6` hợp lệ tự gọi `issue_free_order` | `{ orderVersion, expectedTotalMinor }` | `200`: `BookingResponse` (`PENDING_PAYMENT` hoặc `PENDING_ISSUE` nếu miễn phí) |
| `GET` | `/api/v1/orders/consents?page=1` | Người được mua hộ xem các lời mời chờ xác nhận | `?page=1` | `200`: Danh sách lời mời |
| `POST` | `/api/v1/orders/{id}/consent` | Phản hồi lời mời mua hộ | `{ orderVersion, consentId, decision: "ACCEPT" \| "DECLINE" \| "WITHDRAW" }` | `200`: `BookingResponse` |
| `DELETE` | `/api/v1/orders/{id}?orderVersion=...` | Hủy đơn chưa thu (chặn nếu payment đang xử lý/chưa rõ) | Query `orderVersion`, Header `Idempotency-Key` | `200`: `BookingResponse` (`CANCELLED`) |
| `POST` | `/api/v1/orders/{id}/cancel` | Hủy đơn chưa thu qua POST (UC42 / BE-16) | Body `{ orderVersion?, reason? }`, Header `Idempotency-Key` | `200`: `BookingResponse` (`CANCELLED`) |
| `GET` | `/api/v1/orders/{id}/suggestion` | Lấy gợi ý chuyến đi (không giữ chỗ) | — | `200`: `{ orderVersion, status, plannedTripId, lineId, direction, departureAt, reason, source, computedAt, holdsCapacity: false, notice: "Gợi ý chuyến — không giữ chỗ" }` |

**Cấu trúc `BookingResponse`:**
```json
{
  "id": "uuid",
  "orderCode": "ORD-...",
  "orderVersion": 1,
  "status": "DRAFT | PENDING_PAYMENT | PAID | PENDING_ISSUE | ISSUED | CANCELLED | EXPIRED",
  "ticketProductId": "uuid",
  "serviceDate": "2026-12-01",
  "originStationId": "uuid",
  "destinationStationId": "uuid",
  "purchaseForOther": false,
  "isBuyer": true,
  "totalMinor": 15000,
  "subtotalMinor": 15000,
  "discountMinor": 0,
  "currency": "VND",
  "farePolicyVersionId": "uuid",
  "paymentStartDeadline": "2026-12-02T06:59:59Z",
  "consentId": null,
  "consentStatus": null,
  "consentExpiresAt": null,
  "requestedEligibilityGroup": "ORDINARY",
  "appliedEligibilityGroup": "ORDINARY",
  "fallbackToOrdinary": false,
  "ageReferenceDate": "2026-12-01",
  "isFreeChild": false,
  "buyerName": "...",
  "beneficiaryName": "..."
}
```

---

### 3.5. Thanh toán & Retry (`/api/v1/payments`, `/api/v1/webhooks/momo`)

| Method | Endpoint | Auth | Mô tả | Request | Response |
|---|---|---|---|---|---|
| `POST` | `/api/v1/payments` | JWT | Khởi tạo giao dịch thanh toán MoMo TEST (lần thử mới, tối đa 3 lần/đơn) | `{ orderId, idempotencyKey, orderVersion? }` | `201`: `PaymentResponse` |
| `GET` | `/api/v1/payments/{id}` | JWT | Polling / xem trạng thái thanh toán | — | `200`: `PaymentResponse` |
| `POST` | `/api/v1/payments/{id}/retry` | JWT | Thử thanh toán lại khi lần trước đã được đối soát không thu (`verifiedAt != null` và `reconciliationStatus = MATCHED`; nếu chưa đối soát sẽ trả `409 BOOKING_RETRY_REQUIRES_RECONCILIATION`; tối đa 3 lần/đơn) | Body rỗng | `200`: `{ payment: PaymentResponse, retried: boolean }` |
| `POST` | `/api/v1/webhooks/momo` | Public (HMAC) | Callback từ cổng MoMo xác nhận thu & phát hành vé atomically | Header `X-MoMo-Signature` hoặc query `?signature=`, raw JSON `{ eventId, idempotencyKey, paymentId, amount, currency }` | `200`: `{ resultCode: 0, message: "Success", issuedTickets }` |

**Cấu trúc `PaymentResponse`:**
```json
{
  "id": "uuid",
  "orderId": "uuid",
  "paymentCode": "PAY-...",
  "provider": "MOMO_TEST",
  "status": "PENDING | SUCCEEDED | FAILED | EXPIRED | CANCELLED | REFUNDED | PARTIALLY_REFUNDED",
  "amountMinor": 15000,
  "currency": "VND",
  "providerPaymentReference": "...",
  "idempotencyKey": "...",
  "initiatedAt": "2026-12-01T06:00:00Z",
  "checkoutUrl": "https://test-payment.momo.vn/...",
  "attemptNumber": 1,
  "waitExpiresAt": "2026-12-01T06:05:00Z"
}
```

---

### 3.6. Vé của tôi, QR & Lịch sử (`/api/v1`, `RequireAuthorization`)

| Method | Endpoint | UC | Query / Header | Response |
|---|---|---|---|---|
| `GET` | `/api/v1/tickets` | UC13 | `operatorCode?`, `page=1`, `pageSize=20` | `TicketPage<TicketView>` (`{ items[], page, pageSize, total }`) |
| `GET` | `/api/v1/tickets/{id}` | UC13 | `operatorCode?` | `{ ticket: TicketView, tripSuggestions: TripHint[] }` |
| `GET` | `/api/v1/tickets/{id}/qr` | UC13 | `operatorCode?` | `200`: Binary PNG (`image/png`), `Cache-Control: no-store, private` |
| `GET` | `/api/v1/orders` | UC14 | `operatorCode?`, `page=1`, `pageSize=20`, `fromDate?`, `toDate?` | `TicketPage<OrderHistoryItem>` |
| `GET` | `/api/v1/payments` | UC15 | `operatorCode?`, `page=1`, `pageSize=20`, `fromDate?`, `toDate?` | `TicketPage<PaymentHistoryItem>` (kèm `refunds[]`) |
| `POST` | `/api/v1/orders/{id}/issue-free` | UC13 | `operatorCode?`, Header `Idempotency-Key`, Body `{ orderVersion }` | `200` (`ISSUED`) hoặc `202` (chờ QR): `{ orderId, orderVersion, status, ticketIds[] }` |

---

### 3.7. Admin APIs (`RequireAuthorization("Admin")`)

| Nhóm | Method | Endpoint | Chức năng |
|---|---|---|---|
| **Tài khoản** | `GET` | `/api/v1/admin/accounts` | Tìm kiếm tài khoản (`search`, `role`, `status`, `page`, `pageSize`) |
| | `GET` | `/api/v1/admin/roles` | Danh sách vai trò (`Passenger`, `StationStaff`, `Admin`) |
| | `PUT` | `/api/v1/admin/accounts/{userId}/roles` | Đổi vai trò `{ roles[], reason }` |
| | `PUT` | `/api/v1/admin/accounts/{userId}/status` | Đổi trạng thái `{ status, reason }` |
| | `GET` | `/api/v1/admin/passengers/{userId}?purpose=...` | Xem chi tiết hành khách (`SUPPORT_CASE`, `ELIGIBILITY_REVIEW`, `ACCOUNT_MAINTENANCE`) |
| | `PUT` | `/api/v1/admin/passengers/{userId}` | Cập nhật thông tin hành khách `{ fullName, birthDate, reason }` |
| **Loại vé (UC25)** | `GET` | `/api/v1/admin/products?status=` | Danh sách loại vé |
| | `POST` | `/api/v1/admin/products` | Tạo loại vé mới (hỗ trợ `Idempotency-Key`) |
| | `PUT` | `/api/v1/admin/products/{id}` | Cập nhật loại vé (hỗ trợ `Idempotency-Key`) |
| **Bảng giá (UC25)** | `GET` | `/api/v1/admin/fares?status=&scopeKey=` | Danh sách phiên bản bảng giá |
| | `GET` | `/api/v1/admin/fares/{id}` | Chi tiết phiên bản & ma trận giá |
| | `POST` | `/api/v1/admin/fares` | Tạo phiên bản DRAFT (hỗ trợ `Idempotency-Key`) |
| | `POST` | `/api/v1/admin/fares/{id}/entries` | Thêm dòng giá vào DRAFT (hỗ trợ `Idempotency-Key`) |
| | `DELETE` | `/api/v1/admin/fares/{id}/entries/{entryId}?reason=` | Xóa dòng giá khỏi DRAFT (hỗ trợ `Idempotency-Key`) |
| | `POST` | `/api/v1/admin/fares/{id}/approve` | Phê duyệt bảng giá (maker-checker) |
| | `POST` | `/api/v1/admin/fares/{id}/publish` | Công bố bảng giá |
| **Chính sách ưu đãi (UC25)** | `GET` | `/api/v1/admin/eligibility-policies?status=` | Danh sách chính sách ưu đãi |
| | `POST` | `/api/v1/admin/eligibility-policies` | Tạo chính sách DRAFT (`STUDENT`, `ELDERLY`, `CHILD_UNDER_6`) |
| | `POST` | `/api/v1/admin/eligibility-policies/{id}/approve` | Phê duyệt chính sách |
| | `POST` | `/api/v1/admin/eligibility-policies/{id}/publish` | Công bố chính sách |

---

### 3.8. Health & Diagnostics

| Method | Endpoint | Mô tả |
|---|---|---|
| `GET` | `/health` | Kiểm tra PostgreSQL + Object Storage (`200 healthy` / `503 unhealthy`) |
| `GET` | `/health/live` | Liveness probe (`{ status: "healthy" }`) |
| `GET` | `/api/v1/diagnostics/db` | *(Dev only)* Kiểm tra DB Neon & số bảng/migration |
| `POST` | `/api/v1/diagnostics/storage/roundtrip` | *(Dev only)* Kiểm tra upload/download/delete S3 |

---

## 4. Lưu ý quan trọng để Team FE & Figma đồng bộ (Tránh sai lệch)

Các điểm dưới đây đã được đối chiếu trực tiếp giữa code FE hiện tại và Backend thật để team chỉnh lại trước khi ghép hoàn chỉnh:

1. **Route Catalog tuyến & ga:**
   - Backend thật là `GET /api/v1/lines` và `GET /api/v1/stations` (không phải `/api/v1/catalog/lines`).
   - Dữ liệu trả về được bọc trong `{ operatorCode, dataAsOf, lines }` và `{ operatorCode, dataAsOf, stations }` (không phải mảng trực tiếp).
2. **Route hủy đơn chưa thu:**
   - Backend hỗ trợ cả `DELETE /api/v1/orders/{id}?orderVersion=...` (kèm header `Idempotency-Key`) và `POST /api/v1/orders/{id}/cancel` (body `{ orderVersion, reason }`, kèm header `Idempotency-Key`), đều hủy đơn chưa thu. FE hiện dùng route `POST`.
3. **Danh sách sản phẩm vé cho hành khách:**
   - Backend hiện chưa có public `GET /api/v1/products`; `ticketProductId` ở màn chọn vé cần đồng bộ từ seed/DB hoặc qua `GET /api/v1/fares/quote?productCode=...` (hoặc team BE bổ sung endpoint public catalog products nếu muốn load động).
4. **Lấy vé & QR sau khi thanh toán thành công:**
   - Dùng `GET /api/v1/tickets` để lấy `ticketId` mới phát hành, sau đó hiển thị QR ảnh trực tiếp từ `GET /api/v1/tickets/{id}/qr` (cần kèm Bearer token khi fetch blob/image vì endpoint yêu cầu auth) và lấy gợi ý chuyến từ `GET /api/v1/orders/{id}/suggestion`.
5. **Trạng thái UI bắt buộc (DoD FE):**
   - Đủ 4 trạng thái cho mỗi màn/bước: `Loading` (skeleton/spinner) · `Empty` (chưa có dữ liệu) · `Error` (hiển thị message từ `ProblemDetails.detail` / `code`) · `Success`.
   - Với **Payment**: hiển thị số lần thử (`attemptNumber` / 3), đếm ngược `waitExpiresAt` (5 phút), trạng thái `PENDING` / `SUCCEEDED` / `FAILED` / `EXPIRED`. Nút **Thử lại** chỉ khả dụng sau khi giao dịch được đối soát không thu (`POST /api/v1/payments/{id}/retry`, không tạo đơn mới); khi chưa đối soát, hiển thị trạng thái đang đối soát và ẩn nút thử lại/hủy đơn (tránh `409 BOOKING_RETRY_REQUIRES_RECONCILIATION` / `BOOKING_PAYMENT_UNRESOLVED`).
   - Với **BookingSelection**: vé lượt bắt buộc `serviceDate` (từ hôm nay đến +7 ngày theo UTC+7) và 2 ga `originStationId !== destinationStationId`; vé Pass không gửi ga/ngày đi nếu BE không yêu cầu.
   - Với **Eligibility**: nếu `fallbackToOrdinary = true`, UI cần thông báo rõ cho người dùng biết hồ sơ ưu đãi chưa duyệt/hết hạn nên hệ thống tạm tính theo giá thường (`ORDINARY`).
6. **Xác thực JWT trên FE khi test local:**
   - Token chỉ lưu trong in-memory store (`app/session-store.ts`), tuyệt đối không ghi vào `localStorage` hay `sessionStorage`. Người test cần đăng nhập qua màn `/login` (gọi `POST /api/v1/auth/login` rồi `/api/v1/auth/me` và `establishSession`) để có phiên hợp lệ trước khi tạo đơn.
