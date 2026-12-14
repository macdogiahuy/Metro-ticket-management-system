# Kiểm tra hệ thống Metro và Neon — 03/12/2026

Thời điểm đọc cloud: **2026-12-03 18:48:49 (Asia/Bangkok, UTC+7)**. Nhánh Git: `dev`, commit `81eecc37cbbadf11c8a358140cdbc44addc40f8f`.

## Kết luận

**Database Neon chưa tương thích với code hiện tại: thiếu 17 bảng, 6 cột trên các bảng đã có và migration 010–018. Dữ liệu nền phục vụ vận hành/bán vé đang trống.** PostgreSQL và Object Storage vẫn kết nối được.

- Neon có **104 bảng vật lý**: 97 trong `metro`, 7 bảng ASP.NET Identity trong `public`.
- Schema đầy đủ từ cùng commit có **121 bảng vật lý**: 114 trong `metro`, 7 trong `public`.
- 9 migration đã áp dụng (001–009) đều khớp tên và SHA-256 với source; 010–018 chưa có trong ledger.
- Database test PostgreSQL 17 mới, riêng biệt đã triển khai nguyên `deploy.sql` đến 018, vượt qua `09_verify.sql` và toàn bộ **422 kiểm tra backend**, không thất bại/bỏ qua.
- Kết quả cho thấy cloud đang chậm hơn phiên bản code. Không có bằng chứng trong lần kiểm tra này rằng bảng đã từng tồn tại rồi bị xóa; muốn kết luận mất dữ liệu lịch sử cần đối chiếu backup/PITR/audit của Neon.

## Phạm vi và cách kiểm tra

- Kết nối trực tiếp bằng cấu hình `backend/.env.local`; nhãn branch trong file là `production`, branch ID `br-hidden-grass-b3wdynvr`, database `neondb`. Không kiểm kê các project/branch Neon khác qua control plane.
- Server cloud trả PostgreSQL `18.7 (3190d2f)`, encoding UTF8. Toàn bộ truy vấn audit chạy với `default_transaction_read_only=on`; phiên kiểm tra schema dùng transaction REPEATABLE READ rồi rollback.
- Đọc `pg_catalog`, ledger migration, checksum, bảng/cột, hàm, constraints, indexes, triggers và số lượng bản ghi; không xuất email, mật khẩu, token hay dữ liệu cá nhân.
- So sánh schema cloud với database PostgreSQL 17 mới tạo cục bộ từ package chính thức; kiểm tra thêm 58 bảng EF Core ánh xạ.
- Chạy backend cục bộ nối Neon với connection chỉ đọc, tắt các worker có thể ghi dữ liệu, thử các HTTP GET bên dưới rồi dừng tiến trình.
- Object Storage chỉ thử list tối đa 1 object trong bucket `assets`; không upload/download/xóa object.
- Không áp dụng migration, seed hoặc chạy integration test lên cloud. Các test ghi dữ liệu chỉ dùng database `metro_test_*` riêng trên Docker cục bộ.

## 1. Bảng và migration còn thiếu

| Migration tạo bảng | Bảng còn thiếu trong schema metro |
| --- | --- |
| 010 | `ticket_issuance_jobs`, `ticket_issue_requests` |
| 013 | `booking_requests` |
| 014 | `operation_revisions`, `operations_requests`, `service_disruptions` |
| 015 | `gate_changes`, `gate_requests`, `gate_resolutions`, `gate_undo_authorizations` |
| 016 | `gate_email_attempts`, `gate_email_outbox`, `gate_qr_challenges`, `gate_qr_intents`, `gate_qr_requests`, `gate_qr_verifications` |
| 018 | `line_geometries` |

Các migration **011, 012 và 017** cũng chưa áp dụng; không tạo bảng riêng trong danh sách trên nhưng cập nhật nghiệp vụ, hàm và ràng buộc cần thiết. Cần triển khai đủ **010 → 018** theo đúng thứ tự, không chỉ tạo thủ công 17 bảng.

Script xác minh chính thức trên cloud thất bại ở kiểm tra đầu tiên: **`Migration 012 is not installed` (SQLSTATE P0001)**. Ledger xác nhận thiếu cả 010–018.

## 2. Cột và đối tượng schema còn thiếu

Sáu cột thiếu trên các bảng đã tồn tại, được xác nhận đồng thời từ schema baseline và EF Core:

- `metro.lines.color`
- `metro.payments.order_version`
- `metro.payments.attempt_number`
- `metro.payments.checkout_url`
- `metro.ticket_credentials.version`
- `metro.ticket_credentials.key_id`

So sánh theo tên đối tượng với baseline đầy đủ còn thiếu **11 tên hàm, 98 constraints, 29 indexes và 16 triggers**. Phần lớn gắn với các bảng chưa tạo; đây không phải số sự cố độc lập và không cần sửa bằng DDL rời. Chi tiết nằm trong file evidence JSON.

Các bảng EF Core ánh xạ đều tồn tại nhưng 6 cột trên chưa có. Nhiều bảng nghiệp vụ mới được truy cập bằng SQL trực tiếp, nên chỉ kiểm tra DbContext sẽ bỏ sót 17 bảng thiếu.

Trong schema cloud hiện có: không phát hiện index invalid/not ready, constraint chưa validate hoặc trigger bị disable; có đủ 25 trigger giữ lịch sử theo bộ schema đã triển khai. Đây là kiểm tra trạng thái catalog và script chính thức; không phải rà soát mọi quy tắc dữ liệu bằng truy vấn độc lập.

## 3. Dữ liệu nền hiện tại

| Bảng | Số bản ghi cloud |
| --- | ---: |
| `metro.operators` | 0 |
| `metro.lines` | 0 |
| `metro.stations` | 0 |
| `metro.line_stations` | 0 |
| `metro.ticket_products` | 0 |
| `metro.fare_policy_versions` | 0 |
| `metro.fare_matrix_entries` | 0 |
| `metro.eligibility_policies` | 0 |
| `metro.service_calendars` | 0 |
| `metro.schedule_versions` | 0 |
| `metro.planned_trips` | 0 |
| `metro.planned_stop_times` | 0 |
| `metro.actual_trips` | 0 |
| `metro.operator_accounts` | 0 |
| `metro.account_role_assignments` | 0 |
| `metro.orders` | 0 |
| `metro.payments` | 0 |
| `metro.tickets` | 0 |

Ngoài ra có **3 tài khoản Identity, 2 role Identity, 1 user profile, 6 auth session, 7 audit log và 1 email verification challenge** tại snapshot kiểm tra. Các số đếm là dữ liệu tổng hợp, không sao chép nội dung bản ghi.

Ảnh hưởng:

- Không có operator nên API giá vé trả `404 OPERATOR_NOT_FOUND` và các API danh mục trả mảng rỗng.
- Không có tuyến/ga/thứ tự ga/lịch chạy/giá vé/sản phẩm nên chưa có dữ liệu để tìm hành trình hoặc mua vé, ngay cả sau khi sửa schema.
- Không có operator account/role assignment nên cần cấu hình phân quyền theo nhà vận hành trước khi dùng các workspace nghiệp vụ.
- Orders/payments/tickets rỗng là trạng thái hiện tại, chưa đủ bằng chứng để kết luận mất giao dịch. Các bảng nghiệp vụ có thể hợp lệ khi rỗng trước khi hệ thống vận hành.
- `demo_seed.sql` là dữ liệu demo với tài khoản demo; không được tự động dùng làm dữ liệu cloud production. Dữ liệu nhà vận hành, tuyến/ga, giá và lịch chạy phải có nguồn phù hợp.

## 4. HTTP thực tế từ backend nối Neon

Backend là build của commit nêu trên chạy cục bộ, không phải xác nhận một URL backend đã deploy trên Render.

| HTTP GET | Status | Quan sát |
| --- | ---: | --- |
| `/health/live` | 200 | API đang chạy |
| `/health` | 200 | healthy dù mới có 9 migration |
| `/api/v1/diagnostics/db` | 200 | tables=100 gồm 97 bảng metro + 3 view; migrations=9 |
| `/api/v1/lines` | 200 | Danh mục rỗng |
| `/api/v1/stations` | 200 | Danh mục rỗng |
| `/api/v1/service-status` | 200 | Danh mục rỗng |
| `/api/v1/metro/map` | 200 | Danh mục rỗng |
| `/api/v1/metro/stations/search?q=Ha` | 200 | Danh mục rỗng |
| `/api/v1/fares/quote` | 404 | OPERATOR_NOT_FOUND: No active operator is configured. |
| `/api/v1/auth/me` | 401 | Từ chối request không có token, đúng hành vi |
| `/api/v1/tickets` | 401 | Từ chối request không có token, đúng hành vi |
| `/api/v1/admin/accounts` | 401 | Từ chối request không có token, đúng hành vi |

**Giới hạn của health check:** `HealthEndpoints.cs` chỉ chạy `SELECT count(*) FROM metro.schema_migrations`, không yêu cầu version tối thiểu, checksum hoặc các bảng/cột bắt buộc. Vì vậy `/health` xanh chỉ xác nhận kết nối và storage, chưa chứng minh ứng dụng sẵn sàng chạy với schema này. Nên thêm kiểm tra readiness tương thích schema hiện tại.

Chỉ số `tables=100` của diagnostics đếm `information_schema.tables` trong `metro` nên bao gồm 3 view. Số bảng vật lý thực tế là **97 metro**, tránh so sánh nhầm với tổng **104** tính cả public.

## 5. Build và kiểm thử

| Kiểm tra | Kết quả |
| --- | --- |
| Frontend production build (TypeScript + Vite) | PASS |
| Frontend Vitest | 3/3 test, 2 file, PASS |
| Frontend oxlint | 0 error, 12 warning |
| Backend Release build với --warnaserror | PASS, 0 warning/error |
| Backend unit tests | 239/239 PASS |
| Backend integration tests trên PostgreSQL 17 riêng | 183/183 PASS |
| Runner acceptance của repo | 422 PASS, 121 test được runner nhận diện là PostgreSQL, 0 failed/skipped |
| Triển khai package SQL trên DB test mới | 18/18 migration, checksum khớp source |
| Script 09_verify.sql trên DB test | PASS |
| So khớp đường dẫn + HTTP method frontend với Swagger runtime | 70 call được trích xuất / 140 route-method backend, 0 call không khớp |
| Kết nối cloud PostgreSQL | PASS, schema chưa đủ |
| Neon Object Storage assets, read-only list | PASS |

Các warning lint hiện tại gồm gọi Date/Date.now trong render, setState trong effect và một dependency `payment` thiếu trong effect. File liên quan: `AdminWorkspaces.tsx` và `FigmaPublicPages.tsx`; cần xử lý riêng, chưa có sửa code trong đợt audit này.

So khớp 70 call chỉ xác nhận đường dẫn/method, không chứng minh mọi request/response body hoặc giao diện nghiệp vụ đã được kiểm thử end-to-end. Ba frontend test hiện có chỉ bao phủ smoke, logo và trang hướng dẫn; không đại diện luồng đặt vé/thanh toán/admin/staff.

## 6. Cấu hình local và giới hạn còn lại

- File `backend/.env.local` hiện chứa kết nối Neon và AWS storage; các appsettings đang có không khai báo cấu hình Payment, TicketQr key hoặc SMTP. Cần cấu hình MoMo TEST, khóa QR ổn định và SMTP để sử dụng các tính năng tương ứng ở local. Không suy luận cấu hình trên hosting từ file local này.
- Frontend chưa có file env thực tế; mã có fallback API `http://localhost:5192`. Product code single-trip và VietMap key cần cấu hình theo tính năng. Không gọi cổng thanh toán, gửi SMTP hoặc tạo giao dịch cloud trong đợt kiểm tra.
- Chưa kiểm thử giao diện đầy đủ bằng browser, thanh toán MoMo end-to-end, email delivery, dịch vụ backend/frontend đã deploy hoặc các branch Neon khác.
- Chưa kiểm chứng backup/PITR, phục hồi dữ liệu hoặc lịch sử xóa bảng. Không có sửa code/migration/seed cloud.
- `docs/NEON-SETUP.md` còn ghi 77 bảng/5 migration; tài liệu này đã cũ so với trạng thái thực tế 97 bảng metro/9 migration và code yêu cầu 114 bảng metro/18 migration.

## 7. Thứ tự xử lý đề xuất

1. Chốt đúng project/branch/database cloud và bản phát hành, giữ baseline số liệu trong báo cáo này.
2. Tạo backup DB mới và xác minh khả năng phục hồi; rehearsal package 010–018 trên nhánh DB riêng. Acceptance local đã qua không thay thế rehearsal trên snapshot cloud.
3. Khi có yêu cầu triển khai riêng, áp dụng package chính thức đến 018, chạy `09_verify.sql`, kiểm tra 121 bảng, 6 cột và checksum; không sửa tay ledger/checksum.
4. Nạp dữ liệu nền có nguồn được duyệt: operator, tuyến/ga và liên kết, tọa độ/geometry, sản phẩm/giá vé, lịch/chuyến và phân quyền. Không dùng fixture test trên cloud.
5. Hoàn thiện cấu hình QR/MoMo/SMTP cho môi trường chạy, rồi kiểm tra luồng đăng nhập → tìm hành trình → đặt vé → thanh toán TEST → nhận QR → quét cổng trên môi trường riêng.
6. Bổ sung readiness schema để cảnh báo đúng khi DB không theo kịp code; tăng frontend test cho các luồng nghiệp vụ.

Quy trình triển khai production của repo nằm trong `infra/database/documentation/DEPLOYMENT_GUIDE.md` và `docs/handover/BE-14-PRODUCTION-RELEASE.md`. Đợt này chỉ thực hiện audit; chưa tiến hành phát hành production.

## Bằng chứng

- [Kết quả audit dạng JSON](evidence/system-audit-2026-12-03.json): target, schema, migration, số đếm dữ liệu, các đối tượng thiếu, HTTP và tổng hợp test; không chứa thông tin kết nối bí mật hoặc nội dung tài khoản.
- TRX kiểm thử và log SQL cục bộ nằm tại `C:/Users/ledai/AppData/Local/Temp/metro-system-audit-20261203/`. Thư mục tạm cũng có công cụ đối chiếu dùng cho đợt audit; không đưa vào source ứng dụng.
- SHA-256 package deploy (bytes trên máy): `0deb80c6492ec6aa37cb41db166850fe0d8127f830e48115b80e9e7d3f0e11a9`.
