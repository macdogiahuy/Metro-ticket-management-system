# Hoàn thiện giá vé, lịch sử đơn và nghiệp vụ nhân viên tại cổng

Nội dung dưới đây có thể dùng để tạo PR vào `dev` từ nhánh `feature/staff-gate-ticketing-20261215`.

## Summary

Kết nối vé lượt với sản phẩm `SINGLE_TRIP`, công bố giá vé ngày/tuần/tháng theo SRS và bổ sung thao tác hủy hợp lệ trong lịch sử đơn. Nhân viên có giao diện soát vé, chọn thiết bị/chuyến và tra cứu QR thống nhất; dữ liệu phiên đăng nhập không bị phản hồi của tài khoản cũ ghi đè.

## Related Issue

Các phần FE-05/FE-06, BE-07/BE-10/BE-11 và yêu cầu kiểm thử thủ công trong phiên làm việc ngày 15/12/2026. Chưa gắn một issue GitHub riêng cho gói thay đổi này.

## Changes

- [x] Feature
- [x] Bug fix
- [x] Refactoring
- [x] Documentation

## Implementation Details

- Chuẩn hóa mã sản phẩm vé lượt, giữ ID sản phẩm và liên kết của đơn/vé cũ. Kích hoạt danh mục DAY/WEEK/MONTH với giá mô phỏng theo SRS; frontend lấy giá từ API.
- Backend trả `canCancel` theo chủ đơn, tài khoản, trạng thái đơn, thời hạn và kết quả thanh toán/đối soát. Endpoint hủy tiếp tục kiểm tra lại điều kiện và phiên bản, không chỉ dựa vào nút frontend.
- Sau đăng nhập, nhân viên vào `/staff`; tài khoản có thêm Passenger vẫn dùng chức năng cá nhân theo BR-012. Bổ sung phiên bản session để bỏ qua kết quả profile/refresh của phiên cũ.
- Tách nhóm cấu hình cổng, chuyến, đọc QR và xử lý ngoại lệ; bố cục thích ứng màn hình nhỏ. Nút lịch sử đơn dễ nhìn hơn.
- Chọn thiết bị từ danh mục theo nhà vận hành/ga/loại cổng. Backend kiểm tra lại thiết bị trong transaction; seed thiết bị được gắn mô phỏng rõ ràng.
- Chọn chuyến đang đón khách từ lịch công bố, dữ liệu vận hành và tải; không yêu cầu nhân viên nhập UUID chuyến tại cổng vào.
- Dùng chung camera và đọc ảnh QR với `jsqr`; giải mã ảnh tại trình duyệt, dừng camera khi đóng/đọc xong và không tự gửi xác thực khi vừa đọc QR.
- Tra cứu theo một trong `ticketCode`, `phone`, `qrToken`, bắt buộc lý do và ghi audit. QR phải thuộc đúng operator và credential hiện hành. Tra cứu không tạo lượt vào/ra hoặc cấp lại QR.
- Giữ bốn lựa chọn xử lý ngoại lệ. Điền sẵn ga/chuyến/chiều/thời điểm vào có trong dữ liệu vé/journey, cho phép sửa; không tự tạo bằng chứng hoặc xác nhận danh tính.
- Tích hợp thay đổi mới nhất của `dev`, bao gồm VNPay và dữ liệu tham khảo nhà ga; không hoàn tác các thay đổi đó.

### Triển khai dữ liệu

Migration `020_reference_content.sql` đã thuộc `dev`. Các migration mới của PR là `021_single_trip_product_code.sql`, `022_srs_periodic_passes.sql`, `023_gate_devices.sql`; `deploy.sql` được tạo lại từ nguồn migration. Chạy seed thiết bị riêng khi cần: `infra/database/seeds/gate_demo_devices.sql`.

DB local dùng thử trước đó có lịch sử migration khác repo, bao gồm version 019 và số 020/021/022 thử nghiệm. Không chạy gói deploy tổng lên DB đó khi chưa đối chiếu lịch sử; không chỉnh checksum để vượt kiểm tra. Bước chuẩn bị/push Git không thay đổi dữ liệu DB local. Xem [GATE-DEVICES.md](GATE-DEVICES.md).

Không đưa `.env.local`, khóa ký, token, tài khoản/vé test phát sinh trong DB hoặc ảnh QR cá nhân vào Git. Seed demo có sẵn được ghi rõ là dữ liệu mô phỏng. Thanh toán cần cấu hình VNPay theo nhánh `dev`; chưa nghiệm thu giao dịch sandbox thực tế trong bước chuẩn bị PR này.

## Testing

Kết quả sau khi đồng bộ `dev`:

| Kiểm tra | Kết quả |
| --- | --- |
| Frontend: toàn bộ test, `--maxWorkers=2` | 141 đạt, 0 lỗi, 0 bỏ qua |
| Frontend: build/typecheck và lint | Đạt |
| Backend: build Release với `--warnaserror` | 0 warning, 0 error |
| Backend: toàn bộ unit test | 244 đạt, 0 lỗi, 0 bỏ qua |
| SQL: `build_deploy.py --check` | Khớp toàn bộ nguồn migration |
| PostgreSQL 17 riêng: deploy 23 migration + `09_verify.sql` | Đạt |
| Backend: toàn bộ integration test trên DB riêng | 202 đạt, 0 lỗi, 0 bỏ qua |
| Kiểm tra cấu hình CI và JSON Postman | Đạt |

Lần chạy frontend với số worker mặc định có ba lỗi timeout trên máy đang chạy đồng thời build; chạy lại toàn bộ với hai worker đạt 141/141. Không thay đổi timeout để che lỗi. CI trên PR vẫn cần chạy và được kiểm tra riêng.

Trước khi đồng bộ đã kiểm tra trình duyệt với ảnh QR được phát hành qua API: tra cứu đúng vé, từ chối QR sai/thu hồi, camera mở/đóng và bố cục 1280/390 px. Video mô phỏng không thay thế nghiệm thu webcam/ánh sáng thực tế.

Giới hạn cần kiểm tra thêm: có phản ánh thủ công `400 INVALID_GATE_LOOKUP` ở màn hình tra cứu. Chưa thu được payload của chính lần lỗi đó để kết luận nguyên nhân; không đánh dấu phản ánh này đã giải quyết chỉ dựa vào kiểm thử tự động. API yêu cầu đúng một định danh và lý do hợp lệ.

## Screenshots

Ảnh UI và QR dùng trong phiên kiểm thử nằm ngoài repository. Người tạo PR có thể bổ sung ảnh UI phù hợp, che nội dung QR/định danh cá nhân.

## Checklist

- [x] Giữ quyền và điều kiện nghiệp vụ ở backend.
- [x] Không đưa cấu hình bí mật hoặc QR test vào Git.
- [x] Cập nhật hợp đồng API, Postman và tài liệu bàn giao.
- [x] Giữ lịch sử sự kiện và liên kết dữ liệu cũ.
- [ ] Kiểm tra CI bắt buộc trên PR và xử lý conversations trước khi merge.

Người dùng tự tạo PR. Huy (`@macdogiahuy`) là người duyệt theo `AGENTS.md`; chưa tạo PR, gửi approval hoặc merge trong tác vụ này.
