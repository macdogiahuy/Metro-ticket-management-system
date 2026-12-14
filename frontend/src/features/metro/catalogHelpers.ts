import type { ApiError } from '../../api/endpoints';
import type { LineCatalogItem, TripEtaItem } from '../../api/types';
import type { IconName } from '../../components/common/MetroBrand';

export type EligibilityGroupCode = 'ORDINARY' | 'STUDENT' | 'ELDERLY' | 'CHILD_UNDER_6';
export type CatalogProductType = 'SINGLE_TRIP' | 'DAY' | 'WEEK' | 'MONTH';
export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'muted';

export type CatalogTicketSpec = {
  name: string;
  productType: CatalogProductType;
  productCode: string;
  unit: string;
  icon: IconName;
  note: string;
  features: readonly string[];
  popular?: boolean;
  available: boolean;
};

/** Design-token palette only — zero hard-coded hex colors (FE-03 DoD). */
export const LINE_TOKEN_COLORS = [
  'var(--color-brand)',
  'var(--color-success)',
  'var(--color-gold)',
  'var(--color-info)',
  'var(--color-brand-bright)',
] as const;

export function getCatalogTicketTypes(): readonly CatalogTicketSpec[] {
  const singleCode = import.meta.env.VITE_PRODUCT_CODE_SINGLE?.trim() || 'SINGLE_TRIP';
  const dayCode = import.meta.env.VITE_PRODUCT_CODE_DAY?.trim() || '';
  const weekCode = import.meta.env.VITE_PRODUCT_CODE_WEEK?.trim() || import.meta.env.VITE_PRODUCT_CODE_WEEKLY?.trim() || '';
  const monthCode = import.meta.env.VITE_PRODUCT_CODE_MONTHLY?.trim() || import.meta.env.VITE_PRODUCT_CODE_MONTH?.trim() || '';

  return [
    {
      name: 'Vé lượt',
      productType: 'SINGLE_TRIP',
      productCode: singleCode,
      unit: 'theo hành trình',
      icon: 'ticket',
      note: 'Hiệu lực trong ngày đăng ký; không giữ chỗ',
      features: ['Giá theo số chặng hoặc bảng giá cặp ga', 'Áp dụng HSSV −10%, NCT −20%, Trẻ <6 miễn phí', 'Mã QR trực tuyến cấp theo ngày đi'],
      available: true,
    },
    {
      name: 'Vé ngày',
      productType: 'DAY',
      productCode: dayCode || 'DAY',
      unit: 'hết 23:59 ngày kích hoạt',
      icon: 'calendar',
      note: 'Đi không giới hạn lượt trên toàn mạng lưới',
      features: ['Không giới hạn lượt đi trong ngày', 'Áp dụng HSSV −10%, NCT −20%', 'Không cần chọn ga đi/đến'],
      popular: true,
      available: Boolean(dayCode),
    },
    {
      name: 'Vé tuần',
      productType: 'WEEK',
      productCode: weekCode || 'WEEK',
      unit: '7 ngày lịch',
      icon: 'card',
      note: 'Thuận tiện cho tuần công tác & học tập',
      features: ['Không giới hạn lượt trong 7 ngày lịch', 'Áp dụng HSSV −10%, NCT −20%', 'Thanh toán MoMo TEST trực tuyến'],
      available: Boolean(weekCode),
    },
    {
      name: 'Vé tháng',
      productType: 'MONTH',
      productCode: monthCode || 'MONTH',
      unit: '30 ngày lịch',
      icon: 'user',
      note: 'Tiết kiệm nhất cho hành khách đi thường xuyên',
      features: ['Không giới hạn lượt trong 30 ngày lịch', 'Áp dụng HSSV −10%, NCT −20%', 'Không cần đặt slot giờ cao điểm'],
      available: Boolean(monthCode),
    },
  ];
}

export const CATALOG_TICKET_TYPES: readonly CatalogTicketSpec[] = getCatalogTicketTypes();

export const ELIGIBILITY_LABELS: Record<string, string> = {
  ORDINARY: 'Phổ thông (giá gốc)',
  STUDENT: 'Học sinh / Sinh viên (−10%)',
  ELDERLY: 'Người cao tuổi ≥ 60 (−20%)',
  CHILD_UNDER_6: 'Trẻ dưới 6 tuổi (Miễn phí vé lượt)',
};

export const PRICING_SOURCE_LABELS: Record<string, string> = {
  SEGMENT_FORMULA: 'Công thức theo số chặng',
  FARE_MATRIX_OD: 'Bảng giá cố định cặp ga',
  FARE_MATRIX_FLAT: 'Giá niêm yết theo loại vé',
};

export const EXPIRY_RULE_LABELS: Record<string, string> = {
  SINGLE_JOURNEY: 'Một hành trình trong ngày đi (UTC+7)',
  NEXT_LOCAL_MIDNIGHT: 'Hết hạn lúc 00:00 ngày kế tiếp chu kỳ (UTC+7)',
  ELAPSED_DURATION: 'Hiệu lực liên tục theo thời hạn gói',
};

export const STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  NORMAL: { label: 'Bình thường', tone: 'success' },
  ACTIVE: { label: 'Đang phục vụ', tone: 'success' },
  DEGRADED: { label: 'Ảnh hưởng nhẹ', tone: 'warning' },
  DELAYED: { label: 'Chậm chuyến', tone: 'warning' },
  PLANNED: { label: 'Đang xây dựng / Kế hoạch', tone: 'info' },
  DISRUPTED: { label: 'Gián đoạn', tone: 'danger' },
  SUSPENDED: { label: 'Tạm ngừng', tone: 'danger' },
  CLOSED: { label: 'Tạm đóng', tone: 'danger' },
  REPORTED: { label: 'Đã ghi nhận', tone: 'warning' },
  ASSESSED: { label: 'Đang đánh giá', tone: 'warning' },
  IN_RESPONSE: { label: 'Đang xử lý', tone: 'danger' },
};

const CATALOG_ERROR_MAP: Record<string, string> = {
  SAME_STATION: 'Ga đi và ga đến phải khác nhau. Vui lòng chọn lại.',
  INVALID_JOURNEY_QUERY: 'Vui lòng chọn đầy đủ ga đi và ga đến.',
  STATION_NOT_FOUND: 'Không tìm thấy nhà ga đã chọn trong mạng lưới công bố.',
  LINE_NOT_FOUND: 'Không tìm thấy tuyến Metro đã chọn.',
  OPERATOR_NOT_FOUND: 'Không tìm thấy đơn vị vận hành đang hoạt động.',
  INVALID_STATUS: 'Trạng thái lọc không hợp lệ (chỉ hỗ trợ ACTIVE, PLANNED, SUSPENDED, CLOSED).',
  PATH_UNAVAILABLE: 'Hiện không có hành trình phục vụ giữa hai ga đã chọn (tuyến hoặc ga có thể đang tạm đóng).',
  JOURNEY_REQUIRED_FOR_SINGLE_TRIP: 'Vé lượt yêu cầu chọn đầy đủ ga đi và ga đến hợp lệ.',
  INVALID_TRAVEL_DATE: 'Ngày đi không được ở quá khứ theo giờ Việt Nam (UTC+7).',
  PRODUCT_REQUIRED: 'Vui lòng chọn loại vé cần tra cứu giá.',
  PRODUCT_NOT_FOUND: 'Chưa có sản phẩm vé phù hợp được công bố trên hệ thống.',
  PRODUCT_NOT_ACTIVE: 'Loại vé này hiện đang tạm ngừng phát hành.',
  FARE_POLICY_NOT_FOUND: 'Chưa có phiên bản bảng giá đang hiệu lực.',
  FARE_NOT_FOUND: 'Chưa có mức giá được cấu hình cho loại vé và hành trình này.',
  FARE_NOT_SELLABLE: 'Mức giá cho lựa chọn này hiện tạm ngừng bán.',
  FARE_MATRIX_DUPLICATE: 'Cấu hình bảng giá đang xung đột, vui lòng liên hệ quản trị viên.',
  FARE_OUT_OF_PAYMENT_RANGE: 'Mức giá nằm ngoài giới hạn thanh toán hỗ trợ (1.000 – 50.000.000 VND).',
  CHILD_SINGLE_TRIP_ONLY: 'Trẻ dưới 6 tuổi chỉ áp dụng miễn phí cho Vé lượt, không áp dụng vé ngày/tuần/tháng (BR-021).',
  CHILD_FREE_INELIGIBLE: 'Chưa đủ điều kiện miễn phí trẻ dưới 6 tuổi; hệ thống không tự chuyển sang vé trả phí (BR-021).',
  INVALID_BIRTH_DATE: 'Ngày sinh không hợp lệ (không được sau ngày tham chiếu).',
  UNSUPPORTED_ELIGIBILITY_GROUP: 'Nhóm đối tượng ưu đãi không được hỗ trợ.',
};

export function getStatusMeta(status?: string | null): { label: string; tone: StatusTone } {
  const key = status?.trim().toUpperCase() ?? '';
  return STATUS_META[key] ?? { label: status || 'Chưa xác định', tone: 'muted' };
}

export function formatVnd(amountMinor?: number | null, currency = 'VND'): string {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: currency || 'VND' }).format(amountMinor ?? 0);
}

export function getVietnamDateIso(offsetDays = 0, now = new Date()): string {
  const shifted = new Date(now.getTime() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(shifted);
}

export function formatCatalogTime(iso?: string | null): string {
  if (!iso) return 'Chưa có thời điểm cập nhật';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return `${new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short',
  }).format(parsed)} (UTC+7)`;
}

export function formatCatalogError(error: unknown, fallback = 'Không thể tải dữ liệu Metro.'): string {
  const apiErr = error as Partial<ApiError> | undefined;
  const code = apiErr?.code ?? apiErr?.problem?.code;
  if (code && CATALOG_ERROR_MAP[code]) return CATALOG_ERROR_MAP[code];
  return apiErr?.problem?.detail || apiErr?.message || fallback;
}

export function orderedStopsForDirection(stops: LineCatalogItem['stops'] = [], preferredDirection?: number) {
  const directions = Array.from(new Set(stops.map((s) => s.direction))).sort((a, b) => a - b);
  const activeDirection = preferredDirection !== undefined && directions.includes(preferredDirection)
    ? preferredDirection : (directions[0] ?? 0);
  const ordered = stops.filter((s) => s.direction === activeDirection).sort((a, b) => a.sequenceNo - b.sequenceNo);
  return { directions, activeDirection, stops: ordered };
}

/** BR-052: Expired or missing manual ETA is never rendered as a live arrival claim. */
export function evaluateEtaDisplay(item: TripEtaItem, referenceIso?: string | null) {
  const target = item.expectedArrivalAt || item.expectedDepartureAt || null;
  if (item.etaStatus !== 'UPDATED' || !target) {
    return { available: false as const, label: 'Chưa có ETA cập nhật', targetTime: null, remainingMinutes: null };
  }
  const targetMs = Date.parse(target);
  const refMs = referenceIso ? Date.parse(referenceIso) : Date.now();
  if (Number.isNaN(targetMs) || Number.isNaN(refMs) || targetMs < refMs) {
    return { available: false as const, label: 'Chưa có ETA cập nhật', targetTime: null, remainingMinutes: null };
  }
  const remainingMinutes = Math.max(0, Math.ceil((targetMs - refMs) / 60_000));
  return {
    available: true as const,
    label: remainingMinutes === 0 ? 'Sắp đến (< 1 phút)' : `Còn ${remainingMinutes} phút`,
    targetTime: formatCatalogTime(target),
    remainingMinutes,
  };
}
