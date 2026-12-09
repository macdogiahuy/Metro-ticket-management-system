# QA-03 — chạy E2E và bug bash local

Mọi lệnh chạy từ thư mục gốc repo. Bộ chạy dùng API thật, PostgreSQL riêng và Chrome headless. Thanh toán là provider stub trên loopback; email worker tắt, storage chỉ có stub health. Không dùng cấu hình Neon, SMTP hoặc MoMo bên ngoài. Bộ chạy không có thao tác Git/GitHub.

## Chuẩn bị

- Node/npm theo lockfile của `frontend`, .NET SDK theo `backend/global.json`, Chrome và PostgreSQL 17+.
- PostgreSQL phải có timezone `Asia/Ho_Chi_Minh` và extension `btree_gist`. Bản portable thiếu timezone cần bổ sung từ bộ IANA đầy đủ trước khi kiểm thử; không sửa SQL nghiệp vụ để né lỗi môi trường.
- PostgreSQL dành riêng cho QA, chỉ lắng nghe `127.0.0.1:55433`, user `metro_qa`; không trỏ bộ chạy vào database dùng chung. Bản chạy này dùng `trust` trên cluster dùng một lần, không áp dụng cấu hình đó cho server khác.

Ví dụ tạo cluster local mới trên Windows, dùng đường dẫn PostgreSQL của máy:

```powershell
$env:QA03_PG_BIN = 'C:/path/to/pgsql/bin'
& "$env:QA03_PG_BIN/initdb.exe" -D output/qa03/pgdata -U metro_qa --auth=trust --encoding=UTF8 --locale=C
& "$env:QA03_PG_BIN/postgres.exe" -D output/qa03/pgdata -p 55433 -h 127.0.0.1
```

Giữ terminal PostgreSQL mở. Không chạy `initdb` lại lên cluster đã tồn tại. Trong terminal thứ hai:

```powershell
npm.cmd --prefix frontend ci
dotnet restore backend/Metro.sln
dotnet build backend/Metro.sln -c Release --no-restore --warnaserror
$env:QA03_PG_BIN = 'C:/path/to/pgsql/bin'
node frontend/scripts/qa03-environment.mjs
```

Chờ `QA03_READY`. Script tạo **database mới** `metro_test_qa03_<timestamp>`, apply `deploy.sql`, `09_verify.sql`, demo seed và fixture QA. Nếu database đã có, script dừng. API/FE/provider lần lượt ở `localhost:5193`, `localhost:5174`, `127.0.0.1:5194`. Các biến cấu hình nhạy cảm chỉ nằm trong process; URL/key cloud trong `.env.local` được ghi đè bằng cấu hình local.

Fixture dùng tuyến DEMO, OD Cát Linh → La Thanh = **15.000 VND** và một chuyến đang đón khách hôm nay. Đây là biến thể riêng, không thay dataset NET/F1 = 8.000 VND của QA-01. Publish trạng thái nền bằng SQL là chuẩn bị fixture, không phải bằng chứng đã chạy quy trình maker/checker qua UI.

## Chạy và đọc kết quả

Terminal thứ ba:

```powershell
$env:QA03_PG_BIN = 'C:/path/to/pgsql/bin'
$env:QA03_EVIDENCE = 'output/qa03/browser-run-new'
# Có thể đổi đường dẫn Chrome nếu cần.
$env:QA03_CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
node frontend/scripts/qa03-browser.mjs
```

Script ghi `results.json`, `http.json`, `authorization-matrix.json`, các kết quả axe và ảnh theo ca. Exit code khác 0 khi có ca Fail hoặc JavaScript page error. Những lỗi đã ghi nhận trong [bug bash](QA-03-BUG-BASH.md) vẫn làm lượt chạy đỏ; không đổi expected để làm xanh.

Mỗi ca dùng browser context mới và login qua form. Token không được chèn vào storage hay lưu trong evidence. Case tiền/vé kiểm HTTP và persisted state; QR được giải mã trong bộ nhớ rồi nhập ở UI gate. Không coi đó là kiểm thử camera thật. Trình duyệt chặn request ra ngoài loopback.

Có thể chọn một nhóm để chẩn đoán, lưu vào thư mục mới và ghi riêng khỏi lượt đầy đủ:

```powershell
$env:QA03_FILTER = 'BOOKING-|GATE-|SECURITY-ownership'
node frontend/scripts/qa03-browser.mjs
Remove-Item Env:QA03_FILTER
```

Ca gate/ownership/lookup phụ thuộc ca booking trong cùng process. Mỗi lượt booking tạo người mua mới để không vướng kiểm tra quyền vé trùng ngày của lần trước. Khi đổi ngày hoặc fixture, khởi động stack với database mới. Không dùng việc sửa/xóa giao dịch để làm ca đã Fail thành Pass.

Regression backend tạo database và thư mục TRX mới cho mỗi lần:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File frontend/scripts/qa03-regression.ps1 -PgBin $env:QA03_PG_BIN
npm.cmd --prefix frontend test -- --pool=threads --maxWorkers=2
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run build
```

Runner backend yêu cầu không fail/skip, có PostgreSQL test thực chạy và từ chối thư mục chứa TRX cũ. `HangTimeout`/`VerboseConsole` giúp chẩn đoán test chờ lâu; không thay expected hoặc bỏ test. DB và log thô ở `output/qa03/` được gitignore; chỉ đưa bản evidence đã kiểm tra vào `docs/qa/evidence/`.

Để export bản tổng hợp đã che sau khi có TRX và JSON frontend, dùng `qa03-evidence.py --backend-results <thư mục TRX mới> --evidence <thư mục evidence>`. Script hiện dùng `output/qa03/frontend-tests-final.json` và `final/results.json` làm đầu vào; giữ đúng tên file hoặc cập nhật script khi đổi quy ước artifact. Script kiểm đủ 138 case cha và không biến scenario hẹp thành parent Pass.

## Dừng và UAT

Dùng Ctrl+C trong terminal stack để dừng API/FE/stub, sau đó Ctrl+C ở terminal PostgreSQL. Giữ DB/log local để truy vết; script không tự drop database. Không commit keyring, PGDATA, token, OTP hoặc PNG QR thô.

Người nghiệm thu dùng [biên bản UAT](QA-03-UAT.md) và chạy các phần còn thiếu. Browser tự động không thay chữ ký nghiệm thu, kiểm thử MoMo TEST, SMTP, camera/cổng thực, tải chuẩn, soak hoặc phục hồi. Board/Excel nguồn và issue GitHub được giữ nguyên trong phạm vi local này.
