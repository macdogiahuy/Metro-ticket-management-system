## Summary

Sửa các lỗi review của commit `ca1bdfa`: CCCD khớp chỉ xác minh danh tính;
sinh viên và trẻ em vẫn cần admin duyệt minh chứng. Làm rõ khóa danh tính sau
thu hồi/xóa, khôi phục giới hạn hiệu lực và tránh chặn nhầm vé trẻ em vì hồ sơ
khác category.

## Related Issue

BE-04 / UC05–UC06; nhận xét review commit `ca1bdfa`.
Dependency migration: PR #139 (`019_reference_content.sql`).

## Changes

- Bug fix, regression tests và documentation.
- Chuyển migration hồ sơ sang `020_profile_citizen_verification.sql`; giữ nguyên
  nội dung migration 019 từ PR #139 tại commit
  `f5b2d82cbaea15fbe7920f83f2fc5ccda3f8d916`. Sinh lại deploy và sửa verify.
- `STUDENT`/`CHILD_UNDER_6` có CCCD khớp vẫn `PENDING`/`MANUAL`, chưa tạo
  quyết định hoặc thông báo duyệt. `ELDERLY` đủ tuổi tiếp tục dùng registry.
- Lịch sử `VERIFIED` hoặc CCCD đã xác minh luôn giữ khóa danh tính; hồ sơ
  chưa từng được duyệt có thể bỏ khóa sau xóa mềm. Thêm ngoặc rõ ràng cho
  điều kiện thu hồi và xóa.
- Chặn ngày bắt đầu duyệt trước hôm nay; giới hạn sinh viên/trẻ tối đa hôm nay
  + 12 tháng và hạn giấy tờ. Người cao tuổi không có ngày kết thúc.
- Dữ liệu registry null hoặc sai kiểu trả `CitizenMatch.Unavailable`, không
  phát sinh HTTP 500; giữ nguyên cancellation của caller.
- Chỉ hồ sơ cùng category ngăn fallback. Hồ sơ trẻ chờ/từ chối/hết hạn/xóa vẫn
  ngăn khôi phục ưu đãi trẻ cũ ở fare quote, checkout và trigger DB.
- Bỏ thay đổi demo seed Hà Nội và bundle evidence khỏi diff của luồng ưu đãi.
  Không dùng lại evidence Neon của luồng demo làm bằng chứng cho bản sửa này.

## Implementation Details

Thứ tự tích hợp migration: PR #139 trước, PR hồ sơ sau. DB test từng áp dụng
bản nháp `019_profile_citizen_verification.sql` cần tạo lại; không sửa checksum
hoặc ledger. Các migration 001–018 không thay đổi.

Workflow `.github/workflows/backend-ci.yml` hiện có PostgreSQL 17, deploy/verify,
build với `--warnaserror` và chạy `Run-PostgresTests.ps1` yêu cầu không skip.
Kết quả local không thay thế CI của commit được push sau này.

## Testing

- Build Release `--no-restore --warnaserror`: 0 warning, 0 error.
- Nhóm `ProfileEndpointsTests`, `CitizenRegistryTests`, `FareQuoteEndpointsTests`,
  `BookingEndpointsTests`: **43 passed, 0 failed, 0 skipped** trên DB PostgreSQL 17
  sạch, `METRO_TEST_POSTGRES_REQUIRED=1`; `CitizenIdentityTests`: **3 passed**.
- Chạy lại 2 test hiệu lực sau khi bổ sung ca người cao tuổi nhập ngày bắt đầu
  trong quá khứ: **2 passed, 0 failed, 0 skipped** (thuộc nhóm 43 test trên).
- `build_deploy.py --check`; deploy/verify DB sạch; nâng cấp từ deploy của PR #139
  rồi deploy lại: đều thành công. Migration 019 khớp byte-for-byte với dependency.
- Frontend `npm test -- tests/fe02-auth-profile-eligibility.test.tsx`: **14 passed**.
  Lần chạy trong sandbox kẹt khởi tạo; lần chạy lại ngoài sandbox hoàn tất.
- Test cap 12 tháng dùng giấy tờ còn hạn 18 tháng để tránh bị che bởi hạn giấy tờ.
  Các ca khác gồm khóa danh tính, registry null/sai kiểu, CCCD khớp nhưng chưa
  duyệt minh chứng, và fallback trẻ em qua API/SQL.

Giới hạn: chưa chạy toàn bộ solution, E2E trình duyệt, SMTP hoặc registry chính thức.
Khi test trên Windows sandbox, tắt riêng EventLog provider qua biến môi trường và
đặt key ring trong thư mục output của test; không đổi cấu hình production.

## Screenshots

Các bản sửa review không thay đổi giao diện.

## Checklist

- Tài liệu cấu hình và chính sách đã cập nhật.
- Không thêm credential, hostname Neon hoặc evidence demo vào bản sửa.
- Chưa approve, merge hoặc cập nhật PR trên GitHub; đây là mô tả chuẩn bị ở local.
