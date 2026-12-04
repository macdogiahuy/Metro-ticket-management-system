import { useState } from 'react';
import type { HistoryFilters } from '../../api/types';

export const productLabel = (value: string) => ({
  SINGLE_TRIP: 'Vé lượt', DAY: 'Vé ngày', WEEK: 'Vé tuần', MONTH: 'Vé tháng',
}[value] ?? value);

export const normalizeStatus = (value: string) => value.replace(/([a-z])([A-Z])/g, '$1_$2').toUpperCase();

export const money = (amount: number, currency = 'VND') =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency }).format(amount);

export function dateTime(value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short',
  }).format(date);
}

export function serviceDate(value: string | null) {
  return value ? value.split('-').reverse().join('/') : '—';
}

export function errorMessage(error: unknown) {
  const problem = error as { status?: number; code?: string; message?: string } | null;
  if (problem?.code === 'OPERATOR_NOT_FOUND') return 'Chưa có nhà vận hành phù hợp. Vui lòng liên hệ hỗ trợ.';
  if (problem?.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  if (problem?.status === 403 || problem?.status === 404) return 'Không tìm thấy dữ liệu hoặc bạn không có quyền truy cập.';
  if (problem?.status === 409) return 'QR hiện chưa khả dụng. Hãy cập nhật trạng thái vé rồi thử lại; không cần thanh toán lại.';
  if (problem?.status === 400) return 'Khoảng ngày hoặc trang yêu cầu không hợp lệ. Vui lòng kiểm tra và thử lại.';
  if (problem?.code === 'QR_INTEGRITY_ERROR' || problem?.code === 'QR_KEY_UNAVAILABLE') return 'Không thể tải QR lúc này. Vui lòng liên hệ hỗ trợ, không thanh toán lại.';
  return 'Không thể tải dữ liệu. Vui lòng kiểm tra kết nối và thử lại.';
}

export function useHistoryFilters() {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<HistoryFilters>({});
  return { page, setPage, filters, apply: (range: HistoryFilters) => { setFilters(range); setPage(1); } };
}
