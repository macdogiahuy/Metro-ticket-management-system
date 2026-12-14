# FE-05 — Nối vé của tôi, QR và lịch sử với backend

Phạm vi: UC13–UC15 trên bản `dev` nền `81eecc3`. Chỉ sửa frontend FE-05; không sửa backend, SQL migration hoặc database cloud.

## Đã nối

| Màn hình | API backend hiện có | Hành vi |
| --- | --- | --- |
| `/app/tickets` | `GET /api/v1/tickets` | Đọc `code`, `productType`, trạng thái, thời hạn và `qrAvailable`; phân trang bằng API, 20 vé/trang |
| Chi tiết vé | `GET /api/v1/tickets/{id}` | Đọc envelope `ticket` + `tripSuggestions`, hiển thị gợi ý không giữ chỗ |
| QR của tôi | `GET /api/v1/tickets/{id}/qr` | Đọc PNG hiện hành, xem/tải/in; kiểm tra `qrAvailable` từ chi tiết trước khi tải |
| `/app/orders` | `GET /api/v1/orders` | Phân trang, lọc `fromDate`/`toDate`, mã đơn và lịch sử phiên bản; phân biệt xác nhận miễn phí với thời điểm đã thanh toán |
| `/app/payments` | `GET /api/v1/payments` | Dùng DTO lịch sử riêng, đọc đúng `code`, thời điểm thu, đối soát và các khoản hoàn; phân trang/lọc ngày |

- Khớp DTO `TicketContracts.cs`, không dùng alias cũ `ticketCode`/`productName` hoặc DTO tạo thanh toán để đọc lịch sử.
- Dùng Axios chung để gửi bearer token và `operatorCode` cấu hình. Query key chứa user ID; requests có AbortSignal; không giữ dữ liệu người trước khi đổi tài khoản.
- QR là Blob riêng do màn hình quản lý; hủy request và revoke object URL khi đóng/đổi trạng thái/unmount. Không tự tạo credential hoặc lưu QR/token vào browser storage.
- Quyền hiển thị QR do backend quyết định, không suy luận từ đồng hồ client. Xử lý lỗi 401/403/404/409 và loading/empty/error/retry.
- Tiền tệ VND theo hợp đồng backend (không chia 100); mốc thời gian hiển thị UTC+7. Hoàn tiền đang chờ không hiển thị là đã hoàn và không trừ khỏi số tiền giao dịch gốc.
- Giữ hành động retry thanh toán có sẵn cho giao dịch Failed/Expired; việc cho phép retry vẫn do backend quyết định. Không mở rộng/sửa luồng checkout FE-04.

## Cấu trúc code

- `frontend/src/features/tickets/MyTicketsPage.tsx`: danh sách, chi tiết, PNG và vòng đời QR.
- `frontend/src/features/tickets/HistoryWorkspace.tsx`: hai lịch sử riêng.
- `frontend/src/features/tickets/model.ts`, `shared.tsx`, `tickets.css`: bộ lọc, phân trang, hiển thị và lỗi dùng trong FE-05.
- `frontend/src/api/types.ts`, `endpoints.ts`: cập nhật đúng hợp đồng API FE-05. API `ticketQr` cũ của checkout giữ nguyên; viewer FE-05 dùng `ticketQrBlob` để tự quản lý object URL.
- Route trong `app/App.tsx` trỏ đến FE-05; giữ re-export từ các module cũ để không phá import hiện có.

## Xác minh ngày 03/12/2026

- `npm.cmd run typecheck`: PASS.
- `npm.cmd run build`: PASS.
- `npm.cmd run test`: 18/18 PASS, gồm 15 test mới tại `frontend/tests/fe05.test.tsx`.
- `npm.cmd run lint`: không có lỗi/cảnh báo mới trong FE-05; 12 warning có sẵn nằm ở các module khác.
- Test frontend dùng Axios adapter thay vì mock các wrapper API: kiểm tra bearer token, tên trường JSON backend, trang API, lọc ngày, phiên bản đơn, hoàn Pending/Succeeded, lỗi QR, revoke object URL và đổi người dùng.
- Kiểm thử browser tự động bằng Edge headless với frontend Vite + backend ASP.NET thật + PostgreSQL 17 test riêng: 9 nhóm kiểm tra PASS, 13 API response, không lỗi API/JavaScript.
- Dữ liệu test riêng: 22 đơn + 22 thanh toán + 8 vé; 1 vé có QR hiện hành, 7 vé tương lai chưa cho xem QR. Backend dùng đủ migration 001–018. Danh sách lịch sử tải 20 + 2 bản ghi bằng API thật.
- Browser đã thử đăng nhập, chi tiết/QR, tải PNG, đọc lại PNG cùng credential, lọc ngày/rỗng/reset, lịch sử/phiên bản, phân trang và viewport 390px. PNG tải xuống có chữ ký PNG hợp lệ và khớp bytes API. Không gọi provider thanh toán hoặc SMTP.
- In QR được kiểm tra ở component bằng gọi `window.print()`; chưa thử máy in vật lý. Các khoản hoàn Pending/Succeeded được kiểm tra bằng response fixture theo DTO; browser dùng DB test không có khoản hoàn.

Bằng chứng browser tóm tắt: `docs/qa/evidence/fe05-browser-2026-12-03.json`. Công cụ/fixture test tạm ở `%TEMP%/metro-fe05-browser-20261203`; không thêm dependency E2E vào package của ứng dụng.

## Chạy với môi trường khác

Frontend đọc `VITE_API_BASE_URL` và `VITE_OPERATOR_CODE` như cấu hình hiện có. Backend cần schema đến migration 018, tài khoản hợp lệ, dữ liệu operator và khóa QR ổn định khớp credential.

Neon production đã kiểm tra trước đó vẫn thiếu migration 010–018 và dữ liệu nền. Kết quả test cục bộ không thay đổi tình trạng này; đợt FE-05 không triển khai hoặc seed cloud. Cần xử lý DB cloud riêng trước khi nghiệm thu FE-05 trên cloud.
