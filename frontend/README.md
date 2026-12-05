# Metro frontend

## FE-07 — Quản trị

Chạy `npm install`, sao chép `.env.example` thành `.env.local`, đặt
`VITE_API_BASE_URL` tới backend local (mặc định `http://localhost:5192`), rồi
chạy `npm run dev`. Trên Windows PowerShell có thể dùng `npm.cmd` nếu execution
policy chặn `npm.ps1`. Backend cần database đã áp dụng các migration BE-06,
BE-12, BE-13 và tài khoản Admin có membership operator ACTIVE. Cấu hình backend
theo [README gốc](../README.md); frontend không tự seed hoặc sửa database.

Đăng nhập Admin để sử dụng:

| Trang | Nghiệp vụ / API backend |
| --- | --- |
| `/admin/accounts` | Tìm kiếm, lọc, phân trang; đổi role và khóa/mở tài khoản qua `admin/accounts`, `admin/roles` |
| `/admin/passengers` | Tra cứu có purpose, dữ liệu đã che; sửa tên/ngày sinh có lý do qua `admin/passengers` |
| `/admin/network` | Thêm/sửa tuyến, ga; thứ tự ga từng chiều, khoảng cách/thời gian chạy; màu bản đồ |
| `/admin/products` | Tạo/sửa loại vé, quy tắc hạn dùng và trạng thái bán |
| `/admin/fares` | Tạo phiên bản, thêm/xóa dòng giá DRAFT, duyệt và công bố |
| `/admin/eligibility` | Tạo, duyệt, công bố chính sách ưu tiên |
| `/admin/schedules` | Lịch dịch vụ, phiên bản lịch, chuyến/giờ dừng, gán đoàn tàu, hồ sơ tải |
| `/admin/operations` | Đo tải kg và cập nhật ETA qua `admin/trip-load/observations`, `admin/trip-load/eta` |
| `/admin/notices` | Soạn/sửa nháp, xem trước, duyệt, xác nhận công bố, hủy/kết thúc thông báo |

Mọi ngày giờ vận hành trong form dùng UTC+7 và gửi ISO UTC đến API. Các bản
đã duyệt/công bố được giới hạn thao tác theo contract; backend quyết định cuối
cùng về maker-checker, admin cuối, chồng hiệu lực, tham chiếu lịch sử và trùng
phân công đoàn tàu. Đổi quyền/khóa chính mình thành công sẽ xóa phiên local.
Không lưu token hoặc hồ sơ hành khách vào localStorage.

Form giữ nội dung khi có lỗi, yêu cầu lý do, chặn gửi đồng thời và giữ nguyên
`Idempotency-Key` khi thử lại cùng nội dung trong một lần mở form. Sau khi lưu,
các danh sách quản trị được tải lại; lỗi API hiển thị cả `code` và validation.

Chạy kiểm tra bằng `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
`tests/admin-workspaces.test.tsx` dùng Axios adapter giả lập response theo DTO
backend để kiểm tra giao diện, request và các nhánh lỗi; đây không phải kết quả
E2E với database thật. Kiểm tra tích hợp thủ công cần backend local đang chạy
và hai Admin để duyệt/công bố các bản có maker-checker.

## Công cụ nền tảng

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
