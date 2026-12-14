# CCCD và hồ sơ ưu tiên

Luồng này mở rộng `ProfileEndpoints` (BE-04), dùng lại Identity/JWT, khóa theo
hành khách, lưu minh chứng riêng tư, lịch sử quyết định, thông báo và bộ tính giá
hiện có. Không có cơ chế đăng nhập hoặc hệ thống duyệt thứ hai.

## Triển khai

1. Áp dụng `infra/database/deploy.sql` để chạy migration **020**. Bộ triển khai có
   kiểm tra checksum và bỏ qua các migration đã áp dụng. Không chỉnh migration cũ.
   Slot **019** dành cho `019_reference_content.sql` của PR #139; file dependency
   được giữ nguyên nội dung/checksum. Thứ tự tích hợp: PR #139 trước, thay đổi hồ sơ
   này sau. DB test từng chạy bản nháp `019_profile_citizen_verification.sql` cần
   tạo lại từ DB sạch; không sửa ledger/checksum để ép deploy qua.
2. Cấu hình `CitizenIdentity__LookupKey` bằng bí mật ngẫu nhiên tối thiểu 32 byte
   (ví dụ chuỗi base64 của 32 byte ngẫu nhiên). Giữ nguyên khóa này qua các lần
   triển khai; không commit vào Git. Thiếu khóa: nhập CCCD trả 503
   `CITIZEN_ID_NOT_CONFIGURED`, không lưu dữ liệu thiếu bảo vệ.
3. Dùng key ring Data Protection hiện có. Cấu hình `GateEmail__KeyRingPath` tới
   thư mục lưu bền vững, được bảo vệ và chia sẻ giữa các instance của API. Giữ
   application name hiện có để không làm hỏng dữ liệu đã mã hóa.

CCCD nhận đúng 12 chữ số, mã hóa bằng Data Protection trước khi lưu vào trường
`citizen_id_ciphertext` hiện có; tra cứu chống trùng bằng HMAC-SHA256 và chỉ trả
4 số cuối. Không ghi CCCD vào URL, log, audit, lịch sử hay response API.

## DB đối chiếu riêng: đã chuẩn bị, mặc định chưa kết nối

`CitizenRegistry:Enabled` mặc định `false`; `ConnectionString` mặc định rỗng.
Không dùng bảng hồ sơ do hành khách nhập làm nguồn xác thực và không tạo dữ
liệu danh tính giả để tự duyệt.

Khi có DB chính thức:

1. Khởi tạo một **DB riêng** theo hợp đồng trong
   `infra/database/external/citizen_registry.sql`: bảng
   `identity_registry.citizens(citizen_id, full_name, birth_date)`.
   Script này không được chạy bởi deploy của DB ứng dụng.
2. Cấp tài khoản chỉ có quyền `USAGE` schema và `SELECT` bảng, cấu hình kết nối
   Npgsql qua `CitizenRegistry__ConnectionString`, yêu cầu TLS theo môi trường.
3. Đặt `CitizenRegistry__Enabled=true`. Không dùng thông tin kết nối DB ứng dụng.

Đối chiếu CCCD chính xác, ngày sinh chính xác và họ tên chuẩn hóa Unicode,
khoảng trắng, chữ hoa/thường. Không bỏ dấu tiếng Việt. Nếu nguồn chính thức có
hợp đồng khác, thay adapter `ICitizenRegistry`, giữ nguyên workflow.

- Khớp: xác minh danh tính CCCD. Chỉ nhóm `ELDERLY` đủ tuổi được tự duyệt,
  nguồn `REGISTRY`, lưu lịch sử và thông báo. Ngày bắt đầu không trước hôm nay.
  Nhóm `STUDENT` và `CHILD_UNDER_6` vẫn `PENDING`, nguồn `MANUAL`, không tạo
  quyết định duyệt cho tới khi admin kiểm tra ảnh thẻ/giấy khai sinh.
- Không có bản ghi hoặc không khớp: 422 `CITIZEN_ID_NOT_FOUND`, thông báo
  **“không tìm thấy thông tin hành khách”**, không tạo hồ sơ hoặc lưu CCCD mới.
- Chưa bật/chưa kết nối/lỗi DB hoặc cột tên/ngày sinh null, sai kiểu: không tự duyệt; tạo hồ sơ `PENDING`, ghi rõ cần
  quản trị viên kiểm tra. Không coi mất kết nối là “không tìm thấy”.
- Trẻ có hoặc không có CCCD: luôn chờ quản trị viên kiểm tra giấy khai sinh.

## API và quy tắc

- `PUT /api/v1/me`: thêm trường JSON tùy chọn `citizenId`; bỏ qua trường này khi
  không muốn đổi CCCD. CCCD không đổi khi có hồ sơ hoạt động hoặc danh tính đã
  được xác minh. Sau xóa một hồ sơ chưa từng được duyệt, có thể sửa CCCD rồi gửi lại.
  Lịch sử `VERIFIED` luôn khóa tên/ngày sinh dù hồ sơ đã xóa hoặc thu hồi;
  `CitizenIdVerifiedAt` cũng luôn khóa danh tính. Hồ sơ `REVOKED` chưa từng được
  duyệt chỉ giữ khóa khi chưa xóa mềm.
- `POST /api/v1/me/eligibility`: chuyển sang `multipart/form-data`, gồm
  `category`, `validFrom` (`yyyy-MM-dd`), `validTo`, `citizenId`, `files`.
  HSSV bắt buộc CCCD và ảnh thẻ; trẻ tùy chọn CCCD, bắt buộc ảnh khai sinh;
  người cao tuổi bắt buộc CCCD, không nhận ảnh và bỏ qua ngày hết hạn.
  Chỉ nhận 1–3 ảnh JPG/PNG, tối đa 5 MiB/ảnh. Backend kiểm tra nội dung, loại
  và đuôi tệp bằng bộ kiểm tra upload hiện có. Đối với hồ sơ cũ, PDF đã lưu vẫn
  tải được nhưng upload mới không nhận PDF.
- Thiếu trường bắt buộc: 400 với `errors` theo từng trường, không tạo yêu cầu.
  Ảnh, CCCD và yêu cầu được lưu trong cùng giao dịch; lỗi upload rollback dữ liệu
  và dọn các object chưa được tham chiếu.
- Một hồ sơ hoạt động trên tất cả nhóm: `PENDING`, `NEEDS_INFO`, hoặc `VERIFIED`
  chưa hết hạn (bao gồm hồ sơ đã duyệt có ngày bắt đầu trong tương lai). Khóa
  hành khách hiện có bảo vệ cả tạo/duyệt/xóa đồng thời. Hồ sơ cũ trùng nhau không
  bị tự động xóa khi nâng cấp; người dùng cần xóa bớt trước khi tạo/duyệt hồ sơ mới.
- `DELETE /api/v1/me/eligibility/{id}`: chỉ chủ sở hữu, xóa mềm và chuyển
  `REVOKED`, lưu lịch sử. Xóa lại trả 204; người khác trả 404. Không đổi vé đã
  mua. Bộ tính giá không dùng lại hồ sơ đã xóa hay fallback sang phê duyệt cũ.
  Việc chặn fallback chỉ áp dụng cùng category: hồ sơ `STUDENT` không vô hiệu
  luồng vé trẻ em qua liên kết giám hộ/phê duyệt trẻ em cũ. Khi đã có hồ sơ
  `CHILD_UNDER_6`, trạng thái chờ/từ chối/hết hạn/xóa vẫn chặn fallback của trẻ,
  cả ở báo giá, checkout và trigger xác nhận miễn phí trong DB.
- Duyệt thủ công nhóm người cao tuổi/trẻ cần `documentBirthDate` khớp hồ sơ,
  đồng thời kiểm tra tuổi (≥60 hoặc <6) tại ngày bắt đầu hiệu lực. Nhóm trẻ vẫn
  phải có liên kết giám hộ và vé người giám hộ theo quy tắc phát hành hiện có;
  duyệt giấy khai sinh không tự tạo liên kết giám hộ.
- Duyệt thủ công không được có `validFrom` trước hôm nay. Nhóm sinh viên/trẻ
  phải có ngày kết thúc không quá hôm nay + 12 tháng và không vượt hạn giấy tờ;
  nhóm người cao tuổi vẫn không có ngày kết thúc.

Frontend chọn sẵn ảnh nhưng chỉ upload sau khi bấm **Tạo yêu cầu**; việc gửi ảnh
và thông tin là một request. Màn hình quản trị dùng endpoint tải minh chứng được
phân quyền hiện có, xác nhận ngày sinh, duyệt/yêu cầu bổ sung/từ chối.
