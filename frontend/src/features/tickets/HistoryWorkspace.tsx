import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { bookingApi, paymentApi } from '../../api/endpoints';
import type { OrderHistoryItem, PaymentHistoryItem } from '../../api/types';
import { useSessionStore } from '../../app/session-store';
import { ResourceState } from '../../shared/ui/ResourceState';
import { HistoryFilter, LoadError, Pager, StatusBadge } from './shared';
import { dateTime, errorMessage, money, normalizeStatus, productLabel, serviceDate, useHistoryFilters } from './model';

function OrderDetails({ order }: { order: OrderHistoryItem }) {
  return <details><summary>Chi tiết đơn {order.code}</summary>
    <dl className="fe05-description">
      <dt>Phiên bản hiện tại</dt><dd>{order.version}</dd>
      <dt>Người đi</dt><dd>{order.beneficiaryName ?? '—'}</dd>
      <dt>Đã thanh toán lúc</dt><dd>{dateTime(order.paidAt)}</dd>
      <dt>Xác nhận miễn phí lúc</dt><dd>{dateTime(order.freeConfirmedAt)}</dd>
      <dt>Đã cấp vé lúc</dt><dd>{dateTime(order.issuedAt)}</dd>
    </dl>
    <h3>Lịch sử phiên bản</h3>
    <ul>{order.versions.map((version) => <li key={version.version}>
      Phiên bản {version.version} · <StatusBadge value={version.status} /> · {productLabel(version.productType)}
      {' · '}{serviceDate(version.serviceDate)} · {money(version.totalMinor, order.currency)}
      {version.eligibilityGroup && ` · ${version.eligibilityGroup}`}
    </li>)}</ul>
  </details>;
}

function HistoryFrame({ title, children, filter, refresh, busy }: {
  title: string; children: ReactNode; filter: ReactNode; refresh: () => void; busy: boolean;
}) {
  return <section className="page-wrap workspace-page fe05-page">
    <div className="eyebrow">HÀNH KHÁCH · LỊCH SỬ</div>
    <div className="fe05-heading"><h1>{title}</h1>
      <button type="button" className="button button-primary" disabled={busy} onClick={refresh}>Làm mới</button>
    </div>
    {filter}{children}
  </section>;
}

function OrdersHistory() {
  const userId = useSessionStore((state) => state.user?.userId);
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState('');
  const { page, setPage, filters, apply } = useHistoryFilters();
  const orders = useQuery({ queryKey: ['fe05', userId, 'orders', page, filters],
    queryFn: ({ signal }) => bookingApi.listOrders(page, filters, signal), enabled: Boolean(userId), staleTime: 0 });
  const cancel = useMutation({
    mutationFn: ({ order }: { order: OrderHistoryItem; actor: string | undefined }) => bookingApi.cancelOrder(order.id, order.version),
    retry: false,
    onMutate: () => setNotice(''),
    onSuccess: () => setNotice('Đã hủy đơn hàng.'),
    onError: (error: { status?: number; code?: string }) => {
      if (error.status === 409) {
        setNotice('Đơn đã thay đổi hoặc không còn đủ điều kiện hủy. Vui lòng kiểm tra trạng thái mới nhất.');
      } else if (error.status === 401 || error.status === 403) {
        setNotice('Bạn không có quyền hủy đơn này hoặc phiên đăng nhập đã hết hạn.');
      } else {
        setNotice('Chưa xác nhận được kết quả hủy. Vui lòng làm mới danh sách trước khi thử lại.');
      }
    },
    onSettled: async (_data, _error, variables) => {
      await queryClient.invalidateQueries({ queryKey: ['fe05', variables.actor, 'orders'] });
      await queryClient.invalidateQueries({ queryKey: ['orders', 'consents'] });
    },
  });
  return <HistoryFrame title="Lịch sử đơn hàng" busy={orders.isFetching} refresh={() => { void orders.refetch(); }} filter={<HistoryFilter apply={apply} />}>
    {notice && <p role={cancel.isError ? 'alert' : 'status'}>{notice}</p>}
    {orders.isPending ? <ResourceState status="loading" title="Đang tải đơn hàng" />
      : orders.isError ? <LoadError error={orders.error} retry={() => { void orders.refetch(); }} />
      : !orders.data.items.length ? <ResourceState status="empty" title="Chưa có đơn hàng trong khoảng ngày đã chọn" />
      : <div className="fe05-table-scroll"><table className="fe05-table"><caption>Đơn đặt vé của bạn</caption>
        <thead><tr><th scope="col">Mã đơn</th><th scope="col">Loại vé</th><th scope="col">Số tiền</th><th scope="col">Trạng thái</th><th scope="col">Ngày tạo (UTC+7)</th><th scope="col">Lịch sử điều chỉnh</th></tr></thead>
        <tbody>{orders.data.items.map((order) => <tr key={order.id}>
          <th scope="row">{order.code}</th><td>{productLabel(order.productType)}</td><td>{money(order.totalMinor, order.currency)}</td>
          <td><StatusBadge value={order.status} /></td><td>{dateTime(order.createdAt)}</td><td>
            <OrderDetails order={order} />
            {order.canCancel === true && <div className="fe05-actions">
              <button type="button" className="button button-primary" disabled={cancel.isPending}
                onClick={() => {
                  if (window.confirm(`Bạn muốn hủy đơn ${order.code}?`)) cancel.mutate({ order, actor: userId });
                }}>
                {cancel.isPending && cancel.variables?.order.id === order.id ? 'Đang hủy…' : 'Hủy đơn'}
              </button>
            </div>}
          </td>
        </tr>)}</tbody>
      </table></div>}
    {orders.isSuccess && <Pager page={orders.data.page} pageSize={orders.data.pageSize} total={orders.data.total} onChange={setPage} busy={orders.isFetching} />}
  </HistoryFrame>;
}

function PaymentDetails({ payment }: { payment: PaymentHistoryItem }) {
  return <details><summary>Chi tiết giao dịch {payment.code}</summary>
    <p>Phiên bản đơn: {payment.orderVersion ?? '—'}</p>
    <h3>Lịch sử hoàn tiền</h3>
    {payment.refunds.length ? <ul>{payment.refunds.map((refund) => <li key={refund.id}>
      {money(refund.amountMinor, payment.currency)} · <StatusBadge value={refund.status} />
    </li>)}</ul> : <p>Chưa có giao dịch hoàn tiền.</p>}
    <p>Khoản hoàn đang chờ không được coi là đã hoàn. Số tiền giao dịch gốc được giữ nguyên.</p>
  </details>;
}

function PaymentsHistory() {
  const userId = useSessionStore((state) => state.user?.userId);
  const { page, setPage, filters, apply } = useHistoryFilters();
  const [notice, setNotice] = useState('');
  const payments = useQuery({ queryKey: ['fe05', userId, 'payments', page, filters],
    queryFn: ({ signal }) => paymentApi.listPayments(page, filters, signal), enabled: Boolean(userId), staleTime: 0 });
  // Preserve the existing retry action. The backend decides whether another attempt is allowed.
  const retry = useMutation({ mutationFn: (id: string) => paymentApi.retryPayment(id),
    onSuccess: (result) => { setNotice(`Đã khởi tạo lần thanh toán ${result.attemptNumber ?? ''}/3.`); void payments.refetch(); },
    onError: (error) => setNotice(errorMessage(error)),
  });
  return <HistoryFrame title="Lịch sử thanh toán" busy={payments.isFetching} refresh={() => { void payments.refetch(); }} filter={<HistoryFilter apply={apply} />}>
    {notice && <p role="status">{notice}</p>}
    <p>Trạng thái và thời điểm thu tiền lấy từ hệ thống. Giao dịch đang chờ hoặc chưa xác định chưa được coi là thu thành công.</p>
    {payments.isPending ? <ResourceState status="loading" title="Đang tải thanh toán" />
      : payments.isError ? <LoadError error={payments.error} retry={() => { void payments.refetch(); }} />
      : !payments.data.items.length ? <ResourceState status="empty" title="Chưa có thanh toán trong khoảng ngày đã chọn" />
      : <div className="fe05-table-scroll"><table className="fe05-table"><caption>Các giao dịch thanh toán của bạn</caption>
        <thead><tr><th scope="col">Mã giao dịch</th><th scope="col">Số tiền giao dịch</th><th scope="col">Trạng thái</th><th scope="col">Đối soát</th><th scope="col">Bắt đầu (UTC+7)</th><th scope="col">Thu thành công lúc (UTC+7)</th><th scope="col">Chi tiết</th></tr></thead>
        <tbody>{payments.data.items.map((payment) => <tr key={payment.id}>
          <th scope="row">{payment.code}</th><td>{money(payment.amountMinor, payment.currency)}</td>
          <td><StatusBadge value={payment.status} /></td><td><StatusBadge value={payment.reconciliationStatus} /></td>
          <td>{dateTime(payment.initiatedAt)}</td><td>{dateTime(payment.succeededAt)}</td>
          <td><PaymentDetails payment={payment} />
            {['FAILED', 'EXPIRED'].includes(normalizeStatus(payment.status)) && <button type="button" className="button button-secondary" disabled={retry.isPending} onClick={() => { setNotice(''); retry.mutate(payment.id); }}>Thử thanh toán lại</button>}
          </td>
        </tr>)}</tbody>
      </table></div>}
    {payments.isSuccess && <Pager page={payments.data.page} pageSize={payments.data.pageSize} total={payments.data.total} onChange={setPage} busy={payments.isFetching} />}
  </HistoryFrame>;
}

export function HistoryWorkspace({ mode }: { mode: 'orders' | 'payments' }) {
  return mode === 'orders' ? <OrdersHistory /> : <PaymentsHistory />;
}
