# Chọn chuyến và đọc QR tại cổng

Nhân viên không nhập UUID chuyến. Màn hình `/staff/gate` gọi `GET /api/v1/gate/trips?stationId=...&operatorCode=...`, hiển thị mã chuyến, tuyến, giờ dự kiến theo UTC+7 và ga cuối. UUID và chiều được lấy từ lựa chọn. Đổi ga/loại cổng xóa lựa chọn cũ; danh sách tự cập nhật mỗi 15 giây. Chuyến đầy tải hoặc thiếu dữ liệu tải không cho chọn. Danh sách rỗng/lỗi có thông báo và nút tải lại.

API chỉ dành cho StationStaff/Admin có membership nhà vận hành ACTIVE, không cache. Nguồn dữ liệu là `planned_trips`, lịch và calendar PUBLISHED còn hiệu lực, chuyến thực tế, thời điểm tàu tới/rời ga, ga đang mở lên tàu và `v_trip_load_status`. Chỉ trả chuyến của ngày Việt Nam hiện tại, đúng ga đang đón khách, ga/tuyến đang hoạt động, tàu đã tới và chưa rời. Backend quét vẫn kiểm tra lại trạng thái và tải trong transaction; danh sách không giữ chỗ. Khi bộ phận vận hành chưa cập nhật đủ bối cảnh này, nhân viên không có chuyến để chọn. Chuyến SIMULATION được ghi rõ trên UI.

Camera dùng `getUserMedia` với độ phân giải ưu tiên 1280×720, có danh sách đổi camera. `jsqr` đọc toàn bộ khung hình thay cho bộ đọc cũ; vẫn chờ nhân viên bấm xác thực sau khi có nội dung QR. Đóng, đổi camera, đọc thành công hoặc lỗi đều dừng stream; yêu cầu mở camera hoàn tất sau khi đóng cũng được dừng.

Nút chọn ảnh hỗ trợ PNG/JPG/WebP tối đa 10 MB, giới hạn số pixel và kích thước canvas. Ảnh được giải mã trong trình duyệt, không tải lên server. Mỗi lần đọc ảnh mới xóa QR cũ và khóa thao tác cho tới khi xử lý xong. Ảnh hỏng, ảnh không có QR và lỗi quyền camera có thông báo riêng. Nội dung QR chỉ là đầu vào; backend vẫn xác thực credential, ga, chuyến và hiệu lực vé.

Khi phản hồi lượt quét chưa xác định, thao tác gửi lại dùng nguyên UUID yêu cầu, operator và payload ban đầu. Việc danh sách chuyến tự cập nhật không được thay đổi payload đang chờ.

Các lựa chọn xử lý ngoại lệ được giữ nguyên. `passages[].entryContext` bổ sung thông tin để điền sẵn các ô thời điểm, ga, chuyến và chiều trong **Bổ sung lượt vào và ra**. Dữ liệu `RECORDED_ENTRY` lấy từ journey thực tế; nếu chưa có journey, `TICKET_ORIGIN` chỉ gợi ý ga đi đã mua và không suy diễn chuyến/thời điểm/chiều thực tế. Nhân viên vẫn có thể sửa dữ liệu, phải cung cấp bằng chứng và xác minh danh tính trước khi gửi. Không tự chọn cách xử lý hoặc thay đổi guard nghiệp vụ backend. Khi quét vé mới, dữ liệu cũ được xóa; cặp vé có dữ liệu mâu thuẫn không được ghép thành một bộ bằng chứng tự động.

Kiểm tra: test FE-06, bộ integration Gate trên PostgreSQL riêng; trình duyệt giải mã đúng ảnh QR test đã phát hành và video mô phỏng chứa ảnh đó, đổi camera giải phóng stream, ảnh hỏng/không QR, chọn chuyến đúng chiều và bố cục điện thoại. Kiểm thử video mô phỏng không thay cho nghiệm thu webcam/ánh sáng thực tế trên máy người dùng. Các kiểm tra trình duyệt này không tự gửi lượt quét, không sử dụng mất vé test.
