# API mapping (Phase 1 deliverable)

`Status`: `ready` = endpoint exists and is used by frontend code in this work; `available` = exists, not yet wired; `missing` = requested by UI but no backend endpoint.

| UI Screen | Feature | Backend API | Method | Authentication | Status |
|---|---|---|---|---|---|
| Auth / Login | Đăng nhập | `/api/v1/auth/login` | POST | anonymous | ready |
| Auth / Login | Đăng ký | `/api/v1/auth/register` | POST | anonymous | ready |
| Auth / Login | Xác minh email | `/api/v1/auth/verify-email` | POST | anonymous | ready |
| Auth / Profile | Hồ sơ | `/api/v1/auth/me` | GET | Bearer | ready |
| Header / Logout | Đăng xuất | `/api/v1/auth/logout` | POST | Bearer | ready |
| Home | Số tuyến hoạt động | `/api/v1/lines` | GET | anonymous | ready |
| Map | Overview bản đồ | `/api/v1/metro/map` | GET | anonymous | ready |
| Map / Search | Tìm ga | `/api/v1/metro/stations/search` | GET | anonymous | ready |
| Stations | Danh sách ga/lọc | `/api/v1/stations` | GET | anonymous | ready |
| Lines / Routes | Danh sách tuyến | `/api/v1/lines` | GET | anonymous | ready |
| Journey planner | Tìm hành trình | `/api/v1/journeys` | GET | anonymous | ready |
| Fare / Booking | Báo giá | `/api/v1/fares/quote` | GET | anonymous | ready |
| Service status | Tình trạng vận hành | `/api/v1/service-status` | GET | anonymous | ready |
| Booking | Tạo đơn | `/api/v1/orders` | POST | Bearer + Idempotency-Key | available (PR #109) |
| Booking | Xác nhận đơn | `/api/v1/orders/{id}/confirm` | POST | Bearer + Idempotency-Key | available (PR #109) |
| Booking | Hủy đơn | `/api/v1/orders/{id}` | DELETE | Bearer | available (PR #109) |
| Payment | Tạo thanh toán | `/api/v1/payments` | POST | Bearer | available (PR #109) |
| Payment | Trạng thái | `/api/v1/payments/{id}` | GET | Bearer | available (PR #109) |
| Payment | Retry | `/api/v1/payments/{id}/retry` | POST | Bearer | available (PR #109) |
| Tickets | Danh sách vé | `/api/v1/tickets` | GET | Bearer | ready |
| Tickets | QR PNG | `/api/v1/tickets/{id}/qr` | GET | Bearer | ready |
| Concession | Đăng ký hồ sơ | `/api/v1/me/eligibility` | POST | Bearer | available |
| Concession | Upload minh chứng | `/api/v1/me/eligibility/{id}/evidence` | POST | Bearer | available |
| Gate / Staff | Soát vé | `/api/v1/gate/scans` | POST | Staff/Admin + Idempotency-Key | available |
| Gate / Staff | Tra cứu vé | `/api/v1/gate/lookup` | POST | Staff/Admin | available |
| Admin | Tài khoản | `/api/v1/admin/accounts` | GET | Admin | available (PR #111) |
| Admin | Tuyến/ga | `/api/v1/admin/lines`, `/admin/stations` | GET/POST/PUT | Admin | available (PR #111) |
| Admin | Lịch/chuyến | `/api/v1/admin/schedules`, `/admin/trips` | GET/POST/PUT | Admin | available |
| Admin | Báo cáo | `/api/v1/reports/revenue`, `/reports/tickets` | GET | Admin | available |
| Support / Feedback | Gửi yêu cầu | — | — | — | **missing** (do not fake) |
| Admin Dashboard | Biểu đồ demo | — | — | — | **missing** → must use `/api/v1/reports/*` |

Notes:
- `operatorCode` is optional on all public endpoints; use `VITE_OPERATOR_CODE` when the deployment serves a single operator.
- `Idempotency-Key` is required by convention for order/payment/gate/admin writes (backend filter accepts optional but replays when present).
- No frontend-generated prices, statuses, QR codes, schedules, or ticket validity.
