import type { ApiError } from '../../api/endpoints';
import type { MetroRole } from '../../app/session-store';

export type FieldErrorMap<F extends string> = Partial<Record<F, string>>;

const CODE_MAP: Record<string, readonly [string, string?]> = {
  EMAIL_ALREADY_EXISTS: ['Email này đã được đăng ký.', 'email'],
  WEAK_PASSWORD: ['Mật khẩu cần 8–128 ký tự gồm chữ hoa, chữ thường, chữ số và ký tự đặc biệt.', 'password'],
  INVALID_VERIFICATION_CODE: ['Mã xác minh không đúng hoặc đã hết hạn.', 'code'],
  VERIFICATION_STATE_CONFLICT: ['Email này đã được xác minh trước đó.', 'email'],
  USER_NOT_FOUND: ['Không tìm thấy tài khoản tương ứng với email này.', 'email'],
  EMAIL_NOT_VERIFIED: ['Tài khoản chưa xác minh email. Vui lòng nhập mã OTP 6 số.'],
  ACCOUNT_LOCKED: ['Tài khoản đang bị khóa. Vui lòng liên hệ hỗ trợ.'],
  INVALID_CREDENTIALS: ['Email hoặc mật khẩu không chính xác.'],
  EMAIL_IMMUTABLE: ['Email đăng ký không thể thay đổi.', 'email'],
  IDENTITY_FIELDS_LOCKED: ['Họ tên và ngày sinh đã khóa sau khi xác minh định danh hoặc ưu đãi.', 'fullName'],
  ELIGIBILITY_ALREADY_PENDING: ['Bạn đang có một yêu cầu xác minh ưu đãi chờ xử lý.'],
  EVIDENCE_REQUEST_CLOSED: ['Hồ sơ đã đóng, không thể tải thêm minh chứng.'],
  EVIDENCE_TOO_LARGE: ['Tệp minh chứng vượt quá giới hạn 5 MiB.'],
  TOO_MANY_EVIDENCE_FILES: ['Mỗi hồ sơ chỉ chấp nhận tối đa 3 tệp minh chứng đang hoạt động.'],
  INVALID_EVIDENCE_FILE: ['Chỉ chấp nhận tệp định dạng JPG, PNG hoặc PDF hợp lệ.'],
  FILE_CONTENT_MISMATCH: ['Nội dung tệp không khớp định dạng JPG, PNG hoặc PDF.'],
  INVALID_FILE_NAME: ['Tên tệp không hợp lệ.'],
  INVALID_EVIDENCE_REPLACEMENT: ['Không thể thay thế tệp minh chứng đã chọn.'],
};

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'application/pdf']);

export function parseApiFieldErrors<F extends string>(error: unknown, allowedFields: readonly F[]) {
  const apiErr = error as Partial<ApiError> | undefined;
  const problem = apiErr?.problem;
  const code = apiErr?.code ?? problem?.code;
  const lookup = new Map<string, F>(allowedFields.map((f) => [f.toLowerCase(), f]));
  const fieldErrors: FieldErrorMap<F> = {};
  const setErr = (key: string, msg?: string) => {
    const target = lookup.get(key.toLowerCase());
    if (target && msg && !fieldErrors[target]) fieldErrors[target] = msg;
  };
  for (const [k, msgs] of Object.entries(problem?.errors ?? {})) {
    setErr(k.replace(/^\$\./, '').split('.').pop() ?? '', Array.isArray(msgs) ? msgs.find(Boolean) : undefined);
  }
  const mapped = code ? CODE_MAP[code] : undefined;
  if (mapped?.[1]) setErr(mapped[1], mapped[0]);
  if (problem?.detail && (code === 'INVALID_PROFILE' || code === 'INVALID_ELIGIBILITY')) {
    const d = problem.detail.toLowerCase();
    const guess = d.includes('phone') ? 'phoneNumber' : d.includes('birth') ? 'birthDate'
      : d.includes('locale') ? 'locale' : d.includes('name') ? 'fullName'
      : d.includes('validto') ? 'validTo' : d.includes('validfrom') ? 'validFrom'
      : d.includes('category') ? 'category' : '';
    if (guess) setErr(guess, problem.detail);
  }
  const summary = mapped?.[0]
    ?? (Object.keys(fieldErrors).length > 0 ? 'Vui lòng kiểm tra lại các trường được đánh dấu.' : (problem?.detail || apiErr?.message || 'Đã xảy ra lỗi không xác định.'));
  return { fieldErrors, summary, code };
}

export function resolvePostLoginPath(roles: MetroRole[], returnTo?: string): string {
  if (typeof returnTo === 'string' && returnTo.startsWith('/') && !returnTo.startsWith('//') && returnTo !== '/login') {
    if (returnTo.startsWith('/admin') ? roles.includes('Admin')
      : returnTo.startsWith('/staff') ? roles.includes('StationStaff') || roles.includes('Admin')
      : returnTo.startsWith('/app') ? roles.includes('Passenger') : true) return returnTo;
  }
  return roles.includes('Admin') ? '/admin' : roles.includes('StationStaff') ? '/staff' : '/app/tickets';
}

export function validateEvidenceFiles(files: File[], activeCount: number, isReplace = false): string | null {
  if (files.length === 0) return 'Vui lòng chọn ít nhất 1 tệp minh chứng.';
  if (isReplace && files.length !== 1) return 'Chỉ chọn đúng 1 tệp khi thay thế minh chứng.';
  if (!isReplace && activeCount + files.length > 3) return `Tối đa 3 tệp minh chứng cho mỗi hồ sơ (hiện có ${activeCount}/3).`;
  for (const file of files) {
    if (file.size <= 0) return `Tệp "${file.name}" rỗng.`;
    if (file.size > MAX_BYTES) return `Tệp "${file.name}" vượt quá 5 MiB.`;
    if (!(file.type && ALLOWED_MIME.has(file.type)) && !/\.(jpe?g|png|pdf)$/i.test(file.name)) {
      return `Tệp "${file.name}" không thuộc định dạng JPG, PNG hoặc PDF.`;
    }
  }
  return null;
}

export function formatUtc7(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }).format(d);
}
