import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Descriptions, Divider, Input, Select, Space, Switch, Table, Tag, message } from 'antd';
import { bookingApi, metroApi, paymentApi, profileApi, ticketChangeApi } from '../../api/endpoints';
import { useSessionStore } from '../../app/session-store';
import { formatUtc7, parseApiFieldErrors, validateEvidenceFiles, type FieldErrorMap } from '../auth/authProblem';
import { ResourceState } from '../../shared/ui/ResourceState';

const formatVnd = (minor?: number | null) =>
  typeof minor === 'number' ? `${minor.toLocaleString('vi-VN')} ₫` : '—';

const statusColor = (status?: string | null) => {
  const s = (status ?? '').toUpperCase();
  if (['ACTIVE', 'VERIFIED', 'ISSUED', 'SUCCEEDED', 'COMPLETED', 'ACCEPTED', 'ALLOW', 'NORMAL'].includes(s)) return 'green';
  if (['PENDING', 'PENDING_PAYMENT', 'NEEDS_INFO', 'REQUESTED', 'DRAFT', 'DEGRADED'].includes(s)) return 'gold';
  if (['IN_USE', 'PROCESSING', 'PARTIALLY_REFUNDED'].includes(s)) return 'blue';
  if (['REJECTED', 'FAILED', 'REVOKED', 'DENY', 'DISRUPTED', 'DECLINED'].includes(s)) return 'red';
  return 'default';
};

/** Home Floating Journey Planner matching the original Vietnam Metro Figma Make card, aligned to Backend APIs. */
export function HomeJourneyPlannerCard() {
  const navigate = useNavigate();
  const stationsRes = useQuery({ queryKey: ['stations'], queryFn: () => metroApi.stations() });
  const stations = stationsRes.data?.stations ?? [];
  const [originId, setOriginId] = useState('');
  const [destId, setDestId] = useState('');
  const [travelDate, setTravelDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [productCode, setProductCode] = useState('SINGLE_TRIP');
  const [eligibilityGroup, setEligibilityGroup] = useState('ORDINARY');

  const swap = () => {
    setOriginId(destId);
    setDestId(originId);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const qs = new URLSearchParams();
    if (originId) qs.set('origin', originId);
    if (destId) qs.set('destination', destId);
    if (travelDate) qs.set('date', travelDate);
    qs.set('product', productCode);
    qs.set('group', eligibilityGroup);
    navigate(`/journeys?${qs.toString()}`);
  };

  return (
    <form className="vm-home-planner" onSubmit={handleSubmit} aria-label="Lập kế hoạch hành trình">
      <div className="vm-home-planner-head">
        <div className="vm-planner-title-group">
          <span className="vm-planner-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18H13a3 3 0 0 0 3-3V8.5" /></svg>
          </span>
          <div>
            <span className="eyebrow">LẬP KẾ HOẠCH</span>
            <h2>Hành trình của bạn</h2>
          </div>
        </div>
        <span className="vm-live-pill">DỮ LIỆU TRỰC TUYẾN</span>
      </div>

      <div className="vm-planner-sync">
        {stationsRes.isLoading
          ? 'Đang đồng bộ dữ liệu Metro…'
          : stations.length > 0
            ? `Đã đồng bộ ${stations.length} nhà ga Metro · Gợi ý chuyến — không giữ chỗ (holdsCapacity: false)`
            : 'Chọn ga đi, ga đến và loại vé để tra cứu lộ trình & giá vé tham khảo.'}
      </div>

      <div className="vm-planner-grid">
        <label>
          <span>Ga đi</span>
          <div className="vm-select-with-dot">
            <i className="vm-dot vm-dot-origin" aria-hidden="true" />
            <select value={originId} onChange={(e) => setOriginId(e.target.value)}>
              <option value="">Chọn ga đi</option>
              {stations.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </select>
          </div>
        </label>

        <button type="button" className="vm-swap-btn" onClick={swap} aria-label="Đổi chiều ga đi và ga đến">⇅</button>

        <label>
          <span>Ga đến</span>
          <div className="vm-select-with-dot">
            <i className="vm-dot vm-dot-dest" aria-hidden="true" />
            <select value={destId} onChange={(e) => setDestId(e.target.value)}>
              <option value="">Chọn ga đến</option>
              {stations.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </select>
          </div>
        </label>

        <label>
          <span>Ngày đi</span>
          <input type="date" value={travelDate} onChange={(e) => setTravelDate(e.target.value)} />
        </label>

        <label>
          <span>Loại vé</span>
          <select value={productCode} onChange={(e) => setProductCode(e.target.value)}>
            <option value="SINGLE_TRIP">Vé lượt</option>
            <option value="DAY">Vé ngày</option>
            <option value="WEEK">Vé tuần</option>
            <option value="MONTH">Vé tháng</option>
          </select>
        </label>

        <label>
          <span>Ưu tiên</span>
          <select value={eligibilityGroup} onChange={(e) => setEligibilityGroup(e.target.value)}>
            <option value="ORDINARY">Phổ thông</option>
            <option value="STUDENT">HSSV −10%</option>
            <option value="ELDERLY">NCT −20%</option>
            <option value="CHILD_UNDER_6">Trẻ &lt;6 (0₫)</option>
          </select>
        </label>

        <button type="submit" className="vm-planner-submit">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <span>Tìm hành trình</span>
        </button>
      </div>
    </form>
  );
}

/** /app/bookings — Booking draft, confirm price, free child issue & MoMo payment checkout. */
export function BookingsWorkspace() {
  const stationsRes = useQuery({ queryKey: ['stations'], queryFn: () => metroApi.stations() });
  const stations = stationsRes.data?.stations ?? [];
  const [ticketProductId, setTicketProductId] = useState(import.meta.env.VITE_PRODUCT_ID_SINGLE || '');
  const [originStationId, setOriginStationId] = useState('');
  const [destinationStationId, setDestinationStationId] = useState('');
  const [serviceDate, setServiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [eligibilityGroup, setEligibilityGroup] = useState('ORDINARY');
  const [purchaseForOther, setPurchaseForOther] = useState(false);
  const [beneficiaryEmail, setBeneficiaryEmail] = useState('');
  const [order, setOrder] = useState<Awaited<ReturnType<typeof bookingApi.createOrder>> | null>(null);
  const [payment, setPayment] = useState<Awaited<ReturnType<typeof paymentApi.createPayment>> | null>(null);

  const createMut = useMutation({
    mutationFn: () =>
      bookingApi.createOrder({
        ticketProductId: ticketProductId.trim(),
        serviceDate: serviceDate || undefined,
        originStationId: originStationId || undefined,
        destinationStationId: destinationStationId || undefined,
        eligibilityGroup,
        purchaseForOther,
        beneficiaryEmail: purchaseForOther ? beneficiaryEmail.trim() : undefined,
      }, stationsRes.data?.operatorCode),
    onSuccess: (res) => {
      setOrder(res);
      setPayment(null);
      message.success(`Đã tạo đơn nháp ${res.orderCode || res.id}`);
    },
    onError: (err: Error) => message.error(err.message),
  });

  const confirmMut = useMutation({
    mutationFn: () => bookingApi.confirmOrder(order!.id, order!.orderVersion ?? 1, order!.totalMinor),
    onSuccess: (res) => {
      setOrder(res);
      message.success('Đã xác nhận giá. Sẵn sàng thanh toán MoMo.');
    },
    onError: (err: Error) => message.error(err.message),
  });

  const payMut = useMutation({
    mutationFn: () => paymentApi.createPayment(order!.id, order!.orderVersion),
    onSuccess: (res) => {
      setPayment(res);
      message.success(`Đã khởi tạo thanh toán MoMo ${res.paymentCode || res.id}`);
    },
    onError: (err: Error) => message.error(err.message),
  });

  const freeMut = useMutation({
    mutationFn: () => bookingApi.issueFreeChild(order!.id, order!.orderVersion ?? 1),
    onSuccess: (res) => {
      setOrder((prev) => prev ? { ...prev, status: res.status, orderVersion: res.orderVersion } : prev);
      message.success('Đã cấp vé miễn phí trẻ em dưới 6 tuổi.');
    },
    onError: (err: Error) => message.error(err.message),
  });

  const cancelMut = useMutation({
    mutationFn: () => bookingApi.cancelOrder(order!.id, order!.orderVersion),
    onSuccess: (res) => {
      setOrder(res);
      message.info('Đã hủy đơn hàng chưa thanh toán.');
    },
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">HÀNH KHÁCH · ĐẶT VÉ &amp; THANH TOÁN</div>
      <h1>Đơn hàng &amp; Đặt vé Metro</h1>
      <div className="vm-two-col">
        <Card title="1. Tạo đơn nháp (POST /api/v1/orders)">
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <label className="vm-field">
              <span>Mã sản phẩm vé (ticketProductId — UUID)</span>
              <Input value={ticketProductId} onChange={(e) => setTicketProductId(e.target.value)} placeholder="UUID sản phẩm vé lượt / ngày / tuần / tháng" />
            </label>
            <div className="vm-two-col-tight">
              <label className="vm-field">
                <span>Ga đi (Vé lượt)</span>
                <Select allowClear value={originStationId || undefined} onChange={(v) => setOriginStationId(v || '')}
                  options={stations.map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))} placeholder="Chọn ga đi" />
              </label>
              <label className="vm-field">
                <span>Ga đến (Vé lượt)</span>
                <Select allowClear value={destinationStationId || undefined} onChange={(v) => setDestinationStationId(v || '')}
                  options={stations.map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))} placeholder="Chọn ga đến" />
              </label>
            </div>
            <div className="vm-two-col-tight">
              <label className="vm-field">
                <span>Ngày đi (UTC+7, hôm nay .. +7 ngày)</span>
                <Input type="date" value={serviceDate} onChange={(e) => setServiceDate(e.target.value)} />
              </label>
              <label className="vm-field">
                <span>Đối tượng ưu tiên</span>
                <Select value={eligibilityGroup} onChange={setEligibilityGroup} options={[
                  { value: 'ORDINARY', label: 'Phổ thông (ORDINARY)' },
                  { value: 'STUDENT', label: 'Học sinh - Sinh viên −10%' },
                  { value: 'ELDERLY', label: 'Người cao tuổi −20%' },
                  { value: 'CHILD_UNDER_6', label: 'Trẻ < 6 tuổi (Miễn phí)' },
                ]} />
              </label>
            </div>
            <label className="vm-checkbox">
              <input type="checkbox" checked={purchaseForOther} onChange={(e) => setPurchaseForOther(e.target.checked)} />
              <span>Mua hộ hành khách khác (yêu cầu đồng ý tại mục Đồng ý mua vé)</span>
            </label>
            {purchaseForOther && (
              <Input value={beneficiaryEmail} onChange={(e) => setBeneficiaryEmail(e.target.value)} placeholder="Email người thụ hưởng" />
            )}
            <Alert type="info" showIcon message="Gợi ý chuyến — không giữ chỗ" description="Vé Metro không đặt trước ghế ngồi và không đảm bảo chỗ trên một chuyến cố định." />
            <Button type="primary" loading={createMut.isPending} disabled={!ticketProductId.trim()} onClick={() => createMut.mutate()}>
              Tạo đơn nháp
            </Button>
          </Space>
        </Card>

        <Card title="2. Xác nhận giá &amp; Thanh toán MoMo">
          {!order ? (
            <ResourceState status="empty" title="Chưa có đơn đang xử lý" description="Tạo đơn nháp ở cột bên trái để xác nhận giá và thanh toán qua MoMo Sandbox." />
          ) : (
            <Space direction="vertical" size="middle" style={{ width: '100%' }}>
              <Descriptions bordered size="small" column={1}>
                <Descriptions.Item label="Mã đơn">{order.orderCode || order.id} (v{order.orderVersion ?? 1})</Descriptions.Item>
                <Descriptions.Item label="Trạng thái"><Tag color={statusColor(order.status)}>{order.status}</Tag></Descriptions.Item>
                <Descriptions.Item label="Nhóm áp dụng">{order.appliedEligibilityGroup || order.requestedEligibilityGroup}</Descriptions.Item>
                <Descriptions.Item label="Tổng tiền"><strong>{formatVnd(order.totalMinor)}</strong></Descriptions.Item>
                {order.consentStatus && <Descriptions.Item label="Đồng ý mua hộ"><Tag color={statusColor(order.consentStatus)}>{order.consentStatus}</Tag></Descriptions.Item>}
              </Descriptions>
              {order.fallbackToOrdinary && (
                <Alert type="warning" showIcon message="Áp dụng giá phổ thông" description="Hồ sơ ưu tiên chưa ở trạng thái VERIFIED nên hệ thống áp dụng mức giá phổ thông." />
              )}
              <Space wrap>
                <Button type="primary" loading={confirmMut.isPending} onClick={() => confirmMut.mutate()}>Xác nhận giá</Button>
                {order.isFreeChild ? (
                  <Button type="primary" loading={freeMut.isPending} onClick={() => freeMut.mutate()}>Cấp vé miễn phí Trẻ &lt;6</Button>
                ) : (
                  <Button loading={payMut.isPending} onClick={() => payMut.mutate()} style={{ background: '#a50064', color: '#fff', borderColor: '#a50064' }}>
                    Thanh toán MoMo
                  </Button>
                )}
                <Button danger loading={cancelMut.isPending} onClick={() => cancelMut.mutate()}>Hủy đơn</Button>
              </Space>
              {payment && (
                <Alert type={payment.status === 'Succeeded' ? 'success' : 'info'} showIcon
                  message={`Giao dịch ${payment.paymentCode || payment.id} · ${payment.status} (Lần ${payment.attemptNumber ?? 1}/3)`}
                  description={payment.checkoutUrl ? <a href={payment.checkoutUrl} target="_blank" rel="noreferrer">Mở cổng thanh toán MoMo →</a> : 'Đang chờ xác nhận từ MoMo Sandbox (tối đa 5 phút).'}
                />
              )}
            </Space>
          )}
        </Card>
      </div>
    </section>
  );
}

/** /app/consents — Buy-for-other Consent Inbox. */
export function ConsentsWorkspace() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['orders', 'consents'], queryFn: () => bookingApi.listConsents() });
  const actMut = useMutation({
    mutationFn: ({ orderId, orderVersion, consentId, decision }: { orderId: string; orderVersion: number; consentId: string; decision: 'ACCEPT' | 'DECLINE' | 'WITHDRAW' }) =>
      bookingApi.respondConsent(orderId, orderVersion, consentId, decision),
    onSuccess: () => {
      message.success('Đã cập nhật trạng thái đồng ý.');
      void qc.invalidateQueries({ queryKey: ['orders', 'consents'] });
    },
    onError: (err: Error) => message.error(err.message),
  });

  const rows = q.data?.items ?? [];

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">HÀNH KHÁCH · MUA HỘ VÉ</div>
      <h1>Lời mời nhận vé (Consent Inbox)</h1>
      {q.isLoading ? <ResourceState status="loading" title="Đang tải lời mời..." /> :
        q.isError ? <ResourceState status="error" title="Không tải được danh sách" description={(q.error as Error).message} /> :
        rows.length === 0 ? <ResourceState status="empty" title="Chưa có lời mời nhận vé" description="Khi có người mua vé hộ cho bạn, lời mời sẽ hiển thị tại đây để bạn Đồng ý hoặc Từ chối." /> : (
          <Table rowKey="id" dataSource={rows} pagination={false} columns={[
            { title: 'Mã đơn', render: (_, r) => r.orderCode || r.id },
            { title: 'Người mua', dataIndex: 'buyerName', render: (v) => v || '—' },
            { title: 'Tổng tiền', dataIndex: 'totalMinor', render: formatVnd },
            { title: 'Trạng thái', render: (_, r) => <Tag color={statusColor(r.consentStatus || r.status)}>{r.consentStatus || r.status}</Tag> },
            {
              title: 'Thao tác',
              render: (_, r) => r.consentId ? (
                <Space>
                  <Button size="small" type="primary" onClick={() => actMut.mutate({ orderId: r.id, orderVersion: r.orderVersion ?? 1, consentId: r.consentId!, decision: 'ACCEPT' })}>Đồng ý</Button>
                  <Button size="small" danger onClick={() => actMut.mutate({ orderId: r.id, orderVersion: r.orderVersion ?? 1, consentId: r.consentId!, decision: 'DECLINE' })}>Từ chối</Button>
                  <Button size="small" onClick={() => actMut.mutate({ orderId: r.id, orderVersion: r.orderVersion ?? 1, consentId: r.consentId!, decision: 'WITHDRAW' })}>Thu hồi</Button>
                </Space>
              ) : null,
            },
          ]} />
        )}
    </section>
  );
}

/** /app/orders & /app/payments — Order & Payment history with MoMo Retry. */
export function HistoryWorkspace({ mode }: { mode: 'orders' | 'payments' }) {
  const ordersQ = useQuery({ queryKey: ['orders', 'history'], queryFn: () => bookingApi.listOrders(), enabled: mode === 'orders' });
  const paymentsQ = useQuery({ queryKey: ['payments', 'history'], queryFn: () => paymentApi.listPayments(), enabled: mode === 'payments' });
  const retryMut = useMutation({
    mutationFn: (id: string) => paymentApi.retryPayment(id),
    onSuccess: (res) => message.success(`Đã khởi tạo lần thanh toán ${res.attemptNumber ?? ''}/3`),
    onError: (err: Error) => message.error(err.message),
  });

  if (mode === 'orders') {
    return (
      <section className="page-wrap workspace-page">
        <div className="eyebrow">HÀNH KHÁCH · LỊCH SỬ</div>
        <h1>Lịch sử đơn hàng</h1>
        {ordersQ.isLoading ? <ResourceState status="loading" title="Đang tải đơn hàng..." /> :
          ordersQ.isError ? <ResourceState status="error" title="Không tải được đơn hàng" description={(ordersQ.error as Error).message} /> :
          (ordersQ.data?.items?.length ?? 0) === 0 ? <ResourceState status="empty" title="Chưa có đơn hàng nào" description="Các đơn đặt vé của bạn trong 30 ngày gần nhất sẽ hiển thị tại đây." /> : (
            <Table rowKey="id" dataSource={ordersQ.data?.items} columns={[
              { title: 'Mã đơn', render: (_, r) => r.orderCode || r.code || r.id },
              { title: 'Loại vé', dataIndex: 'productType' },
              { title: 'Số tiền', dataIndex: 'totalMinor', render: formatVnd },
              { title: 'Trạng thái', dataIndex: 'status', render: (v) => <Tag color={statusColor(v)}>{v}</Tag> },
              { title: 'Ngày tạo', dataIndex: 'createdAt' },
            ]} />
          )}
      </section>
    );
  }

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">HÀNH KHÁCH · LỊCH SỬ</div>
      <h1>Lịch sử thanh toán MoMo</h1>
      {paymentsQ.isLoading ? <ResourceState status="loading" title="Đang tải giao dịch..." /> :
        paymentsQ.isError ? <ResourceState status="error" title="Không tải được lịch sử thanh toán" description={(paymentsQ.error as Error).message} /> :
        (paymentsQ.data?.items?.length ?? 0) === 0 ? <ResourceState status="empty" title="Chưa có giao dịch thanh toán" description="Giao dịch MoMo và trạng thái đối soát sẽ hiển thị tại đây." /> : (
          <Table rowKey="id" dataSource={paymentsQ.data?.items} columns={[
            { title: 'Mã GD', render: (_, r) => r.paymentCode || r.id },
            { title: 'Số tiền', dataIndex: 'amountMinor', render: formatVnd },
            { title: 'Trạng thái', dataIndex: 'status', render: (v) => <Tag color={statusColor(v)}>{v}</Tag> },
            { title: 'Đối soát', dataIndex: 'reconciliationStatus' },
            {
              title: 'Thao tác',
              render: (_, r) => ['Failed', 'Expired'].includes(r.status) ? (
                <Button size="small" loading={retryMut.isPending} onClick={() => retryMut.mutate(r.id)}>Thử lại (≤3 lần)</Button>
              ) : null,
            },
          ]} />
        )}
    </section>
  );
}

/** /app/refunds — Submit & inspect refund requests. */
export function RefundsWorkspace() {
  const [paymentId, setPaymentId] = useState('');
  const [ticketId, setTicketId] = useState('');
  const [reasonType, setReasonType] = useState('SERVICE_DISRUPTION');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [lookupId, setLookupId] = useState('');
  const [found, setFound] = useState<Awaited<ReturnType<typeof paymentApi.getRefund>> | null>(null);

  const createMut = useMutation({
    mutationFn: () => paymentApi.createRefund({
      paymentId: paymentId.trim(),
      ticketId: ticketId.trim(),
      reasonType,
      requestedAmountMinor: Number(amount),
      reason: reason.trim() || undefined,
    }),
    onSuccess: (res) => { setFound(res); message.success(`Đã gửi yêu cầu hoàn tiền ${res.requestCode || res.id}`); },
    onError: (err: Error) => message.error(err.message),
  });

  const getMut = useMutation({
    mutationFn: () => paymentApi.getRefund(lookupId.trim()),
    onSuccess: setFound,
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">HÀNH KHÁCH · HOÀN TIỀN</div>
      <h1>Yêu cầu hoàn tiền</h1>
      <div className="vm-two-col">
        <Card title="Gửi yêu cầu hoàn tiền (POST /api/v1/refunds)">
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Input value={paymentId} onChange={(e) => setPaymentId(e.target.value)} placeholder="Payment ID (giao dịch SUCCEEDED / PARTIALLY_REFUNDED)" />
            <Input value={ticketId} onChange={(e) => setTicketId(e.target.value)} placeholder="Ticket ID (tối đa 1 yêu cầu đang mở/vé)" />
            <Select value={reasonType} onChange={setReasonType} style={{ width: '100%' }} options={[
              { value: 'SERVICE_DISRUPTION', label: 'Sự cố vận hành (SERVICE_DISRUPTION)' },
              { value: 'SYSTEM_ERROR', label: 'Lỗi hệ thống (SYSTEM_ERROR)' },
              { value: 'OVERPAYMENT', label: 'Thu thừa (OVERPAYMENT)' },
              { value: 'OTHER', label: 'Lý do khác (OTHER)' },
            ]} />
            <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Số tiền hoàn (VND)" />
            <Input.TextArea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ghi chú lý do (tuỳ chọn)" rows={2} />
            <Button type="primary" loading={createMut.isPending} onClick={() => createMut.mutate()}>Gửi yêu cầu hoàn tiền</Button>
          </Space>
        </Card>
        <Card title="Tra cứu trạng thái yêu cầu hoàn tiền">
          <Space.Compact style={{ width: '100%', marginBottom: 16 }}>
            <Input value={lookupId} onChange={(e) => setLookupId(e.target.value)} placeholder="Nhập Refund Request ID" />
            <Button loading={getMut.isPending} onClick={() => getMut.mutate()}>Tra cứu</Button>
          </Space.Compact>
          {found && (
            <Descriptions bordered size="small" column={1}>
              <Descriptions.Item label="Mã yêu cầu">{found.requestCode || found.id}</Descriptions.Item>
              <Descriptions.Item label="Trạng thái"><Tag color={statusColor(found.status)}>{found.status}</Tag></Descriptions.Item>
              <Descriptions.Item label="Số tiền yêu cầu">{formatVnd(found.requestedAmountMinor)}</Descriptions.Item>
              <Descriptions.Item label="Số tiền duyệt">{formatVnd(found.approvedAmountMinor)}</Descriptions.Item>
            </Descriptions>
          )}
        </Card>
      </div>
    </section>
  );
}

/** /app/ticket-changes — Disruption ticket exchange request. */
export function TicketChangesWorkspace() {
  const [ticketId, setTicketId] = useState('');
  const [requestedServiceDate, setRequestedServiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reasonType, setReasonType] = useState('SERVICE_DISRUPTION');
  const [result, setResult] = useState<Awaited<ReturnType<typeof ticketChangeApi.create>> | null>(null);

  const mut = useMutation({
    mutationFn: () => ticketChangeApi.create(ticketId.trim(), { requestedServiceDate, reasonType }),
    onSuccess: (res) => { setResult(res); message.success(`Đã gửi yêu cầu đổi vé ${res.requestCode || res.id}`); },
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">HÀNH KHÁCH · ĐỔI VÉ SỰ CỐ</div>
      <h1>Yêu cầu đổi vé (Tối đa 1 lần / vé chưa sử dụng)</h1>
      <Card style={{ maxWidth: 640 }}>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Input value={ticketId} onChange={(e) => setTicketId(e.target.value)} placeholder="Ticket ID (trạng thái ISSUED / ACTIVE, chưa quét cổng)" />
          <Input type="date" value={requestedServiceDate} onChange={(e) => setRequestedServiceDate(e.target.value)} />
          <Select value={reasonType} onChange={setReasonType} style={{ width: '100%' }} options={[
            { value: 'SERVICE_DISRUPTION', label: 'Sự cố vận hành (SERVICE_DISRUPTION)' },
            { value: 'SYSTEM_ERROR', label: 'Lỗi hệ thống (SYSTEM_ERROR)' },
            { value: 'OTHER', label: 'Khác (OTHER)' },
          ]} />
          <Button type="primary" loading={mut.isPending} disabled={!ticketId.trim()} onClick={() => mut.mutate()}>
            Gửi yêu cầu đổi vé
          </Button>
          {result && (
            <Alert type="success" showIcon message={`Mã yêu cầu: ${result.requestCode || result.id} · ${result.status}`}
              description={`Ngày đề xuất: ${result.requestedServiceDate}. Nhân viên nhà ga/Admin sẽ duyệt và cấp mã QR mới.`} />
          )}
        </Space>
      </Card>
    </section>
  );
}

type ProfileField = 'fullName' | 'birthDate' | 'phoneNumber' | 'locale';
const PROFILE_FIELDS: readonly ProfileField[] = ['fullName', 'birthDate', 'phoneNumber', 'locale'];
const ELIG_STATUS: Record<string, string> = { PENDING: 'Đang chờ duyệt', NEEDS_INFO: 'Cần bổ sung minh chứng', VERIFIED: 'Đã xác minh', REJECTED: 'Bị từ chối', EXPIRED: 'Hết hiệu lực', REVOKED: 'Đã thu hồi' };
const ELIG_CAT: Record<string, string> = { STUDENT: 'Học sinh - Sinh viên (−10%)', ELDERLY: 'Người cao tuổi ≥ 60 tuổi (−20%)' };
const toEligItems = (data: unknown) => (Array.isArray(data) ? data : (data as { items?: import('../../api/types').EligibilityEvidenceItem[] } | undefined)?.items ?? []) as import('../../api/types').EligibilityEvidenceItem[];

/** /app/profile — UC05 Passenger profile (BE-04: read-only CCCD/Bank, identityFieldsLocked, field errors). */
export function ProfileWorkspace() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const sessionUser = useSessionStore((s) => s.user);
  const setSessionUser = useSessionStore((s) => s.setUser);
  const q = useQuery({ queryKey: ['me'], queryFn: () => profileApi.getMe() });
  const eligQ = useQuery({ queryKey: ['me', 'eligibility'], queryFn: () => profileApi.listMyEligibility() });
  const [draft, setDraft] = useState<Partial<{ fullName: string; birthDate: string; phoneNumber: string; locale: string; emailNotifications: boolean }>>({});
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap<ProfileField>>({});
  const [submitError, setSubmitError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  const saveMut = useMutation({
    mutationFn: (payload: { fullName: string; birthDate?: string; phoneNumber: string; locale: string; emailNotifications: boolean }) => profileApi.updateMe(payload),
    onSuccess: (updated) => {
      setDraft({}); setFieldErrors({}); setSubmitError(''); setSavedNotice('Đã cập nhật hồ sơ cá nhân thành công.');
      qc.setQueryData(['me'], updated);
      if (sessionUser) setSessionUser({ ...sessionUser, fullName: updated.fullName, profileStatus: updated.status });
      message.success('Đã cập nhật hồ sơ.');
    },
    onError: (err: unknown) => {
      const parsed = parseApiFieldErrors(err, PROFILE_FIELDS);
      setFieldErrors(parsed.fieldErrors); setSubmitError(parsed.summary); setSavedNotice('');
    },
  });

  if (q.isLoading) return <ResourceState status="loading" title="Đang tải hồ sơ cá nhân..." />;
  if (q.isError) return <section className="page-wrap workspace-page"><ResourceState status="error" title="Không tải được hồ sơ" description={(q.error as Error).message} /><Button style={{ marginTop: 'var(--space-3)' }} onClick={() => void q.refetch()}>Thử lại</Button></section>;
  if (!q.data) return <ResourceState status="empty" title="Chưa có dữ liệu hồ sơ" description="Hồ sơ cá nhân chưa sẵn sàng." />;

  const p = q.data;
  const locked = Boolean(p.identityFieldsLocked);
  const values = {
    fullName: draft.fullName ?? p.fullName,
    birthDate: draft.birthDate ?? (p.birthDate ?? ''),
    phoneNumber: draft.phoneNumber ?? (p.phoneNumber ?? ''),
    locale: draft.locale ?? (p.locale || 'vi-VN'),
    emailNotifications: draft.emailNotifications ?? Boolean(p.emailNotifications),
  };
  const localeOptions = [{ value: 'vi-VN', label: 'Tiếng Việt (vi-VN)' }, { value: 'en-US', label: 'English (en-US)' },
    ...(values.locale && !['vi-VN', 'en-US'].includes(values.locale) ? [{ value: values.locale, label: values.locale }] : [])];

  const handleSave = (event: FormEvent) => {
    event.preventDefault(); setSubmitError(''); setSavedNotice('');
    const errs: FieldErrorMap<ProfileField> = {};
    const name = values.fullName.trim();
    const phone = values.phoneNumber.trim();
    if (!locked && (!name || name.length > 200)) errs.fullName = 'Họ và tên phải từ 1 đến 200 ký tự.';
    if (!locked && values.birthDate && values.birthDate >= new Date().toISOString().slice(0, 10)) errs.birthDate = 'Ngày sinh phải trước ngày hôm nay.';
    if (phone && !/^\+?[0-9]{9,15}$/.test(phone)) errs.phoneNumber = 'Số điện thoại phải gồm 9–15 chữ số (có thể bắt đầu bằng +).';
    if (!values.locale.trim() || values.locale.length > 20) errs.locale = 'Ngôn ngữ không hợp lệ.';
    if (Object.keys(errs).length > 0) { setFieldErrors(errs); setSubmitError('Vui lòng kiểm tra lại các trường được đánh dấu.'); return; }
    setFieldErrors({});
    saveMut.mutate({
      fullName: locked ? p.fullName : name, birthDate: locked ? (p.birthDate ?? undefined) : (values.birthDate || undefined),
      phoneNumber: phone, locale: values.locale.trim(), emailNotifications: values.emailNotifications,
    });
  };

  const bankSummary = p.bankAccountLast4 ? `${p.bankCode || ''} ••••${p.bankAccountLast4}${p.bankHolderName ? ` (${p.bankHolderName})` : ''}`.trim() : 'Chưa cập nhật';
  const eligItems = toEligItems(eligQ.data);
  const activeElig = eligItems.find((e) => e.status === 'VERIFIED') ?? eligItems[0];
  const inputField = (id: ProfileField, label: string, props: { type?: string; disabled?: boolean; placeholder?: string } = {}) => (
    <div className="fe-form-field">
      <label className="fe-form-label" htmlFor={`profile-${id}`}>{label}</label>
      <Input id={`profile-${id}`} {...props} value={values[id]} status={fieldErrors[id] ? 'error' : undefined} aria-invalid={Boolean(fieldErrors[id])}
        onChange={(e) => { setDraft((d) => ({ ...d, [id]: e.target.value })); setFieldErrors((f) => ({ ...f, [id]: undefined })); }} />
      {fieldErrors[id] && <span className="fe-field-error" role="alert">{fieldErrors[id]}</span>}
    </div>
  );

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">HÀNH KHÁCH · TÀI KHOẢN</div>
      <h1>Hồ sơ cá nhân</h1>
      <Card style={{ maxWidth: 680 }}>
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          {locked && <Alert type="warning" showIcon title="Trường định danh đang được khóa" description="Họ và tên cùng ngày sinh không thể tự chỉnh sửa sau khi đã xác minh định danh hoặc hồ sơ ưu đãi." />}
          <Descriptions bordered size="small" column={1}>
            <Descriptions.Item label="Email (chỉ đọc)">{p.email}</Descriptions.Item>
            <Descriptions.Item label="Trạng thái"><Tag color={statusColor(p.status)}>{p.status}</Tag></Descriptions.Item>
            <Descriptions.Item label="CCCD (chỉ đọc)">{p.citizenIdLast4 ? `••••••••${p.citizenIdLast4}` : 'Chưa cập nhật'}</Descriptions.Item>
            <Descriptions.Item label="Ngân hàng (chỉ đọc)">{bankSummary}</Descriptions.Item>
            <Descriptions.Item label="Trạng thái ưu đãi">
              <Space wrap size="small">
                {eligQ.isLoading ? <span>Đang kiểm tra...</span> : eligQ.isError ? <span>Không tải được</span>
                  : activeElig ? <><Tag color={statusColor(activeElig.status)}>{ELIG_STATUS[activeElig.status] ?? activeElig.status}</Tag><span>{ELIG_CAT[activeElig.category] ?? activeElig.category}{activeElig.validTo ? ` · đến ${activeElig.validTo}` : ''}</span></>
                  : <Tag>Chưa đăng ký ưu đãi</Tag>}
                <Button type="link" size="small" style={{ padding: 0 }} onClick={() => navigate('/app/eligibility')}>Quản lý ưu đãi</Button>
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label="Cập nhật gần nhất">{formatUtc7(p.updatedAt)}</Descriptions.Item>
          </Descriptions>
          <Divider />
          <form onSubmit={handleSave} noValidate>
            <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
              {inputField('fullName', 'Họ và tên', { disabled: locked })}
              {inputField('birthDate', 'Ngày sinh', { type: 'date', disabled: locked })}
              {inputField('phoneNumber', 'Số điện thoại', { placeholder: '+84901234567' })}
              <div className="fe-form-field">
                <label className="fe-form-label" htmlFor="profile-locale">Ngôn ngữ</label>
                <Select id="profile-locale" value={values.locale} options={localeOptions} onChange={(val) => setDraft((d) => ({ ...d, locale: val }))} />
                {fieldErrors.locale && <span className="fe-field-error" role="alert">{fieldErrors.locale}</span>}
              </div>
              <Space align="center">
                <Switch id="profile-notify" checked={values.emailNotifications} onChange={(c) => setDraft((d) => ({ ...d, emailNotifications: c }))} />
                <label htmlFor="profile-notify">Nhận thông báo giao dịch và ưu đãi qua email</label>
              </Space>
              {submitError && <div className="fe-alert fe-alert-error" role="alert">{submitError}</div>}
              {savedNotice && <div className="fe-alert fe-alert-success" role="status">{savedNotice}</div>}
              <Button type="primary" htmlType="submit" loading={saveMut.isPending}>Lưu thay đổi</Button>
            </Space>
          </form>
        </Space>
      </Card>
    </section>
  );
}

type EligField = 'category' | 'validFrom' | 'validTo';
const ELIG_FIELDS: readonly EligField[] = ['category', 'validFrom', 'validTo'];

/** /app/eligibility — UC06 Concession verification (BE-04: create, 1–3 evidence upload/replace/download, decision audit). */
export function EligibilityWorkspace() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['me', 'eligibility'], queryFn: () => profileApi.listMyEligibility() });
  const [category, setCategory] = useState<'STUDENT' | 'ELDERLY'>('STUDENT');
  const [validFrom, setValidFrom] = useState('');
  const [validTo, setValidTo] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap<EligField>>({});
  const [createError, setCreateError] = useState('');
  const [actionMsg, setActionMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const createMut = useMutation({
    mutationFn: () => profileApi.createEligibility({ category, validFrom: validFrom || undefined, validTo: validTo || undefined }),
    onSuccess: () => {
      setFieldErrors({}); setCreateError(''); setValidFrom(''); setValidTo('');
      setActionMsg({ kind: 'success', text: 'Đã tạo yêu cầu xác minh ưu đãi. Vui lòng tải 1–3 tệp minh chứng bên dưới.' });
      void qc.invalidateQueries({ queryKey: ['me', 'eligibility'] });
    },
    onError: (err: unknown) => {
      const parsed = parseApiFieldErrors(err, ELIG_FIELDS);
      setFieldErrors(parsed.fieldErrors); setCreateError(parsed.summary);
    },
  });

  const handleCreate = (event: FormEvent) => {
    event.preventDefault(); setCreateError(''); setActionMsg(null);
    if (validFrom && validTo && validTo < validFrom) {
      setFieldErrors({ validTo: 'Ngày hết hiệu lực phải từ ngày bắt đầu trở đi.' });
      setCreateError('Vui lòng kiểm tra khoảng thời gian hiệu lực giấy tờ.'); return;
    }
    setFieldErrors({}); createMut.mutate();
  };

  const handleUpload = async (requestId: string, files: File[], activeCount: number, replaceId?: string) => {
    setActionMsg(null);
    const errText = validateEvidenceFiles(files, activeCount, Boolean(replaceId));
    if (errText) { setActionMsg({ kind: 'error', text: errText }); return; }
    setBusyId(requestId);
    try {
      await profileApi.uploadEvidence(requestId, files, replaceId);
      setActionMsg({ kind: 'success', text: replaceId ? 'Đã thay thế tệp minh chứng thành công.' : 'Đã tải minh chứng lên thành công.' });
      await qc.invalidateQueries({ queryKey: ['me', 'eligibility'] });
    } catch (err) {
      setActionMsg({ kind: 'error', text: parseApiFieldErrors(err, []).summary });
    } finally { setBusyId(null); }
  };

  const handleDownload = async (requestId: string, attachmentId: string, fileName: string) => {
    setActionMsg(null); setBusyId(attachmentId);
    try {
      const url = URL.createObjectURL(await profileApi.downloadEvidence(requestId, attachmentId));
      const a = document.createElement('a'); a.href = url; a.download = fileName; a.click(); URL.revokeObjectURL(url);
    } catch (err) {
      setActionMsg({ kind: 'error', text: parseApiFieldErrors(err, []).summary });
    } finally { setBusyId(null); }
  };

  const items = toEligItems(q.data);
  const current = items.find((e) => e.status === 'VERIFIED') ?? items[0];

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">HÀNH KHÁCH · THẺ ƯU TIÊN</div>
      <h1>Hồ sơ ưu tiên (HSSV −10% / Người cao tuổi −20%)</h1>
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        {!q.isLoading && !q.isError && current && (
          <Alert showIcon type={current.status === 'VERIFIED' ? 'success' : current.status === 'NEEDS_INFO' ? 'warning' : current.status === 'REJECTED' || current.status === 'EXPIRED' ? 'error' : 'info'}
            title={`Trạng thái ưu đãi hiện tại: ${ELIG_STATUS[current.status] ?? current.status} (${ELIG_CAT[current.category] ?? current.category})`}
            description={current.status === 'VERIFIED' ? `Hiệu lực: ${current.validFrom || '—'} → ${current.validTo || 'Không giới hạn'}. Ưu đãi sẽ tự động áp dụng khi tính giá vé đủ điều kiện.`
              : current.status === 'REJECTED' || current.status === 'EXPIRED' ? 'Bạn có thể tạo yêu cầu xác minh mới ở khung bên dưới; hồ sơ cũ và lịch sử duyệt vẫn được giữ để tra cứu.'
              : 'Hồ sơ đang trong quy trình xác minh. Kiểm tra mục minh chứng bên dưới nếu cần bổ sung.'} />
        )}
        <Card title="Gửi yêu cầu xác thực mới">
          <form onSubmit={handleCreate} noValidate>
            <Space wrap align="start">
              <div className="fe-form-field"><label className="fe-form-label" htmlFor="elig-category">Nhóm ưu đãi</label>
                <Select id="elig-category" value={category} onChange={setCategory} style={{ width: 280 }}
                  options={[{ value: 'STUDENT', label: ELIG_CAT.STUDENT }, { value: 'ELDERLY', label: ELIG_CAT.ELDERLY }]} /></div>
              <div className="fe-form-field"><label className="fe-form-label" htmlFor="elig-validFrom">Hiệu lực từ (tuỳ chọn)</label>
                <Input id="elig-validFrom" type="date" value={validFrom} status={fieldErrors.validFrom ? 'error' : undefined} onChange={(e) => { setValidFrom(e.target.value); setFieldErrors((f) => ({ ...f, validFrom: undefined })); }} />
                {fieldErrors.validFrom && <span className="fe-field-error" role="alert">{fieldErrors.validFrom}</span>}</div>
              <div className="fe-form-field"><label className="fe-form-label" htmlFor="elig-validTo">Hiệu lực đến (tuỳ chọn)</label>
                <Input id="elig-validTo" type="date" value={validTo} status={fieldErrors.validTo ? 'error' : undefined} onChange={(e) => { setValidTo(e.target.value); setFieldErrors((f) => ({ ...f, validTo: undefined })); }} />
                {fieldErrors.validTo && <span className="fe-field-error" role="alert">{fieldErrors.validTo}</span>}</div>
              <Button type="primary" htmlType="submit" loading={createMut.isPending} style={{ marginTop: 24 }}>Tạo yêu cầu</Button>
            </Space>
            {createError && <div className="fe-alert fe-alert-error" role="alert">{createError}</div>}
          </form>
          <p className="metro-note">Chấp nhận 1–3 tệp JPG, PNG hoặc PDF (tối đa 5 MiB/tệp). Liên kết giám hộ Trẻ &lt; 6 tuổi chưa có API tự đăng ký.</p>
        </Card>
        {actionMsg && <div className={`fe-alert ${actionMsg.kind === 'error' ? 'fe-alert-error' : 'fe-alert-success'}`} role={actionMsg.kind === 'error' ? 'alert' : 'status'}>{actionMsg.text}</div>}
        {q.isLoading ? <ResourceState status="loading" title="Đang tải hồ sơ ưu tiên..." /> :
          q.isError ? <div><ResourceState status="error" title="Không tải được hồ sơ ưu tiên" description={(q.error as Error).message} /><Button style={{ marginTop: 'var(--space-3)' }} onClick={() => void q.refetch()}>Thử lại</Button></div> :
          items.length === 0 ? <ResourceState status="empty" title="Chưa có hồ sơ ưu tiên" description="Tạo yêu cầu phía trên và tải lên 1–3 tệp minh chứng (JPG, PNG hoặc PDF ≤ 5 MiB)." /> : (
            <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
              {items.map((r) => {
                const canUpload = ['PENDING', 'NEEDS_INFO'].includes(r.status);
                const activeFiles = (r.attachments ?? []).filter((a) => !a.replacedAt && !a.purgedAt);
                return (
                  <Card key={r.id} title={ELIG_CAT[r.category] ?? r.category} extra={<Tag color={statusColor(r.status)}>{ELIG_STATUS[r.status] ?? r.status}</Tag>}>
                    {r.status === 'NEEDS_INFO' && <Alert type="warning" showIcon style={{ marginBottom: 'var(--space-3)' }} title="Cần bổ sung minh chứng" description="Tải thêm hoặc thay thế tệp minh chứng để hệ thống tự động gửi lại hồ sơ sang trạng thái Đang chờ duyệt." />}
                    <Descriptions size="small" column={1}>
                      <Descriptions.Item label="Hiệu lực">{r.validFrom ? `${r.validFrom} → ${r.validTo || 'Không giới hạn'}` : 'Chưa ấn định'}</Descriptions.Item>
                      <Descriptions.Item label="Cập nhật">{formatUtc7(r.updatedAt ?? r.createdAt)}</Descriptions.Item>
                      {r.decisionReason && <Descriptions.Item label="Lý do quyết định">{r.decisionReason}</Descriptions.Item>}
                    </Descriptions>
                    <div className="fe-elig-section">
                      <Space wrap style={{ justifyContent: 'space-between', width: '100%', marginBottom: 'var(--space-2)' }}>
                        <strong>Minh chứng ({activeFiles.length}/3 tệp)</strong>
                        {canUpload && activeFiles.length < 3 && (
                          <label className="fe-file-trigger"><span>{busyId === r.id ? 'Đang tải...' : 'Tải tệp minh chứng'}</span>
                            <input type="file" multiple accept=".jpg,.jpeg,.png,.pdf" disabled={busyId === r.id} aria-label={`Tải tệp minh chứng cho hồ sơ ${r.id}`}
                              onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) void handleUpload(r.id, f, activeFiles.length); }} />
                          </label>
                        )}
                      </Space>
                      {activeFiles.length === 0 ? <span className="fe-field-hint">{(r.attachments?.length ?? 0) > 0 ? 'Tệp minh chứng cũ đã được thay thế hoặc tự động xóa sau thời hạn lưu trữ.' : 'Chưa có tệp minh chứng nào được tải lên.'}</span> : (
                        <Space orientation="vertical" size="small" style={{ width: '100%' }}>
                          {activeFiles.map((att) => (
                            <div key={att.id} className="fe-elig-file-row">
                              <span>{att.fileName} ({Math.max(1, Math.round(att.size / 1024))} KB)</span>
                              <Space size="small">
                                <Button size="small" loading={busyId === att.id} onClick={() => void handleDownload(r.id, att.id, att.fileName)}>Tải xuống</Button>
                                {canUpload && <label className="fe-file-trigger"><span>Thay thế</span>
                                  <input type="file" accept=".jpg,.jpeg,.png,.pdf" disabled={busyId === r.id} aria-label={`Thay thế tệp ${att.fileName}`}
                                    onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) void handleUpload(r.id, f, activeFiles.length, att.id); }} />
                                </label>}
                              </Space>
                            </div>
                          ))}
                        </Space>
                      )}
                    </div>
                    {(r.decisions?.length ?? 0) > 0 && (
                      <div className="fe-elig-section">
                        <strong>Lịch sử xét duyệt</strong>
                        {(r.decisions ?? []).map((d, idx) => (
                          <div key={d.id ?? `${r.id}-d-${idx}`} className="fe-decision-item">
                            <Tag color={statusColor(d.status)}>{ELIG_STATUS[d.status] ?? d.status}</Tag>
                            <span>{d.reason || 'Không có ghi chú'} · {formatUtc7(d.occurredAt)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                );
              })}
            </Space>
          )}
      </Space>
    </section>
  );
}
