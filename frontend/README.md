# Vietnam Metro — frontend

FE-07 cung cấp cổng quản trị bằng React, TypeScript, Ant Design và TanStack Query. Giao diện tiếng Việt dùng nền kem, đỏ trầm/cam và vàng đồng dựa trên ảnh mẫu Vietnam Metro do người dùng cung cấp. Điều hướng và biểu mẫu thích ứng với màn hình nhỏ; bảng rộng cuộn ngang.

## Chạy tại local

Yêu cầu Node.js 24+ và backend đã cấu hình database/migrations theo [README dự án](../README.md).

```powershell
cd frontend
npm.cmd ci
Copy-Item .env.example .env.local
npm.cmd run dev
```

`VITE_API_BASE_URL` mặc định là `http://localhost:8080`. Vite dùng cổng 5173. Backend mặc định cho phép origin `http://localhost:5173`; nếu dùng hostname/cổng khác, cấu hình `Frontend__AllowedOrigins` tương ứng. Các lệnh `npm.cmd` dùng được trong PowerShell khi execution policy chặn `npm.ps1`; Linux/macOS dùng `npm`.

Mở `http://localhost:5173/admin/accounts` và đăng nhập bằng tài khoản đã có vai trò `Admin`. Các API mạng lưới, vé và vận hành yêu cầu membership trong đơn vị vận hành đang hoạt động. Không có tài khoản/mật khẩu hoặc dữ liệu giả được gắn sẵn trong ứng dụng.

## Phạm vi FE-07

| Đường dẫn                     | Chức năng                                                                                                                                      |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `/admin/accounts`             | Tìm kiếm, lọc vai trò/trạng thái, phân trang tài khoản; phân quyền, khóa/mở khóa có lý do; xem hồ sơ theo purpose code và sửa họ tên/ngày sinh |
| `/admin/network/lines`        | Thêm/sửa tuyến; thứ tự ga theo hai chiều, khoảng cách và thời gian chạy; xóa cấu hình dự kiến chưa tham chiếu                                  |
| `/admin/network/stations`     | Thêm/sửa ga, loại ga, tọa độ, thời gian trung chuyển và trạng thái                                                                             |
| `/admin/tickets/products`     | Quản lý vé lượt/ngày/tuần/tháng, thời lượng, quy tắc hết hạn và kích hoạt                                                                      |
| `/admin/tickets/fares`        | Tạo phiên bản nháp; thêm/xóa mức giá VND theo loại vé, tuyến/ga, kênh và nhóm ưu đãi; duyệt/công bố                                            |
| `/admin/tickets/policies`     | Tạo phiên bản chính sách ưu đãi, chọn nhóm/loại vé/bằng chứng; duyệt/công bố                                                                   |
| `/admin/operations/calendars` | Tạo lịch dịch vụ với ngày trong tuần, loại ngày, khoảng hiệu lực và ưu tiên                                                                    |
| `/admin/operations/schedules` | Tạo phiên bản lịch chạy theo tuyến/lịch dịch vụ; duyệt/công bố                                                                                 |
| `/admin/operations/trips`     | Tạo chuyến; xem giờ ga do backend sinh từ cấu hình tuyến; cập nhật vận hành/ga nhận khách/giờ thực tế; phân công hoặc thay đoàn tàu            |
| `/admin/notices`              | Soạn/sửa nháp, xem trước văn bản, duyệt/công bố, hủy/kết thúc hiệu lực theo đối tượng và thời gian                                             |

## Tích hợp và hành vi

- Mọi dữ liệu vận hành lấy từ `/api/v1/admin/*` theo contract BE-12, BE-06 và BE-13. Frontend không kết nối database trực tiếp. Dữ liệu kiểm thử chỉ nằm trong thư mục `tests`.
- Đăng nhập gọi `/api/v1/auth/login`, xác nhận danh tính/quyền bằng `/me`. Token chỉ ở bộ nhớ, không lưu vào local/session storage. Tải lại trang cần đăng nhập lại. Đăng xuất xóa cache và gọi `/logout`.
- Trang đăng nhập dùng bố cục hai cột theo ảnh tham chiếu: thanh điều hướng, ảnh metro bên trái, form nền kem bên phải. “Ghi nhớ đăng nhập” chỉ lưu email với key `metro.admin.remembered-email` trong localStorage sau khi đăng nhập thành công, không lưu mật khẩu hoặc token. Backend hiện hỗ trợ đăng nhập email; các nút Google, quên mật khẩu, đăng ký và các mục cổng hành khách mở hướng dẫn phù hợp thay vì gọi dịch vụ chưa hỗ trợ.
- Request 401 thử refresh một lần; refresh thất bại hoặc request vẫn trả 401 thì xóa phiên và yêu cầu đăng nhập lại. 403 hiển thị lỗi quyền/operator; frontend không thay thế kiểm tra phân quyền của backend.
- Mỗi thao tác ghi yêu cầu lý do. Request có `Idempotency-Key`, giữ cùng key khi gửi lại cùng nội dung sau lỗi; đổi nội dung tạo key mới. Không tự động gửi lại mutation lỗi mạng.
- Purpose hồ sơ chỉ được gửi sau khi người dùng chọn mục đích và xác nhận xem. Thông tin nhạy cảm hiển thị theo dữ liệu đã che từ backend; không chỉnh email hoặc giấy tờ qua luồng này.
- Người tạo không được tự duyệt/công bố giá, lịch hoặc chính sách. Thông báo khẩn cấp tuân theo ngoại lệ `emergencyTemplate` của backend. Máy chủ quyết định các ràng buộc admin cuối cùng, tham chiếu lịch sử, xung đột và khoảng hiệu lực chồng lấn.
- Thời gian nhập/hiển thị theo Việt Nam (UTC+7), gửi UTC ISO về API. Ngày phục vụ/ngày sinh giữ định dạng date-only. Nội dung thông báo được render như văn bản, không chèn HTML.
- Khi lỗi, biểu mẫu giữ dữ liệu; có trạng thái đang lưu, chặn gửi trùng và xác nhận bỏ thay đổi chưa lưu. Danh sách có loading, empty, error và nút thử lại.

## Kiểm tra

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

`admin.test.tsx` kiểm tra component với HTTP adapter giả lập: chặn role sai, khóa tài khoản có lý do, purpose hồ sơ, tạo tuyến và lỗi 409, retry cùng key, duyệt/công bố, nội dung thông báo an toàn, UTC+7, bảo toàn thời hạn kích hoạt vé, thứ tự ga, tọa độ ga và payload cập nhật chuyến. `admin-contracts.test.ts` kiểm tra quy tắc vé/giá/thời gian, header/query contract và vòng đời refresh/thu hồi phiên.

Các test này không thay thế kiểm thử end-to-end với backend/database thật. Lượt kiểm tra trực quan trên trình duyệt chưa hoàn tất: công cụ Computer Use đã dừng vì không xác định được URL Edge đủ tin cậy. Cần nghiệm thu trực quan theo ảnh Figma, bàn phím và thiết bị nhỏ, cùng luồng thực tế bằng hai admin để duyệt/công bố trước khi đóng nghiệm thu FE-07.

Lượt chỉnh giao diện đăng nhập ngày 30/11/2026: build và 31 test đạt; trang local trả HTTP 200. Browser access host không khả dụng nên chưa thể kiểm tra trực quan. Build vẫn có cảnh báo chunk thư viện chung vượt 500 kB.

### Kiểm tra sau khi cập nhật dev — 01/12/2026

Nhánh local `feature/FE07-Admin` đã tích hợp `origin/dev` tại `e629d26` bằng fast-forward, không xung đột. 23 file thay đổi FE-07 trước khi pull đã được sao lưu và đối chiếu SHA-256, không mất nội dung. Contract các API FE-07 hiện dùng không thay đổi; bản dev mới bổ sung API bản đồ và migration `018_metro_map_geometry.sql`.

| Kiểm tra | Kết quả |
| --- | --- |
| Frontend Vitest | 31 passed, 0 failed |
| Frontend production build (gồm TypeScript) | Passed; còn cảnh báo chunk thư viện chung >500 kB |
| Backend Release build, warnings as errors | Passed |
| Backend unit tests | 239 passed, 0 failed, 0 skipped |
| API integration: Administration, AdminProduct/Fare/EligibilityPolicy/Network/Schedule/Trip/TripLoad/Notice, MetroMap, SwaggerContract | 30 passed, 0 failed, 0 skipped |
| SQL deploy và verify | Passed trên PostgreSQL 17.12 local mới, schema đến migration 018 |

Các test API dùng database `metro_test_fe07_*` mới trên instance localhost riêng, mật khẩu ngẫu nhiên; instance đã dừng sau kiểm tra. Không chạy migration hoặc seed trên Neon. Kết quả TRX được lưu tại `%TEMP%/metro-fe07-integration-f03dea7c0bc041c1b714966864d80f79/`.

**Điều kiện còn thiếu trên database đang cấu hình:** kiểm tra READ ONLY cho thấy Neon chưa có cột `metro.lines.color`/bảng `metro.line_geometries` của migration 018; chưa có operator, tuyến/ga, loại vé/bảng giá và tài khoản admin chưa có membership operator ACTIVE. Cần backup và cho phép cập nhật database trước khi áp dụng migration 018, tạo/chọn operator và gắn admin vào operator. Pull code không tự thực hiện các bước này. Khi chưa có membership, API quản trị mạng lưới/vé/vận hành trả 403 theo thiết kế, không đồng nghĩa danh sách dữ liệu rỗng.

## Ảnh nền đăng nhập

Asset: [`public/images/metro-login.png`](public/images/metro-login.png). Ảnh minh họa được tạo bằng công cụ `image_gen` tích hợp (không dùng CLI), dựa trên ảnh tham chiếu do người dùng gửi; không phải ảnh gốc trích từ Figma. File được lưu trong repo và trang không tải ảnh từ dịch vụ bên ngoài.

Prompt đã dùng:

> Use case: photorealistic-natural. Asset type: photographic background for the LEFT HALF of a Vietnam Metro login website. The last attached image is a REFERENCE SCREENSHOT for the scene and framing only, not a UI to reproduce. Create ONLY the clean background photograph visible in its left panel: warm amber golden-hour Hanoi cityscape by a calm lake, leafy trees, Vietnamese tiered pagoda in middle-distance at upper right, hazy modern skyline on the horizon, sleek silver and red metro train curving along an elevated concrete viaduct in the foreground, train cab near lower center-right, train cars extending off the right edge. Match the reference composition as closely as possible, natural believable photographic detail, warm ochre sky upper 45 percent of frame, rich dark burgundy shadows in bottom third. Tall near-square 6:5 image, image fills entire output edge-to-edge. Remove ALL screenshot UI and typography: absolutely no text, no logos, no watermark, no borders, no form, no right panel, no painted ornaments. The project will place its own white headline at bottom left, so keep the lower left naturally dark and uncluttered. This is a photographic asset, not an illustration or a webpage mockup.

Mọi thay đổi được thực hiện local theo yêu cầu; chưa push, tạo PR hoặc triển khai dịch vụ bên ngoài.
