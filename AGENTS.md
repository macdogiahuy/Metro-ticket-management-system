# Codex Working Rules

## AgentRouter / Azure OpenAI resource safety

- AgentRouter may route requests to different upstream Azure OpenAI resources.
- The Responses API `previous_response_id` is only valid within the same upstream resource.
- If an error says "The requested item was created under a different Azure OpenAI resource", do not retry, resume, or continue the same thread with the existing response chain.
- On that error:
  1. Stop the current response chain immediately.
  2. Preserve the original session and all repository changes.
  3. Start a new thread/conversation.
  4. Reconstruct context from the repository state and the latest session snapshot.
  5. Continue the original task without reusing the incompatible `previous_response_id`.
- Never switch AgentRouter API keys in the middle of an active thread unless a new thread will be started afterward.
- Prefer repository state over conversation summaries when recovering.

## Ngôn ngữ review PR

- Viết kết quả review, tiêu đề nhận xét, inline comments và phần tổng hợp trên GitHub bằng tiếng Việt.
- Giữ nguyên tên API, kiểu dữ liệu, đường dẫn và mã lỗi khi cần diễn đạt chính xác.
- Chỉ nêu lỗi có bằng chứng, gắn nhận xét vào đúng dòng của commit đã kiểm tra và báo rõ giới hạn kiểm thử.

## Quyền duyệt PR

- Huy (M01, GitHub `@macdogiahuy`) là người duyệt PR duy nhất cho cả `dev` và `main`.
- PR của thành viên khác cần một approval của `@macdogiahuy`; không yêu cầu approval hay review chéo từ M02–M06. Nhận xét của các thành viên khác là tùy chọn và không thay thế approval của Huy.
- PR do Huy tạo không cần approval của người khác; Huy tự kiểm và merge sau khi CI xanh theo ngoại lệ của ruleset review. GitHub không cho phép tự approve PR của mình.
- Mọi PR vẫn phải qua CI bắt buộc và xử lý các conversations trước khi merge; không bỏ qua CI.
- Khi cấu hình GitHub, dùng `CODEOWNERS` chỉ có `@macdogiahuy`, một approval và yêu cầu code owner review cho cả hai nhánh. Giữ riêng ruleset CI không có bypass với ruleset review có ngoại lệ cho Huy.
- Không tự gửi review `APPROVE` thay Huy nếu Huy chưa yêu cầu rõ ràng. Yêu cầu "review PR" mặc định là kiểm tra và nhận xét, không phải phê duyệt hay merge.
- Chính sách này thay thế hướng dẫn cũ yêu cầu hai approvals hoặc review chéo bắt buộc; cột Reviewer cũ trong bảng task chỉ là gợi ý hỗ trợ tùy chọn.
