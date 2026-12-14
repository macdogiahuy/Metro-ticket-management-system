# QA-03 — E2E, UAT và bug bash local

**Đã thực hiện và lưu gói QA local; chưa đủ điều kiện đóng nghiệm thu QA-03.** Lượt chốt có **45 kịch bản trình duyệt: 42 Pass, 3 Fail**. Regression có **425/425 backend** và **97/97 frontend**, không fail/skip. Ba lỗi P1 còn mở; UAT của người dùng/nhóm chưa ký.

Không push, commit, tạo issue/PR, approve, merge hoặc đổi Board/Excel nguồn. Không chạy giao dịch hay thay đổi database cloud. Người thực thi: **Codex**, theo yêu cầu người dùng ngày **09/12/2026 (UTC+7)**.

## Build, môi trường và bằng chứng

| Thuộc tính | Giá trị |
| --- | --- |
| Baseline sản phẩm | `dev` tại `0428cf1` — Merge PR #135 |
| Thay đổi local | Harness QA-03, evidence/tài liệu; runner backend chống cộng TRX cũ và thêm chẩn đoán. Không sửa logic sản phẩm để làm xanh test |
| Trình duyệt/runtime | Chrome `158.0.8127.108` headless, Node `v26.13.1`, backend target `net9.0`, PostgreSQL `17.12`, Windows x64 |
| FE / API | `http://localhost:5174` / `http://localhost:5193` |
| DB | Hai database test riêng: một cho browser, một database mới cho regression; host loopback `127.0.0.1:55433`; đủ 18 migration |
| Fixture | Demo seed + `frontend/scripts/qa03-fixture.sql`; OD Cát Linh → La Thanh = 15.000 VND; chuyến đang đón khách trong ngày |
| Provider | Stub local, backend vẫn kiểm HMAC và thực hiện transaction tiền/vé thật trên DB test; **không phải tích hợp MoMo TEST** |
| Email / storage | Email worker tắt; storage chỉ stub health; không kiểm chứng gửi email hoặc upload S3 thật |
| Viewport / timezone | Public: 375/768/1440 × 1000; workspace: 375 × 1000 và desktop; `Asia/Bangkok`, cùng UTC+7 nghiệp vụ |

Mốc giờ ISO, SHA đầy đủ, DB name và kết quả từng bước ở [results.json](evidence/qa03-2026-12-09/final/results.json). Tệp này pin baseline và mô tả các thay đổi local; SHA đó không phải commit chứa harness mới chưa commit. Ảnh đã che password/QR; JSON không lưu access token, refresh token, OTP hay raw QR.

## Kết quả kiểm thử

| Lớp | Kết quả thực chạy | Bằng chứng |
| --- | --- | --- |
| SQL | Deploy 18 migration + `09_verify.sql` Pass trên DB test mới | [Schema verify](evidence/qa03-2026-12-09/schema-verify.txt) |
| Backend build | Release, `--warnaserror`: 0 warning/error | [Build log](evidence/qa03-2026-12-09/backend-build.txt) |
| Backend regression | 239 unit + 186 integration = **425 Pass**, 0 Fail, 0 Skip; runner nhận diện 121 PostgreSQL test theo danh sách class của runner | [Tên từng test, outcome, duration, SHA TRX](evidence/qa03-2026-12-09/regression.json) |
| Frontend | **97 Pass**, 0 Fail/Skip, production build Pass; lint không error, còn 7 warning có sẵn trong `antd-feedback.ts` | [Tests](evidence/qa03-2026-12-09/frontend-tests.json), [build](evidence/qa03-2026-12-09/frontend-build.txt), [lint](evidence/qa03-2026-12-09/frontend-lint.txt) |
| Browser | **45 scenario, 42 Pass, 3 Fail**; 0 JavaScript page error; exit 1 do các lỗi thật | [Results và ảnh theo ca](evidence/qa03-2026-12-09/final/results.json), [HTTP method/path/status](evidence/qa03-2026-12-09/final/http.json) |
| Phân quyền admin | **70 route-method × 3 actor = 210 assertion**: guest 401; passenger/staff 403 | [Authorization matrix](evidence/qa03-2026-12-09/final/authorization-matrix.json) |
| Gate performance smoke | 100 request, 20 client đồng thời; **P95 163,82 ms**, max 195,16 ms, DB loopback | StdOut được trích trong [regression.json](evidence/qa03-2026-12-09/regression.json) |

Performance smoke gồm TestServer HTTP/auth, DB, pool wait và app–DB latency; không gồm camera/browser–API. Chưa có môi trường/dataset tham chiếu, warm-up/đo tải 10 phút, soak 2 giờ hoặc backup/restore để tuyên bố đạt NFR đầy đủ.

## Luồng đã có evidence trực tiếp

- **Tài khoản:** đăng ký → OTP dev → login qua form → sửa hồ sơ → API xác nhận dữ liệu đã lưu → logout → access token cũ trả 401.
- **Tra cứu:** tìm OD DEMO và báo giá 15.000 qua UI, đối chiếu số order trước/sau không tăng. Đây là fixture riêng, không thay expected NET/F1 của QA-01.
- **Mua vé:** UI tạo draft → confirm → payment local; chữ ký sai trả 401, số tiền sai trả 409. Hai callback cùng event gửi đồng thời trả 200; DB chỉ có một vé/một payment và PaidAt; chờ worker phát hành rồi tải PNG QR 200. Hai HTTP request được phát đồng thời trong một process; không thay kiểm tra multi-instance hoặc toàn bộ ma trận race.
- **Sở hữu:** passenger khác nhận 403/404 khi đọc order/payment/ticket/QR của người mua; không xuất ảnh QR sang evidence.
- **Gate:** giải mã PNG trong bộ nhớ, nhập token vào UI staff; entry Allow, vé `IN_USE`; entry mới Deny; exit Allow, vé `USED`; DB đúng một Journey. Có ảnh sau entry và kết quả cuối. Camera thật không được dùng; đã kiểm riêng thông báo từ chối camera và fallback nhập mã.
- **Hỗ trợ:** staff tra vé qua UI, có lý do kiểm toán và `GATE_LOOKUP`; response không chứa raw QR.
- **Admin:** mở 12 workspace bằng login thật; tạo notice khẩn → công bố → public thấy → hủy → public không còn thấy; DB `CANCELLED`, đúng 3 audit CREATE/PUBLISH/CANCEL.
- **UI:** 11 trang công khai và 21 workspace; không overflow tại các kích thước đã ghi. Axe trên public có lỗi ở booking; không suy kết quả axe public thành toàn bộ UI đã đạt accessibility.

## Bug bash và giới hạn nghiệm thu

Ba lỗi còn mở được mô tả với expected/actual, bước tái hiện, source, owner đề xuất và evidence ở [QA-03-BUG-BASH.md](QA-03-BUG-BASH.md):

1. **B01 — S2/P1:** password policy khác SRS. Password một nhóm ký tự dài 15/64 bị 400; password pha nhóm dài 14/65 được 201.
2. **B02 — S2/P1:** booking thiếu accessible label, lồng control tương tác và có 2 node tương phản khoảng 3,95:1.
3. **B03 — S2/P1:** “Quên mật khẩu?” chưa mở luồng UC04/OTP reset.

Lỗi runner cộng TRX cũ đã sửa và kiểm tra local; lượt chốt dùng thư mục mới đúng 425 test. Log/ảnh của các lượt chẩn đoán và lỗi setup vẫn giữ trong `output/qa03/browser-attempts/`, không đưa vào gói evidence chốt. Những timeout selector, fixture DRAFT và thời gian chờ worker đã được xử lý trong harness; không ghi chúng thành bug sản phẩm.

**138 case cha QA-01 chưa được thực thi đầy đủ.** [Case ledger](evidence/qa03-2026-12-09/case-ledger.json) giữ đủ ID/definition và tách variant hẹp của lượt này: 126 Not Run, 8 Blocked, 4 Fail; không có parent case được tự nâng lên Pass từ số test unit/component. Bốn parent Fail là TC-UC01-02, TC-UC04-01, TC-NFR-05 và S01. Số 42 Pass là scenario tự động trong run này, không phải 42/138 case cha hoặc 27/27 UC.

[Biên bản UAT](QA-03-UAT.md) ghi phần đã chạy, phụ thuộc còn thiếu của S01–S06 và ô nghiệm thu **Pending**. MoMo TEST, SMTP, camera vật lý, scope toàn bộ các UC/biến thể và NFR đầy đủ chưa được nghiệm thu trong phạm vi local. Không có quyết định giảm scope hoặc ký thay người dùng.

## Chạy lại và vị trí artifact

Theo [runbook](QA-03-RUNBOOK.md). Harness nằm trong `frontend/scripts/qa03-*.mjs`, fixture SQL, regression PowerShell và script export evidence Python. Test đỏ khi lỗi còn mở; không tự đổi expected.

Artifact chia sẻ nằm trong [evidence/qa03-2026-12-09](evidence/qa03-2026-12-09/). TRX/log thô, PGDATA và keyring nằm ở `output/qa03/` được gitignore. [Manifest](evidence/qa03-2026-12-09/manifest.json) ghi SHA-256 của tài liệu, harness và evidence để kiểm tra tính toàn vẹn. API/FE/provider/PostgreSQL do lượt QA này khởi chạy được dừng sau khi thu bằng chứng; database local được giữ để truy vết.
