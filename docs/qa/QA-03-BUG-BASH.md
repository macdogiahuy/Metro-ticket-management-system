# QA-03 — bug bash local, 09/12/2026

Baseline sản phẩm: `0428cf1`, nhánh `dev`. Người chạy: Codex theo yêu cầu người dùng; chưa có xác nhận nghiệm thu của thành viên nhóm. Các mức severity/priority dưới đây là đề xuất local, chưa tạo GitHub issue.

## QA03-B01 — Chính sách mật khẩu không theo SRS

- **S2 / P1**, owner đề xuất BE-03 + FE-02; UC01, TC-UC01-02, SRS v1.2 phần quy tắc xác thực.
- SRS yêu cầu 15–64 ký tự, cho phép dấu cách, không bắt buộc phối hợp nhóm ký tự. Đối chiếu trực tiếp nội dung `docs/requirements/Metro_SRS_v1.2.docx`; không dựa vào hướng dẫn trên form đang lỗi.
- Tái hiện: trên API local, đăng ký từng email tổng hợp mới bằng password một nhóm ký tự dài 15 hoặc 64; thêm hai biến thể password đủ chữ hoa/số/ký tự đặc biệt dài 14 và 65. Không ghi giá trị password vào evidence.
- Expected: 15/64 hợp lệ được nhận; 14/65 bị từ chối. Actual và status từng biến thể ở [password-boundaries.json](evidence/qa03-2026-12-09/final/password-boundaries.json).
- Code liên quan: `backend/src/Metro.Application/Validation/AuthValidators.cs` đặt 8–128; cấu hình `AddIdentityCore` hiện giữ yêu cầu nhóm ký tự mặc định; form đăng ký tại `frontend/src/features/metro/FigmaPublicPages.tsx` cũng mô tả 8–128 và pha nhóm ký tự.
- Ảnh hưởng: người dùng có password đáp ứng SRS vẫn không đăng ký được; giới hạn độ dài cũng khác hợp đồng. Workaround nhập password pha nhóm theo UI không đáp ứng yêu cầu nghiệm thu.
- **Open**. Retest cần kiểm đủ 14/15/64/65, dấu cách, không bắt buộc pha nhóm; sau sửa chạy auth/register/login và regression liên quan. Chưa sửa chính sách sản phẩm trong task QA.

## QA03-B02 — Booking có lỗi nhãn, tương phản và tương tác lồng nhau

- **S2 / P1**, owner đề xuất FE-04 + FE-09; TC-NFR-05, NFR-006.
- Tái hiện: mở `/booking` với cấu hình DEMO có sản phẩm vé lượt; chạy axe WCAG A/AA như harness.
- Expected: control chọn tuyến có tên truy cập, không lồng control tương tác, tương phản chữ ít nhất 4,5:1.
- Actual: 1 vi phạm **critical `label`**, 1 **serious `nested-interactive`**, 2 node **serious `color-contrast`**; màu chữ `#706a5e` trên nền thẻ `#e6dbd8` đạt khoảng 3,95:1. Chi tiết selector và failureSummary trong [axe audit](evidence/qa03-2026-12-09/final/PUBLIC-booking-audit.json), [ảnh trang](evidence/qa03-2026-12-09/final/screenshots/PUBLIC-booking.png).
- Code liên quan: `frontend/src/features/booking/BookingSelectionStep.tsx`: Form.Item “Tuyến Metro” chưa gắn tên với Select; thẻ `role="button"` chứa Button; chữ phụ trên thẻ đang chọn chưa đủ tương phản.
- Ảnh hưởng: người dùng screen reader/bàn phím khó hiểu và thao tác vùng chọn vé. Các viewport đã kiểm không overflow; điều đó không loại bỏ lỗi accessibility này.
- **Open**, tái hiện ở lượt đầu và lượt chốt. Retest axe cùng fixture và thao tác bàn phím thực; kiểm lại trạng thái chọn/chưa chọn, mobile và desktop.

## QA03-B03 — UC04 chưa cho người dùng khôi phục mật khẩu

- **S2 / P1**, owner đề xuất BE-03 + FE-02; UC04, TC-UC04-01; các biên OTP và thu hồi phiên chưa chạy được.
- Tái hiện: mở `/login`, bấm **Quên mật khẩu?**.
- Expected: bắt đầu luồng yêu cầu OTP reset; sau xác minh và đổi password, thu hồi phiên cũ theo SRS.
- Actual: chỉ hiện thông báo chức năng chưa mở API, hướng người dùng liên hệ quầy/hotline. Không có bước yêu cầu OTP/reset trong UI. [Kết quả](evidence/qa03-2026-12-09/final/recovery.json), [ảnh](evidence/qa03-2026-12-09/final/screenshots/AUTH-recovery.png).
- `AuthEndpoints.cs` và Swagger build này cũng không có route reset/recovery. Không kết luận các quy tắc reset đã Pass từ test đăng nhập/OTP đăng ký.
- Ảnh hưởng: người quên password không tự lấy lại tài khoản; luồng Must UC04 chưa nghiệm thu được. Liên hệ hỗ trợ là hướng dẫn hiện có, không thay luồng reset.
- **Open**. Retest cần OTP đúng/sai/hết hạn/sai mục đích, các giới hạn resend, password boundary, tài khoản khóa admin và thu hồi toàn bộ phiên.

## QA03-T01 — Runner có thể cộng TRX của lượt trước (đã sửa local)

- Lỗi công cụ QA, không phải lỗi nghiệp vụ. Owner đề xuất QA/CI.
- Khi dùng lại một ResultsDirectory, runner đọc mọi `*.trx` và từng in **664 passed** vì cộng thêm 239 unit test từ lượt trước. Hai assembly của lượt thực tế chỉ có **239 + 186 = 425** test.
- Sửa local: `Run-PostgresTests.ps1` từ chối thư mục có TRX cũ; script QA-03 sinh thư mục mới và database mới cho mỗi lượt. Thêm tùy chọn log chi tiết và giới hạn chờ để chẩn đoán.
- Lượt chốt dùng thư mục mới xác nhận **425 passed, 0 failed, 0 skipped**. Bằng chứng ở [regression.json](evidence/qa03-2026-12-09/regression.json); kiểm tra từ chối thư mục cũ ở `runner-guard.json` cùng thư mục.
- **Verified local**. Chưa commit/push; không có tuyên bố CI GitHub đã chạy trên thay đổi này.
