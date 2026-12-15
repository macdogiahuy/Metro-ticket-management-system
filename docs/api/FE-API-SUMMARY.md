# Tá»•ng há»£p API Backend â€” Metro Ticket Management System (DÃ¹ng cho Figma & Äá»“ng bá»™ FE)

> TÃ i liá»‡u Ä‘á»‘i chiáº¿u trá»±c tiáº¿p tá»« source code `backend/src/Metro.API/Endpoints/*` vÃ  `backend/src/Metro.Application/Abstractions/*`.  
> DÃ¹ng Ä‘á»ƒ thiáº¿t káº¿/tinh chá»‰nh prototype trÃªn **Figma** vÃ  giÃºp cÃ¡c thÃ nh viÃªn **FE** Ä‘á»“ng bá»™ contract, trÃ¡nh gá»i sai route hoáº·c lá»‡ch payload.

---

## 1. Quy Æ°á»›c chung

| Háº¡ng má»¥c | Quy Æ°á»›c thá»±c táº¿ trong Backend |
|---|---|
| **Base URL (Local Dev)** | `http://localhost:5192` (`VITE_API_BASE_URL`) |
| **Prefix API** | `/api/v1` (trá»« `/health`, `/health/live`) |
| **Authentication** | Header `Authorization: Bearer <accessToken>` (JWT) |
| **Idempotency-Key** | Báº¯t buá»™c trÃªn cÃ¡c thao tÃ¡c ghi Booking (`/api/v1/orders*`) vÃ  `POST /api/v1/orders/{id}/issue-free`: **8â€“120 kÃ½ tá»± ASCII hiá»ƒn thá»‹, khÃ´ng khoáº£ng tráº¯ng**. Há»— trá»£ replay trÃªn cÃ¡c endpoint Admin ghi (`IdempotencyEndpointFilter`, 1â€“128 kÃ½ tá»±). CÃ¹ng key + cÃ¹ng payload â†’ tráº£ láº¡i response cÅ©; cÃ¹ng key + khÃ¡c payload â†’ `409 Conflict`. |
| **Format lá»—i (Error)** | Chuáº©n **RFC 9457 `ProblemDetails`** (`status`, `title`, `detail`, `code`). |
| **MÃºi giá» nghiá»‡p vá»¥** | `UTC+7` (`Asia/Ho_Chi_Minh`) cho `serviceDate` / `travelDate`. |
| **Tiá»n tá»‡** | ÄÆ¡n vá»‹ nhá» nháº¥t `Minor` (VND nguyÃªn Ä‘á»“ng, vÃ­ dá»¥ `15000`). |
| **CORS máº·c Ä‘á»‹nh** | `http://localhost:5173` (`Frontend:AllowedOrigins`). |

---

## 2. Luá»“ng mÃ n hÃ¬nh chÃ­nh cho Figma & FE-04 (Mua vÃ© â†’ Thanh toÃ¡n â†’ Káº¿t quáº£)

```text
[BÆ°á»›c 1: Chá»n vÃ© & HÃ nh trÃ¬nh]
   â”œâ”€ (Public) GET /api/v1/lines?operatorCode=...
   â”œâ”€ (Public) GET /api/v1/stations?lineId=...&operatorCode=...
   â”œâ”€ (Public) GET /api/v1/journeys?originStationId=...&destinationStationId=...&operatorCode=...
   â””â”€ (Public/Auth) GET /api/v1/fares/quote?... (xem giÃ¡ dá»± kiáº¿n trÆ°á»›c khi táº¡o Ä‘Æ¡n)
          â”‚
          â–¼ Nháº¥n "Tiáº¿p tá»¥c"
[BÆ°á»›c 2: Táº¡o Ä‘Æ¡n & XÃ¡c nháº­n]
   â”œâ”€ POST /api/v1/orders?operatorCode=...  (Header: Idempotency-Key) -> status: DRAFT
   â”œâ”€ (Náº¿u sá»­a Ä‘Æ¡n) PUT /api/v1/orders/{id} (Header: Idempotency-Key) -> tÄƒng orderVersion
   â”œâ”€ (Náº¿u mua há»™ ngÆ°á»i khÃ¡c) NgÆ°á»i nháº­n xÃ¡c nháº­n qua POST /api/v1/orders/{id}/consent
   â”œâ”€ (Náº¿u há»§y Ä‘Æ¡n chÆ°a thu) DELETE /api/v1/orders/{id}?orderVersion=... (Header: Idempotency-Key)
   â””â”€ Nháº¥n "XÃ¡c nháº­n": POST /api/v1/orders/{id}/confirm (Header: Idempotency-Key)
          â”‚
          â”œâ”€â”€â–º Náº¿u tráº» dÆ°á»›i 6 tuá»•i miá»…n phÃ­ (isFreeChild = true / totalMinor = 0):
          â”‚       â””â”€ Tá»± phÃ¡t hÃ nh miá»…n phÃ­ -> status: PENDING_ISSUE / ISSUED
          â”‚          (hoáº·c POST /api/v1/orders/{id}/issue-free) -> sang [BÆ°á»›c 4: Káº¿t quáº£]
          â”‚
          â””â”€â”€â–º Náº¿u cÃ³ phÃ­ (totalMinor > 0):
                  â””â”€ POST /api/v1/payments -> nháº­n id (paymentId), checkoutUrl, attemptNumber, waitExpiresAt (5 phÃºt)
                         â”‚
                         â–¼
[BÆ°á»›c 3: Thanh toÃ¡n MoMo & Polling]
   â”œâ”€ Má»Ÿ checkoutUrl hoáº·c hiá»ƒn thá»‹ QR / thÃ´ng tin thanh toÃ¡n + Ä‘áº¿m ngÆ°á»£c waitExpiresAt
   â”œâ”€ Polling Ä‘á»‹nh ká»³: GET /api/v1/payments/{paymentId}
   â””â”€ (Backend nháº­n callback tá»« MoMo qua POST /api/v1/webhooks/momo)
          â”‚
          â–¼
[BÆ°á»›c 4: Káº¿t quáº£ & VÃ© Ä‘iá»‡n tá»­]
   â”œâ”€ Náº¿u SUCCEEDED:
   â”‚    â”œâ”€ GET /api/v1/tickets?operatorCode=...
   â”‚    â”œâ”€ GET /api/v1/tickets/{ticketId}
   â”‚    â”œâ”€ GET /api/v1/tickets/{ticketId}/qr  (tráº£ vá» image/png)
   â”‚    â””â”€ GET /api/v1/orders/{orderId}/suggestion (Gá»£i Ã½ chuyáº¿n â€” holdsCapacity: false)
   â”‚
   â””â”€ Náº¿u FAILED / EXPIRED / CANCELLED (tá»‘i Ä‘a 3 láº§n thá»­ / Ä‘Æ¡n):
        â”œâ”€ Khi sá»‘ láº§n thá»­ < 3: NÃºt "Thanh toÃ¡n láº¡i" -> POST /api/v1/payments/{paymentId}/retry (KHÃ”NG táº¡o Ä‘Æ¡n má»›i)
        â””â”€ Khi Ä‘á»§ 3 láº§n hoáº·c muá»‘n bá»: Há»§y Ä‘Æ¡n chÆ°a thu (DELETE /api/v1/orders/{id}?orderVersion=...) hoáº·c táº¡o Ä‘Æ¡n má»›i
```

---

## 3. Danh sÃ¡ch toÃ n bá»™ API theo Module

### 3.1. Auth (`/api/v1/auth`) â€” CÃ´ng khai trá»« `/me`

| Method | Endpoint | Auth | Request Body / Query | Response chÃ­nh |
|---|---|---|---|---|
| `POST` | `/api/v1/auth/register` | Public | `{ email, password, fullName, birthDate }` (`YYYY-MM-DD`) | `201`: `{ userId, devVerificationCode }` |
| `POST` | `/api/v1/auth/verify-email` | Public | `{ email, code }` | `204 No Content` |
| `POST` | `/api/v1/auth/login` | Public | `{ email, password }` | `200`: `{ accessToken, refreshToken, expiresAt }` |
| `POST` | `/api/v1/auth/refresh` | Public | `{ refreshToken }` | `200`: `{ accessToken, refreshToken, expiresAt }` |
| `POST` | `/api/v1/auth/logout` | Public | `{ refreshToken }` | `204 No Content` |
| `GET` | `/api/v1/auth/me` | JWT | â€” | `200`: `{ userId, email, fullName, roles[], profileStatus }` |

---

### 3.2. Profile & Äá»‘i tÆ°á»£ng Æ°u Ä‘Ã£i (`/api/v1/me`, `/api/v1/eligibility`)

**PhÃ­a HÃ nh khÃ¡ch (`RequireAuthorization`):**

| Method | Endpoint | MÃ´ táº£ | Request | Response |
|---|---|---|---|---|
| `GET` | `/api/v1/me` | Xem há»“ sÆ¡ cÃ¡ nhÃ¢n | â€” | `{ fullName, birthDate, locale, emailNotifications, citizenIdLast4, bankCode, bankAccountLast4, bankHolderName, status, updatedAt, email, phoneNumber, identityFieldsLocked }` |
| `PUT` | `/api/v1/me` | Cáº­p nháº­t há»“ sÆ¡ | `{ fullName, locale, emailNotifications, birthDate?, phoneNumber?, email? }` | `ProfileResponse` |
| `GET` | `/api/v1/me/eligibility` | Danh sÃ¡ch há»“ sÆ¡ Æ°u Ä‘Ã£i cá»§a tÃ´i | â€” | `EvidenceResponse[]` |
| `GET` | `/api/v1/me/eligibility/{id}` | Chi tiáº¿t 1 há»“ sÆ¡ Æ°u Ä‘Ã£i | â€” | `EvidenceResponse` |
| `POST` | `/api/v1/me/eligibility` | Táº¡o Ä‘Æ¡n xin Æ°u Ä‘Ã£i | `{ category: "STUDENT" \| "ELDERLY", validFrom?, validTo? }` | `201`: `EvidenceResponse` |
| `POST` | `/api/v1/me/eligibility/{id}/evidence` | Upload minh chá»©ng (tá»‘i Ä‘a 3 file, â‰¤ 5 MiB/file, JPG/PNG/PDF) | `multipart/form-data` (`?replaceEvidenceId=` tÃ¹y chá»n) | `EvidenceResponse` |
| `GET` | `/api/v1/me/eligibility/{id}/evidence` | Táº£i láº¡i file minh chá»©ng cá»§a mÃ¬nh | `?evidenceId=` (tÃ¹y chá»n) | File stream |

**PhÃ­a Admin duyá»‡t há»“ sÆ¡ (`RequireAuthorization("Admin")`):**

| Method | Endpoint | MÃ´ táº£ | Request / Query |
|---|---|---|---|
| `GET` | `/api/v1/eligibility/` | Danh sÃ¡ch chá» duyá»‡t | `?status=&page=1&pageSize=20` |
| `GET` | `/api/v1/eligibility/{id}` | Chi tiáº¿t há»“ sÆ¡ duyá»‡t | â€” |
| `GET` | `/api/v1/eligibility/{id}/evidence` | Táº£i file minh chá»©ng | `?evidenceId=` |
| `POST` | `/api/v1/eligibility/{id}/decision` | Duyá»‡t / tá»« chá»‘i / yÃªu cáº§u bá»• sung / thu há»“i | `{ decision: "VERIFIED" \| "REJECTED" \| "REVOKED" \| "NEEDS_INFO", reason, validFrom?, validTo?, documentBirthDate? }` |
| `PUT` | `/api/v1/eligibility/{id}/hold` | Báº­t/táº¯t giá»¯ minh chá»©ng | `{ hold: boolean, reason }` |

---

### 3.3. Catalog & Tra cá»©u giÃ¡ cÃ´ng khai (`/api/v1`, `AllowAnonymous`)

| Method | Endpoint | UC | Query Params | Response chÃ­nh |
|---|---|---|---|---|
| `GET` | `/api/v1/lines` | UC07 | `status?`, `operatorCode?` | `{ operatorCode, dataAsOf, lines: [{ id, code, name, status, openedOn, stationCount, updatedAt, stops[] }] }` |
| `GET` | `/api/v1/stations` | UC07 | `lineId?`, `status?`, `search?`, `operatorCode?` | `{ operatorCode, dataAsOf, stations: [{ id, code, name, stationType, status, latitude, longitude, minTransferSeconds, isInterchange, lines[] }] }` |
| `GET` | `/api/v1/journeys` | UC08 | `originStationId`, `destinationStationId`, `operatorCode?` | `{ operatorCode, origin, destination, dataAsOf, options: [{ optionIndex, segmentCount, transferCount, estimatedDurationSeconds, estimatedDurationMinutes, totalDistanceMeters, legs[], transfers[] }] }` |
| `GET` | `/api/v1/service-status` | UC10 | `lineId?`, `stationId?`, `operatorCode?` | `{ operatorCode, overallStatus, dataAsOf, etaAvailable, lines[], stations[], activeIncidents[], notices[], etaUpdates[] }` |
| `GET` | `/api/v1/fares/quote` | UC09 | `ticketProductId?`, `productCode?`, `originStationId?`, `destinationStationId?`, `travelDate?`, `eligibilityGroup?`, `paymentChannel?`, `birthDate?`, `farePolicyVersionId?`, `scopeKey?`, `operatorCode?` | `{ operatorCode, quotedAtUtc, isReferenceQuote, farePolicy, product, journey?, baseAmountMinor, discountAmountMinor, totalAmountMinor, currency, requestedEligibilityGroup, appliedEligibilityGroup, pricingSource, isFreeTicket, fallbackToOrdinary, verificationRequired, eligibilityNote }` |

> **LÆ°u Ã½ cho Figma / FE:** Hiá»‡n backend **chÆ°a** cÃ³ endpoint public `GET /api/v1/products` (chá»‰ cÃ³ `GET /api/v1/admin/products` cho Admin). Khi cáº§n hiá»ƒn thá»‹ giÃ¡/thÃ´ng tin sáº£n pháº©m vÃ© cho hÃ nh khÃ¡ch, FE dÃ¹ng `GET /api/v1/fares/quote` (theo `productCode` hoáº·c `ticketProductId`), hoáº·c cáº§n bá»• sung public products endpoint náº¿u muá»‘n láº¥y danh sÃ¡ch Ä‘á»™ng.

---

### 3.4. Booking / Orders (`/api/v1/orders`, `RequireAuthorization`)

> Táº¥t cáº£ endpoint ghi dÆ°á»›i Ä‘Ã¢y yÃªu cáº§u header `Idempotency-Key` (8â€“120 kÃ½ tá»± ASCII, khÃ´ng khoáº£ng tráº¯ng) vÃ  tráº£ `Cache-Control: no-store, private`.

| Method | Endpoint | MÃ´ táº£ | Request | Response / Status |
|---|---|---|---|---|
| `POST` | `/api/v1/orders?operatorCode=...` | Táº¡o Ä‘Æ¡n nhÃ¡p (phiÃªn báº£n 1) | `BookingSelection`: `{ ticketProductId, beneficiaryUserId?, beneficiaryEmail?, serviceDate?, originStationId?, destinationStationId?, journeyOptionIndex?, eligibilityGroup: "ORDINARY" \| "STUDENT" \| "ELDERLY" \| "CHILD_UNDER_6" }` | `201`: `BookingResponse` |
| `GET` | `/api/v1/orders/{id}` | Xem chi tiáº¿t Ä‘Æ¡n (ngÆ°á»i Ä‘áº·t hoáº·c ngÆ°á»i nháº­n) | â€” | `200`: `BookingResponse` |
| `PUT` | `/api/v1/orders/{id}` | Sá»­a Ä‘Æ¡n trÆ°á»›c khi thanh toÃ¡n (tÄƒng `orderVersion`) | `{ orderVersion, selection: BookingSelection }` | `200`: `BookingResponse` |
| `POST` | `/api/v1/orders/{id}/confirm` | XÃ¡c nháº­n giÃ¡ & phiÃªn báº£n; náº¿u tráº» `<6` há»£p lá»‡ tá»± gá»i `issue_free_order` | `{ orderVersion, expectedTotalMinor }` | `200`: `BookingResponse` (`PENDING_PAYMENT` hoáº·c `PENDING_ISSUE` náº¿u miá»…n phÃ­) |
| `GET` | `/api/v1/orders/consents?page=1` | NgÆ°á»i Ä‘Æ°á»£c mua há»™ xem cÃ¡c lá»i má»i chá» xÃ¡c nháº­n | `?page=1` | `200`: Danh sÃ¡ch lá»i má»i |
| `POST` | `/api/v1/orders/{id}/consent` | Pháº£n há»“i lá»i má»i mua há»™ | `{ orderVersion, consentId, decision: "ACCEPT" \| "DECLINE" \| "WITHDRAW" }` | `200`: `BookingResponse` |
| `DELETE` | `/api/v1/orders/{id}?orderVersion=...` | Há»§y Ä‘Æ¡n chÆ°a thu (cháº·n náº¿u payment Ä‘ang xá»­ lÃ½/chÆ°a rÃµ) | Query `orderVersion`, Header `Idempotency-Key` | `200`: `BookingResponse` (`CANCELLED`) |
| `POST` | `/api/v1/orders/{id}/cancel` | Há»§y Ä‘Æ¡n chÆ°a thu qua POST (UC42 / BE-16) | Body `{ orderVersion?, reason? }`, Header `Idempotency-Key` | `200`: `BookingResponse` (`CANCELLED`) |
| `GET` | `/api/v1/orders/{id}/suggestion` | Láº¥y gá»£i Ã½ chuyáº¿n Ä‘i (khÃ´ng giá»¯ chá»—) | â€” | `200`: `{ orderVersion, status, plannedTripId, lineId, direction, departureAt, reason, source, computedAt, holdsCapacity: false, notice: "Gá»£i Ã½ chuyáº¿n â€” khÃ´ng giá»¯ chá»—" }` |

**Cáº¥u trÃºc `BookingResponse`:**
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

### 3.5. Thanh toÃ¡n & Retry (`/api/v1/payments`, `/api/v1/webhooks/vnpay`)

| Method | Endpoint | Auth | MÃ´ táº£ | Request | Response |
|---|---|---|---|---|---|
| `POST` | `/api/v1/payments` | JWT | Khá»Ÿi táº¡o giao dá»‹ch thanh toÃ¡n MoMo TEST (láº§n thá»­ má»›i, tá»‘i Ä‘a 3 láº§n/Ä‘Æ¡n) | `{ orderId, idempotencyKey, orderVersion? }` | `201`: `PaymentResponse` |
| `GET` | `/api/v1/payments/{id}` | JWT | Polling / xem tráº¡ng thÃ¡i thanh toÃ¡n | â€” | `200`: `PaymentResponse` |
| `POST` | `/api/v1/payments/{id}/retry` | JWT | Thá»­ thanh toÃ¡n láº¡i khi láº§n trÆ°á»›c Ä‘Ã£ Ä‘Æ°á»£c Ä‘á»‘i soÃ¡t khÃ´ng thu (`verifiedAt != null` vÃ  `reconciliationStatus = MATCHED`; náº¿u chÆ°a Ä‘á»‘i soÃ¡t sáº½ tráº£ `409 BOOKING_RETRY_REQUIRES_RECONCILIATION`; tá»‘i Ä‘a 3 láº§n/Ä‘Æ¡n) | Body rá»—ng | `200`: `{ payment: PaymentResponse, retried: boolean }` |
| `POST` | `/api/v1/webhooks/momo` | Public (HMAC) | Callback tá»« cá»•ng MoMo xÃ¡c nháº­n thu & phÃ¡t hÃ nh vÃ© atomically | Header `X-MoMo-Signature` hoáº·c query `?signature=`, raw JSON `{ eventId, idempotencyKey, paymentId, amount, currency }` | `200`: `{ resultCode: 0, message: "Success", issuedTickets }` |

**Cáº¥u trÃºc `PaymentResponse`:**
```json
{
  "id": "uuid",
  "orderId": "uuid",
  "paymentCode": "PAY-...",
  "provider": "VNPAY_SANDBOX",
  "status": "PENDING | SUCCEEDED | FAILED | EXPIRED | CANCELLED | REFUNDED | PARTIALLY_REFUNDED",
  "amountMinor": 15000,
  "currency": "VND",
  "providerPaymentReference": "...",
  "idempotencyKey": "...",
  "initiatedAt": "2026-12-01T06:00:00Z",
  "checkoutUrl": "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?...",
  "attemptNumber": 1,
  "waitExpiresAt": "2026-12-01T06:05:00Z"
}
```

---

### 3.6. VÃ© cá»§a tÃ´i, QR & Lá»‹ch sá»­ (`/api/v1`, `RequireAuthorization`)

| Method | Endpoint | UC | Query / Header | Response |
|---|---|---|---|---|
| `GET` | `/api/v1/tickets` | UC13 | `operatorCode?`, `page=1`, `pageSize=20` | `TicketPage<TicketView>` (`{ items[], page, pageSize, total }`) |
| `GET` | `/api/v1/tickets/{id}` | UC13 | `operatorCode?` | `{ ticket: TicketView, tripSuggestions: TripHint[] }` |
| `GET` | `/api/v1/tickets/{id}/qr` | UC13 | `operatorCode?` | `200`: Binary PNG (`image/png`), `Cache-Control: no-store, private` |
| `GET` | `/api/v1/orders` | UC14 | `operatorCode?`, `page=1`, `pageSize=20`, `fromDate?`, `toDate?` | `TicketPage<OrderHistoryItem>` |
| `GET` | `/api/v1/payments` | UC15 | `operatorCode?`, `page=1`, `pageSize=20`, `fromDate?`, `toDate?` | `TicketPage<PaymentHistoryItem>` (kÃ¨m `refunds[]`) |
| `POST` | `/api/v1/orders/{id}/issue-free` | UC13 | `operatorCode?`, Header `Idempotency-Key`, Body `{ orderVersion }` | `200` (`ISSUED`) hoáº·c `202` (chá» QR): `{ orderId, orderVersion, status, ticketIds[] }` |

---

### 3.7. Admin APIs (`RequireAuthorization("Admin")`)

| NhÃ³m | Method | Endpoint | Chá»©c nÄƒng |
|---|---|---|---|
| **TÃ i khoáº£n** | `GET` | `/api/v1/admin/accounts` | TÃ¬m kiáº¿m tÃ i khoáº£n (`search`, `role`, `status`, `page`, `pageSize`) |
| | `GET` | `/api/v1/admin/roles` | Danh sÃ¡ch vai trÃ² (`Passenger`, `StationStaff`, `Admin`) |
| | `PUT` | `/api/v1/admin/accounts/{userId}/roles` | Äá»•i vai trÃ² `{ roles[], reason }` |
| | `PUT` | `/api/v1/admin/accounts/{userId}/status` | Äá»•i tráº¡ng thÃ¡i `{ status, reason }` |
| | `GET` | `/api/v1/admin/passengers/{userId}?purpose=...` | Xem chi tiáº¿t hÃ nh khÃ¡ch (`SUPPORT_CASE`, `ELIGIBILITY_REVIEW`, `ACCOUNT_MAINTENANCE`) |
| | `PUT` | `/api/v1/admin/passengers/{userId}` | Cáº­p nháº­t thÃ´ng tin hÃ nh khÃ¡ch `{ fullName, birthDate, reason }` |
| **Loáº¡i vÃ© (UC25)** | `GET` | `/api/v1/admin/products?status=` | Danh sÃ¡ch loáº¡i vÃ© |
| | `POST` | `/api/v1/admin/products` | Táº¡o loáº¡i vÃ© má»›i (há»— trá»£ `Idempotency-Key`) |
| | `PUT` | `/api/v1/admin/products/{id}` | Cáº­p nháº­t loáº¡i vÃ© (há»— trá»£ `Idempotency-Key`) |
| **Báº£ng giÃ¡ (UC25)** | `GET` | `/api/v1/admin/fares?status=&scopeKey=` | Danh sÃ¡ch phiÃªn báº£n báº£ng giÃ¡ |
| | `GET` | `/api/v1/admin/fares/{id}` | Chi tiáº¿t phiÃªn báº£n & ma tráº­n giÃ¡ |
| | `POST` | `/api/v1/admin/fares` | Táº¡o phiÃªn báº£n DRAFT (há»— trá»£ `Idempotency-Key`) |
| | `POST` | `/api/v1/admin/fares/{id}/entries` | ThÃªm dÃ²ng giÃ¡ vÃ o DRAFT (há»— trá»£ `Idempotency-Key`) |
| | `DELETE` | `/api/v1/admin/fares/{id}/entries/{entryId}?reason=` | XÃ³a dÃ²ng giÃ¡ khá»i DRAFT (há»— trá»£ `Idempotency-Key`) |
| | `POST` | `/api/v1/admin/fares/{id}/approve` | PhÃª duyá»‡t báº£ng giÃ¡ (maker-checker) |
| | `POST` | `/api/v1/admin/fares/{id}/publish` | CÃ´ng bá»‘ báº£ng giÃ¡ |
| **ChÃ­nh sÃ¡ch Æ°u Ä‘Ã£i (UC25)** | `GET` | `/api/v1/admin/eligibility-policies?status=` | Danh sÃ¡ch chÃ­nh sÃ¡ch Æ°u Ä‘Ã£i |
| | `POST` | `/api/v1/admin/eligibility-policies` | Táº¡o chÃ­nh sÃ¡ch DRAFT (`STUDENT`, `ELDERLY`, `CHILD_UNDER_6`) |
| | `POST` | `/api/v1/admin/eligibility-policies/{id}/approve` | PhÃª duyá»‡t chÃ­nh sÃ¡ch |
| | `POST` | `/api/v1/admin/eligibility-policies/{id}/publish` | CÃ´ng bá»‘ chÃ­nh sÃ¡ch |

---

### 3.8. Health & Diagnostics

| Method | Endpoint | MÃ´ táº£ |
|---|---|---|
| `GET` | `/health` | Kiá»ƒm tra PostgreSQL + Object Storage (`200 healthy` / `503 unhealthy`) |
| `GET` | `/health/live` | Liveness probe (`{ status: "healthy" }`) |
| `GET` | `/api/v1/diagnostics/db` | *(Dev only)* Kiá»ƒm tra DB Neon & sá»‘ báº£ng/migration |
| `POST` | `/api/v1/diagnostics/storage/roundtrip` | *(Dev only)* Kiá»ƒm tra upload/download/delete S3 |

---

## 4. LÆ°u Ã½ quan trá»ng Ä‘á»ƒ Team FE & Figma Ä‘á»“ng bá»™ (TrÃ¡nh sai lá»‡ch)

CÃ¡c Ä‘iá»ƒm dÆ°á»›i Ä‘Ã¢y Ä‘Ã£ Ä‘Æ°á»£c Ä‘á»‘i chiáº¿u trá»±c tiáº¿p giá»¯a code FE hiá»‡n táº¡i vÃ  Backend tháº­t Ä‘á»ƒ team chá»‰nh láº¡i trÆ°á»›c khi ghÃ©p hoÃ n chá»‰nh:

1. **Route Catalog tuyáº¿n & ga:**
   - Backend tháº­t lÃ  `GET /api/v1/lines` vÃ  `GET /api/v1/stations` (khÃ´ng pháº£i `/api/v1/catalog/lines`).
   - Dá»¯ liá»‡u tráº£ vá» Ä‘Æ°á»£c bá»c trong `{ operatorCode, dataAsOf, lines }` vÃ  `{ operatorCode, dataAsOf, stations }` (khÃ´ng pháº£i máº£ng trá»±c tiáº¿p).
2. **Route há»§y Ä‘Æ¡n chÆ°a thu:**
   - Backend há»— trá»£ cáº£ `DELETE /api/v1/orders/{id}?orderVersion=...` (kÃ¨m header `Idempotency-Key`) vÃ  `POST /api/v1/orders/{id}/cancel` (body `{ orderVersion, reason }`, kÃ¨m header `Idempotency-Key`), Ä‘á»u há»§y Ä‘Æ¡n chÆ°a thu. FE hiá»‡n dÃ¹ng route `POST`.
3. **Danh sÃ¡ch sáº£n pháº©m vÃ© cho hÃ nh khÃ¡ch:**
   - Backend hiá»‡n chÆ°a cÃ³ public `GET /api/v1/products`; `ticketProductId` á»Ÿ mÃ n chá»n vÃ© cáº§n Ä‘á»“ng bá»™ tá»« seed/DB hoáº·c qua `GET /api/v1/fares/quote?productCode=...` (hoáº·c team BE bá»• sung endpoint public catalog products náº¿u muá»‘n load Ä‘á»™ng).
4. **Láº¥y vÃ© & QR sau khi thanh toÃ¡n thÃ nh cÃ´ng:**
   - DÃ¹ng `GET /api/v1/tickets` Ä‘á»ƒ láº¥y `ticketId` má»›i phÃ¡t hÃ nh, sau Ä‘Ã³ hiá»ƒn thá»‹ QR áº£nh trá»±c tiáº¿p tá»« `GET /api/v1/tickets/{id}/qr` (cáº§n kÃ¨m Bearer token khi fetch blob/image vÃ¬ endpoint yÃªu cáº§u auth) vÃ  láº¥y gá»£i Ã½ chuyáº¿n tá»« `GET /api/v1/orders/{id}/suggestion`.
5. **Tráº¡ng thÃ¡i UI báº¯t buá»™c (DoD FE):**
   - Äá»§ 4 tráº¡ng thÃ¡i cho má»—i mÃ n/bÆ°á»›c: `Loading` (skeleton/spinner) Â· `Empty` (chÆ°a cÃ³ dá»¯ liá»‡u) Â· `Error` (hiá»ƒn thá»‹ message tá»« `ProblemDetails.detail` / `code`) Â· `Success`.
   - Vá»›i **Payment**: hiá»ƒn thá»‹ sá»‘ láº§n thá»­ (`attemptNumber` / 3), Ä‘áº¿m ngÆ°á»£c `waitExpiresAt` (5 phÃºt), tráº¡ng thÃ¡i `PENDING` / `SUCCEEDED` / `FAILED` / `EXPIRED`. NÃºt **Thá»­ láº¡i** chá»‰ kháº£ dá»¥ng sau khi giao dá»‹ch Ä‘Æ°á»£c Ä‘á»‘i soÃ¡t khÃ´ng thu (`POST /api/v1/payments/{id}/retry`, khÃ´ng táº¡o Ä‘Æ¡n má»›i); khi chÆ°a Ä‘á»‘i soÃ¡t, hiá»ƒn thá»‹ tráº¡ng thÃ¡i Ä‘ang Ä‘á»‘i soÃ¡t vÃ  áº©n nÃºt thá»­ láº¡i/há»§y Ä‘Æ¡n (trÃ¡nh `409 BOOKING_RETRY_REQUIRES_RECONCILIATION` / `BOOKING_PAYMENT_UNRESOLVED`).
   - Vá»›i **BookingSelection**: vÃ© lÆ°á»£t báº¯t buá»™c `serviceDate` (tá»« hÃ´m nay Ä‘áº¿n +7 ngÃ y theo UTC+7) vÃ  2 ga `originStationId !== destinationStationId`; vÃ© Pass khÃ´ng gá»­i ga/ngÃ y Ä‘i náº¿u BE khÃ´ng yÃªu cáº§u.
   - Vá»›i **Eligibility**: náº¿u `fallbackToOrdinary = true`, UI cáº§n thÃ´ng bÃ¡o rÃµ cho ngÆ°á»i dÃ¹ng biáº¿t há»“ sÆ¡ Æ°u Ä‘Ã£i chÆ°a duyá»‡t/háº¿t háº¡n nÃªn há»‡ thá»‘ng táº¡m tÃ­nh theo giÃ¡ thÆ°á»ng (`ORDINARY`).
6. **XÃ¡c thá»±c JWT trÃªn FE khi test local:**
   - Token chá»‰ lÆ°u trong in-memory store (`app/session-store.ts`), tuyá»‡t Ä‘á»‘i khÃ´ng ghi vÃ o `localStorage` hay `sessionStorage`. NgÆ°á»i test cáº§n Ä‘Äƒng nháº­p qua mÃ n `/login` (gá»i `POST /api/v1/auth/login` rá»“i `/api/v1/auth/me` vÃ  `establishSession`) Ä‘á»ƒ cÃ³ phiÃªn há»£p lá»‡ trÆ°á»›c khi táº¡o Ä‘Æ¡n.

