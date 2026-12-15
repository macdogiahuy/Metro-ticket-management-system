# Danh mục thiết bị soát vé

Migration `023_gate_devices.sql` bổ sung `metro.gate_devices`. Mỗi thiết bị có nhà vận hành, nhà ga, mã duy nhất trong nhà vận hành, tên, loại cổng `ENTRY`/`EXIT`/`BOTH`, trạng thái `ACTIVE`/`DISABLED`/`MAINTENANCE` và cờ `is_simulated`. Nhật ký AFC cũ được giữ nguyên.

`GET /api/v1/gate/devices?operatorCode=...&stationId=...&action=ENTRY` trả `{ items: [...] }`, chỉ cho StationStaff/Admin có membership đang hoạt động trong nhà vận hành. `action` có thể bỏ qua để xem cả hai loại cổng. Không có thiết bị phù hợp trả danh sách rỗng; lỗi nguồn dữ liệu trả 503. Phản hồi không cache.

Màn hình `/staff/gate` lấy operator từ danh sách ga, tải thiết bị theo ga và loại cổng, yêu cầu chọn thiết bị và xóa lựa chọn khi thay ga/loại cổng. Không có mã mặc định hay nhập tay. Danh sách rỗng/lỗi khóa nút xác thực và cho tải lại.

Backend kiểm tra lại thiết bị trước khi xử lý lượt quét, giữ khóa đọc đến khi commit. Mã không đăng ký trong nhà vận hành trả `GATE_DEVICE_NOT_FOUND` (404); sai ga, không ACTIVE hoặc sai loại cổng trả lần lượt `GATE_DEVICE_STATION_MISMATCH`, `GATE_DEVICE_UNAVAILABLE`, `GATE_DEVICE_ACTION_MISMATCH` (409). Đọc lại yêu cầu đã hoàn tất vẫn trả kết quả gốc, kể cả thiết bị đã bị khóa sau đó. Không bổ sung phân quyền nhân viên theo thiết bị/ga/ca.

Áp dụng `infra/database/deploy.sql` trước khi chạy backend mới. Seed demo có thêm `seeds/gate_demo_devices.sql`: tạo một cổng vào và một cổng ra cho mỗi ga của `DEMO-METRO`, gắn `is_simulated=true`, không ghi đè thiết bị có sẵn. UI ghi rõ thiết bị mô phỏng. Có thể chạy riêng seed này sau migration để tránh thay đổi lại tài khoản, giá vé hoặc lịch demo. Những thiết bị này không kết nối phần cứng thực tế.

Thiết bị thực tế cần được quản trị đăng ký trong danh mục với ga và loại cổng tương ứng, `is_simulated=false`; tính năng này chưa thêm màn hình quản trị thiết bị hoặc tích hợp điều khiển cổng vật lý.

Ghi chú môi trường backend local hiện tại: lịch sử DB có version 019 tên `019_reference_content.sql`, trong khi repo có `019_profile_citizen_verification.sql`. Gói deploy tổng dừng ở kiểm tra checksum và rollback; không sửa tên/checksum cũ để vượt kiểm tra. Migration 022 đã được áp dụng riêng sau khi xác nhận version 021 khớp repo và cấu trúc ga hỗ trợ khóa ngoại, sau đó chạy riêng seed thiết bị. Cần đối chiếu lịch sử 019 trước khi dùng lại gói deploy tổng trên DB này. Deploy tổng và toàn bộ test soát vé đã chạy thành công trên PostgreSQL test độc lập.

Sau khi đồng bộ dev có migration `020_reference_content.sql`, ba migration chưa phát hành của nhánh này được đánh số lại thành `021_single_trip_product_code.sql`, `022_srs_periodic_passes.sql` và `023_gate_devices.sql`. Các số 020/021/022 của lần chạy thử local cũ không còn là số trong gói triển khai chính thức. Không chạy deploy tổng lên DB thử cũ khi lịch sử/checksum chưa khớp; không sửa checksum để vượt kiểm tra. Chưa thay đổi DB local trong bước đồng bộ Git.
