# QA-03 — biên bản UAT local

Ngày chạy: **09/12/2026, Asia/Bangkok (UTC+7)**. Baseline `dev` tại `0428cf1`. Người thực thi tự động: **Codex**. Người nghiệm thu nghiệp vụ: **chưa xác nhận**; không ký thay My, Hoàng hoặc Huy.

Kết luận hiện tại: **chưa đạt điều kiện nghiệm thu demo**. Các phần đã chạy có kết quả và evidence trong [báo cáo](QA-03-REPORT.md); ba lỗi P1 trong [bug bash](QA-03-BUG-BASH.md) còn mở. Các biến thể dưới đây không thay toàn bộ S01–S06 hoặc 138 case cha của QA-01.

| Luồng | Phần thực chạy local | Phần còn thiếu để nghiệm thu | Trạng thái toàn luồng |
| --- | --- | --- | --- |
| S01 — tài khoản/hồ sơ | UI register → dev OTP verify → login → sửa hồ sơ → GET persisted → logout → token cũ 401 | Duyệt ưu đãi qua UI và các biên; UC04 đang lỗi B03; password policy B01 | **Fail** |
| S02 — tra cứu/giá/gợi ý | Trang danh mục; UI tìm OD DEMO và quote 15.000; xác nhận tra cứu không thêm order | Dataset NET/F1 (4 đoạn/17 phút/8.000), ETA thay đổi/không có, gợi ý và các biên SRS | **Not Run** cho toàn bộ case; biến thể DEMO Pass |
| S03 — checkout/thanh toán/ví | UI tạo/xác nhận order; provider local; chữ ký sai 401, sai số tiền 409, callback đồng thời; một vé, PaidAt; PNG QR 200; kiểm sở hữu | MoMo TEST thực, luồng fail/retry/Unknown/thu muộn theo UI và đối soát đầy đủ | **Blocked** ở tích hợp provider thực |
| S04 — vào/ra cổng | PNG QR thật giải mã trong bộ nhớ → nhập UI gate; entry Allow/IN_USE, entry mới Deny, exit Allow/USED; một Journey; xử lý camera bị từ chối | Camera vật lý và ảnh/upload theo scope, cặp guardian/child qua UI, biên tải/ga/chuyến | **Blocked** ở kiểm thử thiết bị; biến thể nhập mã có evidence riêng |
| S05 — hỗ trợ/quầy | Login staff; tra cứu vé qua UI, lý do/audit, không trả raw QR | Thay QR với OTP/email, ngoại lệ gate đầy đủ, quầy có xác nhận khách và thu tiền; SMTP thật không được bật trong run | **Blocked** |
| S06 — quản trị/báo cáo | 12 workspace admin; 70 route admin × guest/passenger/staff; notice khẩn tạo/công bố/public/hủy + 3 audit | Role/revoke/admin cuối, maker/checker giá/lịch/mạng qua UI; đối chiếu báo cáo thu/vé/lượt theo fixture đầy đủ | **Not Run** cho toàn bộ case; phần API được hỗ trợ bởi regression riêng |

## Checklist người nghiệm thu

- [ ] Xác nhận build, fixture, môi trường và nội dung báo cáo.
- [ ] Sửa/retest B01–B03, không còn P0/P1 mở.
- [ ] Chạy các ca Must/biến thể chưa chạy trong [ledger](evidence/qa03-2026-12-09/case-ledger.json), giữ riêng actual và evidence.
- [ ] Chạy MoMo TEST, email, camera/thiết bị; không dùng kết quả stub để ký thay.
- [ ] Bổ sung tải chuẩn/soak/backup–restore/retention theo TEST-PLAN.
- [ ] Ghi quyết định nghiệm thu hoặc ngoại lệ bởi người có thẩm quyền; không tự đổi Board/Excel nguồn.

| Người nghiệm thu | Vai trò | Ngày/build | Quyết định | Ghi chú/chữ ký |
| --- | --- | --- | --- | --- |
| Chưa xác nhận | Đại diện nghiệp vụ/nhóm | — | **Pending** | — |

Chính sách duyệt PR vẫn theo AGENTS.md: Huy `@macdogiahuy` duyệt; các hỗ trợ review khác là tùy chọn. Không có approval, merge, push hay cập nhật task từ biên bản local này.
