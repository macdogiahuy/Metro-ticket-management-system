# Dữ liệu ga mẫu Hà Nội Metro

Đối chiếu ngày **09/12/2026 (UTC+7)**. Seed dùng tên, thứ tự và loại ga của **hai đoạn đang khai thác**, gồm **20 ga trên cao**. Đây là dữ liệu mẫu của hệ thống, không phải một bản tích hợp vận hành hoặc biểu giá chính thức.

## Nguồn và phạm vi

- [Hanoi Metro — sơ đồ nhà ga](https://metrohanoi.vn/?noredirect=vi_VN): tên/thứ tự tuyến 2A và tuyến 3. Trang hiển thị cả đoạn ngầm tương lai; seed bán vé chỉ lấy 8 ga trên cao của tuyến 3.
- [Hanoi Metro — tuyến 2A](https://metrohanoi.vn/tuyen-duong-sat-2a/?noredirect=vi_VN): danh sách đủ 12 ga từ Cát Linh đến Yên Nghĩa.
- [Cổng thông tin Hà Nội, 27/02/2026](https://hanoi.gov.vn/tin-tuc-su-kien-noi-bat/day-nhanh-tien-do-thi-cong-thu-hep-rao-chan-hoan-tra-mat-bang-giam-un-tac-giao-thong-4260227124927368.htm): đoạn Nhổn–Cầu Giấy đã khai thác, 4 ga ngầm đang thi công.
- [MRB, 19/10/2026](https://mrb.hanoi.vn/le-gan-bien-ky-niem-tuyen-duong-sat-do-thi-so-3-doan-nhon-ga-ha-noi-73.html): thông tin khai thác đoạn trên cao, sự kiện tại ga S8 Cầu Giấy.

Không tạo kết nối chuyển tuyến đang hoạt động tại Cát Linh, không đưa Kim Mã, Cát Linh tuyến 3, Văn Miếu hoặc Ga Hà Nội vào danh sách mua vé của đoạn đang mở. Toạ độ chưa được xác minh nên không tự điền; khoảng cách/thời gian/giá trong fixture vẫn là tham số mô phỏng, không khẳng định đúng số đo/biểu giá thực tế.

## Danh sách theo thứ tự chiều đi

`HN-*` là **mã nội bộ của ứng dụng mẫu**, không phải khẳng định mã AFC chính thức của nhà vận hành. Chiều ngược được seed bằng thứ tự đảo lại.

| STT | Tuyến 2A — Cát Linh–Hà Đông (`HN-2A`) | Tuyến 3 — Nhổn–Cầu Giấy (`HN-3`) |
| --- | --- | --- |
| 1 | Cát Linh | Nhổn |
| 2 | La Thành | Minh Khai |
| 3 | Thái Hà | Phú Diễn |
| 4 | Láng | Cầu Diễn |
| 5 | Thượng Đình | Lê Đức Thọ |
| 6 | Vành Đai 3 | ĐH Quốc gia Hà Nội |
| 7 | Phùng Khoang | Chùa Hà |
| 8 | Văn Quán | Cầu Giấy |
| 9 | Hà Đông | — |
| 10 | La Khê | — |
| 11 | Văn Khê | — |
| 12 | Yên Nghĩa | — |

Ví dụ mã: `HN-2A-S01`, `HN-2A-S12`, `HN-3-S01`, `HN-3-S08`. Operator là `DEMO-METRO`, mã sản phẩm vé lượt là `SINGLE_TRIP`. Migration `021_single_trip_product_code.sql` đổi mã sản phẩm cũ sang `SINGLE_TRIP` và giữ ID sản phẩm để bảo toàn liên kết giá, đơn hàng và vé.

## Seed mới và cập nhật dữ liệu mẫu cũ

- `infra/database/seeds/hanoi_demo_network.sql` là phần dùng chung cho dữ liệu tuyến/ga/liên kết.
- `infra/database/demo_seed.sql` tạo đầy đủ demo, gồm 20 ga, 40 liên kết có chiều, lịch mô phỏng và giá mẫu theo hai chiều. Script này vẫn có logic reset password demo; không dùng nó để chỉ cập nhật tên ga trên database đang dùng.
- `infra/database/refresh_demo_hanoi_network.sql` chỉ cập nhật mạng tuyến/ga của đúng operator/ID demo; không seed tài khoản, không reset password, không ghi giao dịch hoặc biểu giá và không sửa stop-time lịch sử. Phải có demo operator/admin trước. Không tự load vào database production.

Các ga thực cũ giữ nguyên UUID: Cát Linh `…0018`, La Thành `…0019`, Thái Hà `…0020`, Láng `…0021`, Vành Đai 3 `…0022`, Yên Nghĩa `…0023`. Vành Đai 3 chuyển từ vị trí mẫu cũ 5 sang vị trí đúng 6; Yên Nghĩa từ 6 sang 12. Không đổi ID cũ thành một ga thực khác. Sáu ga giả tuyến 2 được thay bằng sáu ga đầu tuyến Nhổn–Cầu Giấy; bổ sung Chùa Hà/Cầu Giấy.

Upsert theo UUID giữ link ID/FK cũ, tạo đủ chiều ngược, không DELETE/TRUNCATE. Nếu có cấu hình tùy biến xung đột vị trí/mã, transaction dừng để xử lý riêng. Full seed chỉ cập nhật stop-time của bốn chuyến tổng hợp chưa có actual trip, giữ snapshot của chuyến đã có dữ liệu vận hành.

Chạy từ repo, trên DB demo/test đã chọn rõ ràng:

```powershell
# DB mới: deploy schema trước, rồi seed đầy đủ.
psql -v ON_ERROR_STOP=1 -d <demo-test-db> -f infra/database/demo_seed.sql
# DB mẫu cũ: chỉ cập nhật danh mục, không reset tài khoản/giao dịch.
psql -v ON_ERROR_STOP=1 -d <demo-test-db> -f infra/database/refresh_demo_hanoi_network.sql
psql -v ON_ERROR_STOP=1 -d <demo-test-db> -f infra/database/tests/hanoi_demo_network_test.sql
```

Sau khi đổi DB đang phục vụ API, refetch trang; cache catalog hiện có TTL, có thể cần chờ tối đa khoảng 60 giây hoặc khởi động lại backend để thấy danh mục mới. Dữ liệu cũ trong browser không tự biến mất chỉ vì seed source đã sửa.

## Kiểm chứng local

Kết quả chạy và ảnh được lưu riêng trong `docs/qa/evidence/hanoi-stations-2026-12-09/`, để giữ nguyên evidence QA-03 trước khi sửa dataset. Kiểm tra gồm seed DB mới hai lần, nâng cấp từ seed commit `fe896835`, refresh hai lần, giữ 12 link ID cũ/password/snapshot, kiểm API danh sách/hành trình hai chiều và các luồng browser liên quan.

Kết quả: **12/12 kiểm tra API và 8/8 scenario browser Pass**, không có JavaScript page error trong lượt này. Đã kiểm Cát Linh→Yên Nghĩa và Nhổn→Cầu Giấy cùng chiều ngược, tìm tên “Thái Hà”, từ chối đường đi liên tuyến không có kết nối; các luồng mua vé/QR/gate/tra cứu vẫn chạy. [Tổng hợp](../../../docs/qa/evidence/hanoi-stations-2026-12-09/summary.json), [kiểm tra nâng cấp](../../../docs/qa/evidence/hanoi-stations-2026-12-09/upgrade-checks.json), [browser và ảnh](../../../docs/qa/evidence/hanoi-stations-2026-12-09/browser/results.json). Lint không có error, giữ 7 warning cũ trong `antd-feedback.ts`. Không chạy lại toàn bộ regression backend vì không đổi code backend/schema; không coi lượt này là nghiệm thu các lỗi QA-03 còn mở.

Lượt sửa source ban đầu chỉ kiểm trên PostgreSQL loopback riêng và API/FE test ở 5193/5174. Backend người dùng ở `localhost:5192` có cấu hình file trỏ Neon; database này được áp dụng ở bước tiếp theo sau yêu cầu ghi DB của người dùng, như ghi nhận dưới đây. Không dừng app 5192/5173 của người dùng.

## Đã áp dụng vào DB đang dùng

Sau yêu cầu **“hãy ghi lên DB”**, đã cập nhật operator `DEMO-METRO` trong Neon `neondb` lúc **15:36 ngày 09/12/2026 (UTC+7)**. Preflight xác nhận đúng hai tuyến demo, 12 ga/link cũ và đủ migration 001–018. Snapshot của ba bảng danh mục được lưu trước khi ghi tại `output/hanoi-stations/neon/network-before.json` (được gitignore); SHA-256 backup: `302ea62e34d954ccc7ab55bdb945ebb578405e80fecde7572675bf4e9a873255`.

Áp dụng dữ liệu và assertion tên/thứ tự/ID trong **cùng transaction trước COMMIT**. Kết quả: **20 ga, 40 link có chiều**, giữ toàn bộ 12 link ID cũ. SQL chỉ ghi `lines`, `stations`, `line_stations`, không chạy full demo seed hoặc schema migration.

Kiểm chứng sau COMMIT: **11/11 kiểm tra catalog API tại `localhost:5192` đạt**; trang `http://localhost:5173/journeys` hiển thị đủ 20 lựa chọn ga có dấu/mã mới, không còn “Demo Station”. [Kết quả ghi DB](../../../docs/qa/evidence/hanoi-stations-2026-12-09/neon/result.json), [kiểm tra API](../../../docs/qa/evidence/hanoi-stations-2026-12-09/neon/api-checks.json), [kiểm tra UI](../../../docs/qa/evidence/hanoi-stations-2026-12-09/neon/ui-check.json), [ảnh sau cập nhật](../../../docs/qa/evidence/hanoi-stations-2026-12-09/neon/ui-after.png). Không commit/push code trong bước áp dụng này.
