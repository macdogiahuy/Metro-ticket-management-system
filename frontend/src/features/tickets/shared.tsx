import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { HistoryFilters } from '../../api/types';
import { ResourceState } from '../../shared/ui/ResourceState';
import { errorMessage, normalizeStatus } from './model';
import './tickets.css';

const statusLabels: Record<string, string> = {
  DRAFT: 'Bản nháp', HELD: 'Đã xác nhận', PENDING: 'Đang chờ', PENDING_PAYMENT: 'Chờ thanh toán',
  PAID: 'Đã thanh toán', PENDING_ISSUE: 'Chờ cấp vé', ISSUED: 'Đã cấp', ACTIVE: 'Có hiệu lực',
  IN_USE: 'Đang sử dụng', USED: 'Đã sử dụng', EXPIRED: 'Hết hạn', REVOKED: 'Đã thu hồi',
  SUCCEEDED: 'Thành công', FAILED: 'Thất bại', CANCELLED: 'Đã hủy', UNKNOWN: 'Chưa xác định',
  PROCESSING: 'Đang xử lý', QUEUED: 'Đang chờ xử lý', READY: 'Sẵn sàng',
  NEEDS_SUPPORT: 'Cần hỗ trợ cấp vé', UNAVAILABLE: 'Chưa có thông tin phát hành',
  REFUND_PENDING: 'Chờ hoàn tiền', PARTIALLY_REFUNDED: 'Đã hoàn một phần', REFUNDED: 'Đã hoàn tiền',
  REQUESTED: 'Đã yêu cầu', APPROVED: 'Đã duyệt', REJECTED: 'Từ chối', REVIEW_REQUIRED: 'Cần kiểm tra',
  UNRECONCILED: 'Chưa đối soát', MATCHED: 'Khớp', MISMATCHED: 'Không khớp', MANUAL_REVIEW: 'Kiểm tra thủ công',
  CONFIRMED: 'Đã xác nhận', SUPERSEDED: 'Đã thay thế', NO_TRIP: 'Chưa có chuyến phù hợp',
};

export function StatusBadge({ value }: { value: string }) {
  return <span className="fe05-status">{statusLabels[normalizeStatus(value)] ?? value}</span>;
}

export function LoadError({ error, retry }: { error: unknown; retry: () => void }) {
  return <div className="fe05-error">
    <ResourceState status="error" description={errorMessage(error)} />
    {(error as { status?: number } | null)?.status === 401
      ? <Link className="button button-secondary" to="/login">Đăng nhập lại</Link>
      : <button className="button button-secondary" type="button" onClick={retry}>Thử lại</button>}
  </div>;
}

export function Pager({ page, pageSize, total, onChange, busy = false }: {
  page: number; pageSize: number; total: number; onChange: (page: number) => void; busy?: boolean;
}) {
  if (!total) return null;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return <nav className="fe05-pager" aria-label="Phân trang">
    <button type="button" className="button button-secondary" disabled={busy || page <= 1} onClick={() => onChange(page - 1)}>Trang trước</button>
    <span aria-live="polite">Trang {page} / {pages} · {total} kết quả</span>
    <button type="button" className="button button-secondary" disabled={busy || page >= pages} onClick={() => onChange(page + 1)}>Trang sau</button>
  </nav>;
}

export function HistoryFilter({ apply }: { apply: (filters: HistoryFilters) => void }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (from && to && from > to) { setError('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.'); return; }
    setError(''); apply({ fromDate: from || undefined, toDate: to || undefined });
  };
  return <form className="fe05-filter" onSubmit={submit} aria-label="Lọc lịch sử">
    <label>Từ ngày<input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} /></label>
    <label>Đến ngày<input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} /></label>
    <button type="submit" className="button button-primary">Áp dụng</button>
    <button type="button" className="button button-secondary" onClick={() => { setFrom(''); setTo(''); setError(''); apply({}); }}>30 ngày gần nhất</button>
    {error && <p role="alert">{error}</p>}
    <small>Mặc định hiển thị 30 ngày gần nhất. Thời gian theo giờ Việt Nam (UTC+7).</small>
  </form>;
}
