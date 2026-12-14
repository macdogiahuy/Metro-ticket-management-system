# Báo cáo Rà soát Lỗi ngầm & Bộ Test Case API theo Chức năng

- **Ngày kiểm tra:** 09/12/2026
- **Nhánh:** `feature/QA-02-newman-api-regression` (từ `origin/dev` `0428cf1`)

## 1. Tổng hợp kết quả chạy test toàn dự án

| Bộ kiểm thử | Lệnh chạy | Kết quả | Ghi chú |
|---|---|---|---|
| Backend Build | `dotnet build backend/Metro.sln --configuration Release --no-restore --warnaserror` | **PASS** (0 Warning, 0 Error) | Chạy ngoài sandbox do `Microsoft.Build.Tasks.Git` đọc `.git/config` |
| Backend Unit Tests | `Run-PostgresTests.ps1` (`Metro.UnitTests.dll`) | **239/239 PASS** (0 Failed, 0 Skipped) | 64 ms |
| Backend Integration + PostgreSQL 17 | `Run-PostgresTests.ps1` (`Metro.IntegrationTests.dll` trên `deploy.sql`) | **186/186 PASS** (121 Postgres tests, 0 Skipped) | 1 m 49 s |
| Frontend Build | `cd frontend && npm run build` | **PASS** (`✓ built in 1.50s`) | TypeScript + Vite |
| Frontend Lint (`oxlint`) | `cd frontend && npm run lint` | **0 Error / 7 Warning** | 7 warning tại `src/lib/antd-feedback.ts:27-33` |
| Frontend Vitest (toàn bộ) | `cd frontend && npm test --silent` | **96/97 PASS** (1 timeout) | `admin-workspaces.test.tsx:429` timeout `5259ms > 5000ms` khi chạy tải cao; chạy riêng **31/31 PASS** (`1089ms`) |
| Newman 6 kịch bản (DB seed) | `npx newman run docs/postman/Metro.QA02.Regression.postman_collection.json` | **33/33 Requests, 34/34 Assertions PASS** | Chạy trên PostgreSQL 17 + `deploy.sql` + `demo_seed.sql` + `Metro.API.dll` |

## 2. Các lỗi ngầm đã phát hiện (có bằng chứng code)

| Mức độ | Vị trí | Mô tả lỗi ngầm | Đề xuất xử lý |
|---|---|---|---|
| **P1** | `backend/src/Metro.Infrastructure/Booking/BookingPaymentGuard.cs:22-32, 54-65`, `Payments/PaymentService.cs:152-153` | `IsFinalNoCharge` yêu cầu `verified_at != null` và `reconciliation_status = 'MATCHED'`, nhưng trong `backend/src` chưa có job/endpoint đối soát cập nhật hai cột này. Sau một lần thanh toán lỗi/hết hạn, `POST /payments/{id}/retry` trả `409 BOOKING_RETRY_REQUIRES_RECONCILIATION`, `POST /orders/{id}/cancel` trả `409 BOOKING_PAYMENT_UNRESOLVED`, và đơn mới bị chặn `409 BENEFICIARY_PAYMENT_IN_PROGRESS`. | Bổ sung background reconciler / webhook failure reconciliation cập nhật `verified_at` + `reconciliation_status = 'MATCHED'` khi giao dịch kết thúc không thu. |
| **P2** | `backend/src/Metro.Application/Abstractions/Payment/PaymentContracts.cs:5` | `PaymentResponse` chưa trả `verifiedAt` và `reconciliationStatus`, nên FE không biết giao dịch đã đối soát xong hay chưa để bật/tắt nút Retry/Cancel. | Bổ sung 2 field tùy chọn hoặc giữ FE xử lý `409` rõ ràng cho người dùng. |
| **P2** | `backend/src/Metro.API/Endpoints/HealthEndpoints.cs:38-42` | `/health` chỉ kiểm tra `SELECT count(*) FROM metro.schema_migrations`, vẫn trả `200 healthy` dù DB thiếu migration mới (ví dụ `010–018`). | Kiểm tra version migration tối thiểu hoặc readiness check theo schema yêu cầu. |
| **P2** | `frontend/src/layouts/navigation.json:2-8`, `frontend/.env.example` | Route `/booking` chưa có liên kết trong `navigation.json`; `VITE_PRODUCT_CODE_SINGLE` để trống nên màn `/booking` báo không tìm thấy sản phẩm nếu chưa cấu hình env. | Thêm link điều hướng tới `/booking` hoặc đồng bộ với `/app/bookings` và ghi chú env bắt buộc. |
| **P3** | `frontend/tests/admin-workspaces.test.tsx:429` | Test `serializes manually entered stop times...` dễ vượt quá `5000ms` timeout mặc định của Vitest khi chạy song song toàn suite (`5259ms`). | Tăng timeout riêng cho test này hoặc tối ưu mount/AntD DatePicker trong test. |
| **P3** | `frontend/src/lib/antd-feedback.ts:27-33` | 7 cảnh báo `react(immutability)` từ `oxlint` do gán đè thuộc tính `message.*` trong hook. | Chuyển việc đồng bộ instance sang `useEffect`. |

## 3. Bộ Test Case cho từng API chức năng

| Nhóm API | ID | Endpoint & Method | Kịch bản kiểm thử (`+` / `−` / `R` / `C`) | Expected | Trạng thái |
|---|---|---|---|---|---|
| **1. Health** | API-HLT-01 | `GET /health/live` | `+` Liveness probe | `200`, `status="healthy"` | PASS (Newman 1.1) |
| | API-HLT-02 | `GET /health` | `+` DB + Storage readiness | `200 healthy` (lưu ý giới hạn schema version ở mục 2) | PASS (Integration) |
| **2. Auth** | API-AUTH-01 | `POST /api/v1/auth/register` | `−` Mật khẩu yếu | `400 ProblemDetails` (`WEAK_PASSWORD`) | PASS (Newman 1.2) |
| | API-AUTH-02 | `POST /api/v1/auth/register` + `/verify-email` | `+` Đăng ký hợp lệ + xác minh email | `201` -> `204 No Content` | PASS (Newman 1.3–1.4) |
| | API-AUTH-03 | `POST /api/v1/auth/login` + `GET /api/v1/auth/me` | `+` Đăng nhập đúng tài khoản seed; `−` sai mật khẩu | `200` + JWT / `401` | PASS (Newman 1.5–1.7) |
| | API-AUTH-04 | `POST /api/v1/auth/refresh`, `/logout` | `+` Làm mới token & thu hồi phiên; `−` token đã revoke | `200` / `401` | PASS (Integration `AuthEndpointsTests`) |
| **3. Profile & Eligibility** | API-PRF-01 | `GET/PUT /api/v1/me` | `+` Đọc/cập nhật hồ sơ; `−` đổi họ tên/ngày sinh khi đã khóa | `200` / `409 IDENTITY_FIELDS_LOCKED` | PASS (Integration `ProfileEndpointsTests`) |
| | API-PRF-02 | `POST /api/v1/me/eligibility` + `/evidence` | `+` Nộp hồ sơ ưu đãi + upload JPG/PNG/PDF ≤5 MiB; `−` sai magic bytes/quá 3 file | `201` / `400`/`409` | PASS (Integration `ProfileEndpointsTests`) |
| | API-PRF-03 | `GET/POST /api/v1/eligibility/*` | `R` Passenger gọi duyệt hồ sơ bị chặn; Admin duyệt/từ chối | `403` (Passenger) / `200` (Admin) | PASS (Integration `ProfileEndpointsTests`) |
| **4. Catalog & Metro Map** | API-CAT-01 | `GET /api/v1/lines`, `/api/v1/stations` | `+` Lọc tuyến/ga `ACTIVE` theo `operatorCode`; `−` `lineId` không tồn tại | `200` / `404` | PASS (Newman 2.1–2.2) |
| | API-CAT-02 | `GET /api/v1/journeys`, `/api/v1/service-status` | `+` Tìm hành trình hợp lệ & xem trạng thái dịch vụ | `200` (`options.length >= 1`) | PASS (Newman 2.3–2.4) |
| | API-CAT-03 | `GET /api/v1/metro/map`, `/metro/stations/search` | `+` Lấy GeoJSON tuyến/ga & tìm kiếm ga | `200` | PASS (Integration `MetroMapEndpointsTests`) |
| **5. Fare Quote** | API-FARE-01 | `GET /api/v1/fares/quote` | `+` Báo giá `SINGLE_TRIP` có `originStationId` + `destinationStationId`; `−` thiếu ga | `200` / `400 JOURNEY_REQUIRED_FOR_SINGLE_TRIP` | PASS (Newman 2.5 & Integration `FareQuoteEndpointsTests`) |
| | API-FARE-02 | `GET /api/v1/fares/quote` | `+` Ưu đãi `ELDERLY`/`STUDENT`/`CHILD_UNDER_6` & fallback `ORDINARY` | `200`, đúng `appliedEligibilityGroup` & `fallbackToOrdinary` | PASS (Integration `FareQuoteEndpointsTests`) |
| **6. Booking & Payment** | API-BOOK-01 | `POST /api/v1/orders`, `/orders/{id}/cancel` | `+` Tạo draft + hủy đơn chưa thanh toán (`Idempotency-Key`) | `201` -> `200 CANCELLED` | PASS (Newman 3.1–3.2) |
| | API-BOOK-02 | `POST /orders` -> `/confirm` -> `POST /payments` -> `POST /webhooks/momo` | `+` Luồng đặt vé + xác nhận + thanh toán + webhook ký HMAC `X-MoMo-Signature` | `201` -> `200` -> `201` -> `200` (`SUCCEEDED`) | PASS (Newman 3.3–3.7) |
| | API-BOOK-03 | `POST /api/v1/payments/{id}/retry` | `−` Retry khi chưa đối soát (`reconciliation_status != MATCHED`) | `409 BOOKING_RETRY_REQUIRES_RECONCILIATION` | PASS (Integration `BookingEndpointsTests`; xem lỗi ngầm P1) |
| **7. Ticket & History** | API-TKT-01 | `GET /api/v1/tickets`, `/tickets/{id}`, `/tickets/{id}/qr` | `+` Xem danh sách vé, chờ `TicketIssuanceWorker` cấp QR, tải ảnh PNG QR | `200`, `qrAvailable=true`, `Content-Type: image/png` | PASS (Newman 4.1–4.3) |
| | API-TKT-02 | `GET /api/v1/orders`, `/api/v1/payments`, `POST /orders/{id}/issue-free` | `+` Lịch sử đơn/thanh toán & phát hành vé miễn phí | `200` | PASS (Integration `TicketEndpointsTests`) |
| **8. Gate & Staff** | API-GATE-01 | `POST /api/v1/gate/scans` | `R` Passenger gọi scan bị chặn `403`; Staff scan entry/exit idempotent | `403` / `200` | PASS (Newman 4.4 & Integration `GateEndpointsTests`) |
| | API-GATE-02 | `POST /api/v1/gate/lookup`, `/gate/tickets/{id}/qr-challenges`, `/qr-support` | `+` Staff tra cứu vé (ghi audit) & cấp lại QR; `R` Passenger bị chặn `403` | `200` / `403` | PASS (Newman 5.1–5.3 & Integration `GateEndpointsTests`) |
| **9. Refund & Ticket Change** | API-RFD-01 | `POST /api/v1/refunds`, `/refunds/{id}/approve`, `GET /refunds/{id}` | `+` Tạo yêu cầu hoàn tiền & Admin duyệt; `R` kiểm quyền | `201` -> `200` / `403` | PASS (Integration `CancellationRefundExchangeEndpointsTests`) |
| | API-CHG-01 | `POST /api/v1/tickets/{id}/change-requests`, `/approve` | `+` Đổi vé & Staff/Admin duyệt | `201` -> `200` / `403` | PASS (Integration `CancellationRefundExchangeEndpointsTests`) |
| **10. Admin & Reports** | API-ADM-01 | `GET /api/v1/admin/products`, `POST /admin/notices`, `/publish` | `+` Danh sách sản phẩm & tạo/công bố thông báo dịch vụ | `200` / `201` -> `200` | PASS (Newman 6.1–6.4) |
| | API-ADM-02 | `GET /api/v1/reports/revenue`, `/reports/tickets`, `/reports/revenue/export` | `+` Báo cáo doanh thu & vé; `R` Passenger bị chặn `403` | `200` / `403` | PASS (Newman 6.5–6.6 & Integration `ReportEndpointsTests`) |
