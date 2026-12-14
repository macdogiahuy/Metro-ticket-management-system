# BE-08 / BE-09 — Ghi chú thiết kế phát hành vé

> Tóm tắt từ rà soát `infra/database/migrations/001–006` và code trên `dev` ngày 20/11/2026.
> Dùng để chốt thiết kế trước khi viết BE-08 (Payment MoMo TEST) và BE-09 (Vé + QR).

## TL;DR

- BE-08 **không tự viết logic phát hành và không gọi service BE-09**: gọi SQL function `metro.confirm_payment_and_issue_tickets(...)` — hàm này đã phát hành vé trong cùng transaction.
- BE-09 chỉ đọc/quản lý vé, cấp QR credential, phát hành vé miễn phí (`metro.issue_free_order`) và chặn trùng hiệu lực.
- Đơn đủ điều kiện khi: chữ ký verified + amount/currency khớp + payment `PENDING` + order `HELD`/`PENDING_PAYMENT` + hold xác nhận thành công.
- **5 khoảng trống cần chốt**: payment↔order version, job kích hoạt 00:00, QR/version credential, nguồn operator, khóa theo user.

---

## 1. Trách nhiệm hai task

| Task | Issue | Người làm | Thời gian | DoD chính |
|---|---|---|---|---|
| BE-08 · Payment MoMo TEST | #26 | M01 (Huy) | 01–04/12 | `confirm_payment_and_issue_tickets`; callback trùng idempotent; CI xanh; tự merge |
| BE-09 · Phát hành vé + QR | #25 | M02 (Tuyên) | 25–28/11 | 1 vé/người/đơn; QR hash + **version**; trẻ <6 miễn phí không tạo payment; chặn trùng hiệu lực |

Phụ thuộc: BE-08 ← BE-07; BE-09 ← BE-02B.

## 2. Luồng thanh toán → phát hành

BE-08 gọi:

```sql
SELECT metro.confirm_payment_and_issue_tickets(
    p_operator_id, p_payment_id, p_provider_event_id,
    p_event_idempotency_key, p_payload_hash,
    p_received_amount_minor, p_received_currency, p_signature_verified
);
-- trả về số vé đã phát hành (integer)
```

Hàm (`005_transactional_capacity_retention.sql:328`) làm, **trong 1 transaction**:

1. Kiểm tra event key/idempotency key không rỗng, `p_signature_verified = true`, `payload_hash` là SHA-256 hex thường, amount/currency có mặt.
2. `SELECT ... FOR UPDATE` theo thứ tự cố định **payment → order → order_item → capacity_hold** (tránh deadlock).
3. `INSERT payment_events ... ON CONFLICT DO NOTHING` để claim event: trùng cùng payment → trả số vé hiện có (`DUPLICATE`/`ALREADY_PROCESSED`); trùng payment khác → lỗi `23505`.
4. So khớp amount/currency giữa webhook, `payments` và `orders.fare_snapshot`.
5. `confirm_capacity_hold` cho item có `capacity_controlled`.
6. `payments.status = SUCCEEDED` (`verified_at`, `succeeded_at`); `orders.status = PAID` rồi `ISSUED`.
7. `INSERT INTO metro.tickets`: `generate_series(1, order_items.passenger_count)` → **1 vé cho mỗi `(order_item, sequence_no)`**, `status = 'ISSUED'`, `ticket_code = TKT-<orderItemUuid>-<seq>`, `ON CONFLICT (operator_id, order_item_id, sequence_no) DO NOTHING`.

**BE-08 làm gì thêm**: verify chữ ký MoMo, tính `payload_hash` (SHA-256, lowercase hex), gọi hàm, map lỗi SQL sang ProblemDetails có `code` ổn định. Không tự insert vé, không gọi BE-09.

**BE-09 làm gì**: đọc vé/QR/lịch sử; phát hành vé miễn phí qua `metro.issue_free_order` (`006:912`, không tạo payment); quản lý `ticket_credentials`; chặn trùng hiệu lực.

## 3. Điều kiện phát hành & nguồn dữ liệu

Điều kiện (function dòng 351–473): event/idempotency key hợp lệ, chữ ký verified, hash + amount/currency đúng; `payments.status = 'PENDING'`; `orders.status ∈ ('HELD','PENDING_PAYMENT')`; item capacity-controlled có hold active và confirm được.

| Dữ liệu vé | Nguồn |
|---|---|
| Phiên bản đơn | `orders.order_version`; trigger `fill_ticket_travel_context()` (`006:746`) copy sang `tickets.order_version`; bản CONFIRMED nằm ở `order_versions` (`uq_order_versions_current`) |
| Người đi | `orders.beneficiary_user_id` → `tickets.holder_user_id` |
| Sản phẩm | `order_items.ticket_product_id` |
| Ngày đi | `COALESCE(orders.service_date, planned_trips.service_date)` |
| Ga đi/đến | `order_items.origin_station_id`, `destination_station_id` |
| Giá | `orders.fare_policy_version_id` + `orders.fare_snapshot` / `order_items.fare_snapshot`, `unit_price_minor` — **không tính lại** |
| Hiệu lực | `ticket_products.expiry_rule`; `SINGLE_JOURNEY` → `[00:00 ngày đi, 00:00 hôm sau)` giờ `Asia/Ho_Chi_Minh` |

## 4. Năm khoảng trống cần chốt trước khi code

### 4.1. Payment gắn đúng phiên bản đơn
`payments` (`003:174`) **chỉ có `order_id`, không có `order_version`**. Function cũng đọc `orders`, không đọc `order_versions`. Nếu đơn đổi ga/ngày nhưng vẫn cùng tổng tiền, callback vẫn phát hành theo bản mới.

→ Đề xuất: migration 007 thêm `payments.order_version` + FK `(operator_id, order_id, order_version)`; BE-08 đối chiếu với dòng `order_versions.status = 'CONFIRMED'` trước khi gọi function.

### 4.2. Ai cấp vé tương lai lúc 00:00
Hiện **không có job nào** chuyển `ISSUED → ACTIVE`. Vé được tạo ngay khi thanh toán với `effective_from` = 00:00 ngày đi. Đặc biệt: `ex_tickets_no_overlapping_validity` (`006:737`) chỉ áp dụng cho `ACTIVE/IN_USE`, nên chặn trùng hiệu lực chưa có tác dụng lúc phát hành.

→ Đề xuất: rule `automation_rules` (`trigger_type = 'SCHEDULE'`) chạy 00:00 daily, update idempotent `ISSUED → ACTIVE` where `effective_from <= now()`; lỗi/status vào `automation_runs` + `automation_work_queue` (`manual_fallback = true`), trace bằng `correlation_id` và `audit_logs`. Retry theo `correlation_id` để không phát hành đôi. Cần đồng bộ với `Ticket.IsValidAt` trong C# đang coi `ISSUED` hợp lệ.

### 4.3. QR ổn định & “phiên bản credential”
`ticket_credentials` (`003:217`) lưu **hash** (`token_hash` SHA-256 hex), `token_last4`, `credential_type`, `status`, `issued_at`, `replaced_by_id`; **không lưu token/QR plaintext, không có cột `version`**.

→ Đề xuất: sinh QR deterministic từ dữ liệu ổn định (ký `operator_id + ticket.correlation_id + credential.id`) để mở lại vẫn ra chuỗi cũ; định nghĩa “version” bằng **chuỗi `replaced_by_id`** + `credential_type` + `issued_at`. Khi cấp lại: credential cũ → `REPLACED` (hiện `revoke_unused_ticket`/`apply_ticket_change` đang dùng `REVOKED`), credential mới trỏ `replaced_by_id` tới cũ. Chốt chiều trỏ trước khi code.

### 4.4. Operator lấy từ nguồn nào
JWT hiện **không có claim operator** (`AuthService` chỉ có `sub`, `email`, `roles`). `IOperatorContext.CurrentOperatorId` chỉ được set bởi caller tin cậy — hiện mới có BE-05 `CatalogService` set từ `operatorCode` validate hoặc operator active mặc định.

→ Đề xuất: BE-08/09 resolve operator từ **`metro.operator_accounts` của user đã xác thực** (1 operator → set context; nhiều operator → bắt chọn rõ ràng/claim). **Không tin header/query do client gửi.** Truyền `p_operator_id` vào SQL function; mọi bảng đều composite `(operator_id, id)`.

### 4.5. Hai đơn cùng người phát hành đồng thời
Đã có: row-lock `FOR UPDATE` payment → order → item → hold; dedupe event bằng unique `(operator_id, provider_event_id)` và `(operator_id, idempotency_key)`; phát hành idempotent bằng `ON CONFLICT (operator_id, order_item_id, sequence_no) DO NOTHING`.

**Chưa có**: khóa ở mức user; exclusion constraint chỉ chặn khi vé `ACTIVE/IN_USE`.

→ Nếu yêu cầu “không có 2 đơn hoạt động đồng thời cho cùng người”, thêm advisory lock theo `hash(operator_id, beneficiary_user_id)` hoặc partial unique index — cần xác nhận có bắt buộc không.

## 5. Tham chiếu nhanh

| Nội dung | File |
|---|---|
| `confirm_payment_and_issue_tickets`, `cancel_unpaid_order`, `revoke_unused_ticket` | `infra/database/migrations/005_transactional_capacity_retention.sql` (328, 516, 583) |
| `issue_free_order`, `apply_ticket_change`, `fill_ticket_travel_context`, `ex_tickets_no_overlapping_validity` | `infra/database/migrations/006_srs_v1_2_alignment.sql` (912, 1005, 746, 737) |
| `orders`, `order_items`, `payments`, `payment_events`, `tickets`, `ticket_credentials` | `infra/database/migrations/003_ticketing_finance_capacity.sql` (84, 108, 174, 191, 201, 217) |
| `order_versions` | `infra/database/migrations/006_srs_v1_2_alignment.sql` (211) |
| `automation_rules`, `automation_runs`, `automation_work_queue` | `infra/database/migrations/004_support_analytics_automation.sql` (160, 177, 201) |
