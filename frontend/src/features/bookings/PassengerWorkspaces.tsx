import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Descriptions, Divider, Input, Select, Space, Switch, Table, Tag } from 'antd';
import { message } from '../../lib/antd-feedback';
import { bookingApi, metroApi, paymentApi, profileApi, ticketChangeApi } from '../../api/endpoints';
import { useSessionStore } from '../../app/session-store';
import { formatUtc7, parseApiFieldErrors, validateEvidenceFiles, type FieldErrorMap } from '../auth/authProblem';
import { ResourceState } from '../../shared/ui/ResourceState';

export { HistoryWorkspace } from '../tickets/HistoryWorkspace';

const formatVnd = (minor?: number | null) =>
  typeof minor === 'number' ? `${minor.toLocaleString('vi-VN')} â‚«` : 'â€”';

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
    <form className="vm-home-planner" onSubmit={handleSubmit} aria-label="Láº­p káº¿ hoáº¡ch hÃ nh trÃ¬nh">
      <div className="vm-home-planner-head">
        <div className="vm-planner-title-group">
          <span className="vm-planner-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18H13a3 3 0 0 0 3-3V8.5" /></svg>
          </span>
          <div>
            <span className="eyebrow">Láº¬P Káº¾ HOáº CH</span>
            <h2>HÃ nh trÃ¬nh cá»§a báº¡n</h2>
          </div>
        </div>
        <span className="vm-live-pill">Dá»® LIá»†U TRá»°C TUYáº¾N</span>
      </div>

      <div className="vm-planner-sync">
        {stationsRes.isLoading
          ? 'Äang Ä‘á»“ng bá»™ dá»¯ liá»‡u Metroâ€¦'
          : stations.length > 0
            ? `ÄÃ£ Ä‘á»“ng bá»™ ${stations.length} nhÃ  ga Metro Â· Gá»£i Ã½ chuyáº¿n â€” khÃ´ng giá»¯ chá»— (holdsCapacity: false)`
            : 'Chá»n ga Ä‘i, ga Ä‘áº¿n vÃ  loáº¡i vÃ© Ä‘á»ƒ tra cá»©u lá»™ trÃ¬nh & giÃ¡ vÃ© tham kháº£o.'}
      </div>

      <div className="vm-planner-grid">
        <label>
          <span>Ga Ä‘i</span>
          <div className="vm-select-with-dot">
            <i className="vm-dot vm-dot-origin" aria-hidden="true" />
            <select value={originId} onChange={(e) => setOriginId(e.target.value)}>
              <option value="">Chá»n ga Ä‘i</option>
              {stations.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </select>
          </div>
        </label>

        <button type="button" className="vm-swap-btn" onClick={swap} aria-label="Äá»•i chiá»u ga Ä‘i vÃ  ga Ä‘áº¿n">â‡…</button>

        <label>
          <span>Ga Ä‘áº¿n</span>
          <div className="vm-select-with-dot">
            <i className="vm-dot vm-dot-dest" aria-hidden="true" />
            <select value={destId} onChange={(e) => setDestId(e.target.value)}>
              <option value="">Chá»n ga Ä‘áº¿n</option>
              {stations.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </select>
          </div>
        </label>

        <label>
          <span>NgÃ y Ä‘i</span>
          <input type="date" value={travelDate} onChange={(e) => setTravelDate(e.target.value)} />
        </label>

        <label>
          <span>Loáº¡i vÃ©</span>
          <select value={productCode} onChange={(e) => setProductCode(e.target.value)}>
            <option value="SINGLE_TRIP">VÃ© lÆ°á»£t</option>
            <option value="DAY">VÃ© ngÃ y</option>
            <option value="WEEK">VÃ© tuáº§n</option>
            <option value="MONTH">VÃ© thÃ¡ng</option>
          </select>
        </label>

        <label>
          <span>Æ¯u tiÃªn</span>
          <select value={eligibilityGroup} onChange={(e) => setEligibilityGroup(e.target.value)}>
            <option value="ORDINARY">Phá»• thÃ´ng</option>
            <option value="STUDENT">HSSV âˆ’10%</option>
            <option value="ELDERLY">NCT âˆ’20%</option>
            <option value="CHILD_UNDER_6">Tráº» &lt;6 (0â‚«)</option>
          </select>
        </label>

        <button type="submit" className="vm-planner-submit">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <span>TÃ¬m hÃ nh trÃ¬nh</span>
        </button>
      </div>
    </form>
  );
}

/** /app/bookings - Booking draft, confirm price, free child issue & VNPay payment checkout. */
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
      message.success(`ÄÃ£ táº¡o Ä‘Æ¡n nhÃ¡p ${res.orderCode || res.id}`);
    },
    onError: (err: Error) => message.error(err.message),
  });

  const confirmMut = useMutation({
    mutationFn: () => bookingApi.confirmOrder(order!.id, order!.orderVersion ?? 1, order!.totalMinor),
    onSuccess: (res) => {
      setOrder(res);
      message.success('Đã xác nhận giá. Sẵn sàng thanh toán VNPay.');
    },
    onError: (err: Error) => message.error(err.message),
  });

  const payMut = useMutation({
    mutationFn: () => paymentApi.createPayment(order!.id, order!.orderVersion),
    onSuccess: (res) => {
      setPayment(res);
      message.success(`Đã khởi tạo thanh toán VNPay ${res.paymentCode || res.id}`);
    },
    onError: (err: Error) => message.error(err.message),
  });

  const freeMut = useMutation({
    mutationFn: () => bookingApi.issueFreeChild(order!.id, order!.orderVersion ?? 1),
    onSuccess: (res) => {
      setOrder((prev) => prev ? { ...prev, status: res.status, orderVersion: res.orderVersion } : prev);
      message.success('ÄÃ£ cáº¥p vÃ© miá»…n phÃ­ tráº» em dÆ°á»›i 6 tuá»•i.');
    },
    onError: (err: Error) => message.error(err.message),
  });

  const cancelMut = useMutation({
    mutationFn: () => bookingApi.cancelOrder(order!.id, order!.orderVersion),
    onSuccess: (res) => {
      setOrder(res);
      message.info('ÄÃ£ há»§y Ä‘Æ¡n hÃ ng chÆ°a thanh toÃ¡n.');
    },
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">HÃ€NH KHÃCH Â· Äáº¶T VÃ‰ &amp; THANH TOÃN</div>
      <h1>ÄÆ¡n hÃ ng &amp; Äáº·t vÃ© Metro</h1>
      <div className="vm-two-col">
        <Card title="1. Táº¡o Ä‘Æ¡n nhÃ¡p (POST /api/v1/orders)">
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            <label className="vm-field">
              <span>MÃ£ sáº£n pháº©m vÃ© (ticketProductId â€” UUID)</span>
              <Input value={ticketProductId} onChange={(e) => setTicketProductId(e.target.value)} placeholder="UUID sáº£n pháº©m vÃ© lÆ°á»£t / ngÃ y / tuáº§n / thÃ¡ng" />
            </label>
            <div className="vm-two-col-tight">
              <label className="vm-field">
                <span>Ga Ä‘i (VÃ© lÆ°á»£t)</span>
                <Select allowClear value={originStationId || undefined} onChange={(v) => setOriginStationId(v || '')}
                  options={stations.map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))} placeholder="Chá»n ga Ä‘i" />
              </label>
              <label className="vm-field">
                <span>Ga Ä‘áº¿n (VÃ© lÆ°á»£t)</span>
                <Select allowClear value={destinationStationId || undefined} onChange={(v) => setDestinationStationId(v || '')}
                  options={stations.map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))} placeholder="Chá»n ga Ä‘áº¿n" />
              </label>
            </div>
            <div className="vm-two-col-tight">
              <label className="vm-field">
                <span>NgÃ y Ä‘i (UTC+7, hÃ´m nay .. +7 ngÃ y)</span>
                <Input type="date" value={serviceDate} onChange={(e) => setServiceDate(e.target.value)} />
              </label>
              <label className="vm-field">
                <span>Äá»‘i tÆ°á»£ng Æ°u tiÃªn</span>
                <Select value={eligibilityGroup} onChange={setEligibilityGroup} options={[
                  { value: 'ORDINARY', label: 'Phá»• thÃ´ng (ORDINARY)' },
                  { value: 'STUDENT', label: 'Há»c sinh - Sinh viÃªn âˆ’10%' },
                  { value: 'ELDERLY', label: 'NgÆ°á»i cao tuá»•i âˆ’20%' },
                  { value: 'CHILD_UNDER_6', label: 'Tráº» < 6 tuá»•i (Miá»…n phÃ­)' },
                ]} />
              </label>
            </div>
            <label className="vm-checkbox">
              <input type="checkbox" checked={purchaseForOther} onChange={(e) => setPurchaseForOther(e.target.checked)} />
              <span>Mua há»™ hÃ nh khÃ¡ch khÃ¡c (yÃªu cáº§u Ä‘á»“ng Ã½ táº¡i má»¥c Äá»“ng Ã½ mua vÃ©)</span>
            </label>
            {purchaseForOther && (
              <Input value={beneficiaryEmail} onChange={(e) => setBeneficiaryEmail(e.target.value)} placeholder="Email ngÆ°á»i thá»¥ hÆ°á»Ÿng" />
            )}
            <Alert type="info" showIcon title="Gá»£i Ã½ chuyáº¿n â€” khÃ´ng giá»¯ chá»—" description="VÃ© Metro khÃ´ng Ä‘áº·t trÆ°á»›c gháº¿ ngá»“i vÃ  khÃ´ng Ä‘áº£m báº£o chá»— trÃªn má»™t chuyáº¿n cá»‘ Ä‘á»‹nh." />
            <Button type="primary" loading={createMut.isPending} disabled={!ticketProductId.trim()} onClick={() => createMut.mutate()}>
              Táº¡o Ä‘Æ¡n nhÃ¡p
            </Button>
          </Space>
        </Card>

        <Card title="2. Xác nhận giá &amp; Thanh toán VNPay">
          {!order ? (
            <ResourceState status="empty" title="Chưa có đơn đang xử lý" description="Tạo đơn nháp ở cột bên trái để xác nhận giá và thanh toán qua VNPay Sandbox." />
          ) : (
            <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
              <Descriptions bordered size="small" column={1}>
                <Descriptions.Item label="MÃ£ Ä‘Æ¡n">{order.orderCode || order.id} (v{order.orderVersion ?? 1})</Descriptions.Item>
                <Descriptions.Item label="Tráº¡ng thÃ¡i"><Tag color={statusColor(order.status)}>{order.status}</Tag></Descriptions.Item>
                <Descriptions.Item label="NhÃ³m Ã¡p dá»¥ng">{order.appliedEligibilityGroup || order.requestedEligibilityGroup}</Descriptions.Item>
                <Descriptions.Item label="Tá»•ng tiá»n"><strong>{formatVnd(order.totalMinor)}</strong></Descriptions.Item>
                {order.consentStatus && <Descriptions.Item label="Äá»“ng Ã½ mua há»™"><Tag color={statusColor(order.consentStatus)}>{order.consentStatus}</Tag></Descriptions.Item>}
              </Descriptions>
              {order.fallbackToOrdinary && (
                <Alert type="warning" showIcon title="Ãp dá»¥ng giÃ¡ phá»• thÃ´ng" description="Há»“ sÆ¡ Æ°u tiÃªn chÆ°a á»Ÿ tráº¡ng thÃ¡i VERIFIED nÃªn há»‡ thá»‘ng Ã¡p dá»¥ng má»©c giÃ¡ phá»• thÃ´ng." />
              )}
              <Space wrap>
                <Button type="primary" loading={confirmMut.isPending} onClick={() => confirmMut.mutate()}>XÃ¡c nháº­n giÃ¡</Button>
                {order.isFreeChild ? (
                  <Button type="primary" loading={freeMut.isPending} onClick={() => freeMut.mutate()}>Cáº¥p vÃ© miá»…n phÃ­ Tráº» &lt;6</Button>
                ) : (
                  <Button loading={payMut.isPending} onClick={() => payMut.mutate()} className="payment-vnpay-button">
                    Thanh toán VNPay
                  </Button>
                )}
                <Button danger loading={cancelMut.isPending} onClick={() => cancelMut.mutate()}>Há»§y Ä‘Æ¡n</Button>
              </Space>
              {payment && (
                <Alert type={payment.status === 'Succeeded' ? 'success' : 'info'} showIcon
                  message={`Giao dá»‹ch ${payment.paymentCode || payment.id} Â· ${payment.status} (Láº§n ${payment.attemptNumber ?? 1}/3)`}
                  description={payment.checkoutUrl ? <a href={payment.checkoutUrl} target="_blank" rel="noreferrer">Mở cổng thanh toán VNPay</a> : 'Đang chờ xác nhận từ VNPay Sandbox (tối đa 5 phút).'}
                />
              )}
            </Space>
          )}
        </Card>
      </div>
    </section>
  );
}

/** /app/consents â€” Buy-for-other Consent Inbox. */
export function ConsentsWorkspace() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['orders', 'consents'], queryFn: () => bookingApi.listConsents() });
  const actMut = useMutation({
    mutationFn: ({ orderId, orderVersion, consentId, decision }: { orderId: string; orderVersion: number; consentId: string; decision: 'ACCEPT' | 'DECLINE' | 'WITHDRAW' }) =>
      bookingApi.respondConsent(orderId, orderVersion, consentId, decision),
    onSuccess: () => {
      message.success('ÄÃ£ cáº­p nháº­t tráº¡ng thÃ¡i Ä‘á»“ng Ã½.');
      void qc.invalidateQueries({ queryKey: ['orders', 'consents'] });
    },
    onError: (err: Error) => message.error(err.message),
  });

  const rows = q.data?.items ?? [];

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">HÃ€NH KHÃCH Â· MUA Há»˜ VÃ‰</div>
      <h1>Lá»i má»i nháº­n vÃ© (Consent Inbox)</h1>
      {q.isLoading ? <ResourceState status="loading" title="Äang táº£i lá»i má»i..." /> :
        q.isError ? <ResourceState status="error" title="KhÃ´ng táº£i Ä‘Æ°á»£c danh sÃ¡ch" description={(q.error as Error).message} onRetry={() => void q.refetch()} /> :
        rows.length === 0 ? <ResourceState status="empty" title="ChÆ°a cÃ³ lá»i má»i nháº­n vÃ©" description="Khi cÃ³ ngÆ°á»i mua vÃ© há»™ cho báº¡n, lá»i má»i sáº½ hiá»ƒn thá»‹ táº¡i Ä‘Ã¢y Ä‘á»ƒ báº¡n Äá»“ng Ã½ hoáº·c Tá»« chá»‘i." /> : (
          <Table rowKey="id" dataSource={rows} pagination={false} columns={[
            { title: 'MÃ£ Ä‘Æ¡n', render: (_, r) => r.orderCode || r.id },
            { title: 'NgÆ°á»i mua', dataIndex: 'buyerName', render: (v) => v || 'â€”' },
            { title: 'Tá»•ng tiá»n', dataIndex: 'totalMinor', render: formatVnd },
            { title: 'Tráº¡ng thÃ¡i', render: (_, r) => <Tag color={statusColor(r.consentStatus || r.status)}>{r.consentStatus || r.status}</Tag> },
            {
              title: 'Thao tÃ¡c',
              render: (_, r) => r.consentId ? (
                <Space>
                  <Button size="small" type="primary" onClick={() => actMut.mutate({ orderId: r.id, orderVersion: r.orderVersion ?? 1, consentId: r.consentId!, decision: 'ACCEPT' })}>Äá»“ng Ã½</Button>
                  <Button size="small" danger onClick={() => actMut.mutate({ orderId: r.id, orderVersion: r.orderVersion ?? 1, consentId: r.consentId!, decision: 'DECLINE' })}>Tá»« chá»‘i</Button>
                  <Button size="small" onClick={() => actMut.mutate({ orderId: r.id, orderVersion: r.orderVersion ?? 1, consentId: r.consentId!, decision: 'WITHDRAW' })}>Thu há»“i</Button>
                </Space>
              ) : null,
            },
          ]} />
        )}
    </section>
  );
}

/** /app/refunds â€” Submit & inspect refund requests. */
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
    onSuccess: (res) => { setFound(res); message.success(`ÄÃ£ gá»­i yÃªu cáº§u hoÃ n tiá»n ${res.requestCode || res.id}`); },
    onError: (err: Error) => message.error(err.message),
  });

  const getMut = useMutation({
    mutationFn: () => paymentApi.getRefund(lookupId.trim()),
    onSuccess: setFound,
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">HÃ€NH KHÃCH Â· HOÃ€N TIá»€N</div>
      <h1>YÃªu cáº§u hoÃ n tiá»n</h1>
      <div className="vm-two-col">
        <Card title="Gá»­i yÃªu cáº§u hoÃ n tiá»n (POST /api/v1/refunds)">
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            <Input value={paymentId} onChange={(e) => setPaymentId(e.target.value)} placeholder="Payment ID (giao dá»‹ch SUCCEEDED / PARTIALLY_REFUNDED)" />
            <Input value={ticketId} aria-label="MÃ£ vÃ© cáº§n hoÃ n tiá»n" onChange={(e) => setTicketId(e.target.value)} placeholder="Ticket ID (tá»‘i Ä‘a 1 yÃªu cáº§u Ä‘ang má»Ÿ/vÃ©)" />
            <Select value={reasonType} onChange={setReasonType} style={{ width: '100%' }} options={[
              { value: 'SERVICE_DISRUPTION', label: 'Sá»± cá»‘ váº­n hÃ nh (SERVICE_DISRUPTION)' },
              { value: 'SYSTEM_ERROR', label: 'Lá»—i há»‡ thá»‘ng (SYSTEM_ERROR)' },
              { value: 'OVERPAYMENT', label: 'Thu thá»«a (OVERPAYMENT)' },
              { value: 'OTHER', label: 'LÃ½ do khÃ¡c (OTHER)' },
            ]} />
            <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Sá»‘ tiá»n hoÃ n (VND)" />
            <Input.TextArea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ghi chÃº lÃ½ do (tuá»³ chá»n)" rows={2} />
            <Button type="primary" loading={createMut.isPending} onClick={() => createMut.mutate()}>Gá»­i yÃªu cáº§u hoÃ n tiá»n</Button>
          </Space>
        </Card>
        <Card title="Tra cá»©u tráº¡ng thÃ¡i yÃªu cáº§u hoÃ n tiá»n">
          <Space.Compact style={{ width: '100%', marginBottom: 16 }}>
            <Input value={lookupId} onChange={(e) => setLookupId(e.target.value)} placeholder="Nháº­p Refund Request ID" />
            <Button loading={getMut.isPending} onClick={() => getMut.mutate()}>Tra cá»©u</Button>
          </Space.Compact>
          {found && (
            <Descriptions bordered size="small" column={1}>
              <Descriptions.Item label="MÃ£ yÃªu cáº§u">{found.requestCode || found.id}</Descriptions.Item>
              <Descriptions.Item label="Tráº¡ng thÃ¡i"><Tag color={statusColor(found.status)}>{found.status}</Tag></Descriptions.Item>
              <Descriptions.Item label="Sá»‘ tiá»n yÃªu cáº§u">{formatVnd(found.requestedAmountMinor)}</Descriptions.Item>
              <Descriptions.Item label="Sá»‘ tiá»n duyá»‡t">{formatVnd(found.approvedAmountMinor)}</Descriptions.Item>
            </Descriptions>
          )}
        </Card>
      </div>
    </section>
  );
}

/** /app/ticket-changes â€” Disruption ticket exchange request. */
export function TicketChangesWorkspace() {
  const [ticketId, setTicketId] = useState('');
  const [requestedServiceDate, setRequestedServiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reasonType, setReasonType] = useState('SERVICE_DISRUPTION');
  const [result, setResult] = useState<Awaited<ReturnType<typeof ticketChangeApi.create>> | null>(null);

  const mut = useMutation({
    mutationFn: () => ticketChangeApi.create(ticketId.trim(), { requestedServiceDate, reasonType }),
    onSuccess: (res) => { setResult(res); message.success(`ÄÃ£ gá»­i yÃªu cáº§u Ä‘á»•i vÃ© ${res.requestCode || res.id}`); },
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">HÃ€NH KHÃCH Â· Äá»”I VÃ‰ Sá»° Cá»</div>
      <h1>YÃªu cáº§u Ä‘á»•i vÃ© (Tá»‘i Ä‘a 1 láº§n / vÃ© chÆ°a sá»­ dá»¥ng)</h1>
      <Card style={{ maxWidth: 640 }}>
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Input value={ticketId} aria-label="MÃ£ vÃ© cáº§n Ä‘á»•i" onChange={(e) => setTicketId(e.target.value)} placeholder="Ticket ID (tráº¡ng thÃ¡i ISSUED / ACTIVE, chÆ°a quÃ©t cá»•ng)" />
          <Input type="date" value={requestedServiceDate} onChange={(e) => setRequestedServiceDate(e.target.value)} />
          <Select value={reasonType} onChange={setReasonType} style={{ width: '100%' }} options={[
            { value: 'SERVICE_DISRUPTION', label: 'Sá»± cá»‘ váº­n hÃ nh (SERVICE_DISRUPTION)' },
            { value: 'SYSTEM_ERROR', label: 'Lá»—i há»‡ thá»‘ng (SYSTEM_ERROR)' },
            { value: 'OTHER', label: 'KhÃ¡c (OTHER)' },
          ]} />
          <Button type="primary" loading={mut.isPending} disabled={!ticketId.trim()} onClick={() => mut.mutate()}>
            Gá»­i yÃªu cáº§u Ä‘á»•i vÃ©
          </Button>
          {result && (
            <Alert type="success" showIcon title={`MÃ£ yÃªu cáº§u: ${result.requestCode || result.id} Â· ${result.status}`}
              description={`NgÃ y Ä‘á» xuáº¥t: ${result.requestedServiceDate}. NhÃ¢n viÃªn nhÃ  ga/Admin sáº½ duyá»‡t vÃ  cáº¥p mÃ£ QR má»›i.`} />
          )}
        </Space>
      </Card>
    </section>
  );
}

type ProfileField = 'fullName' | 'birthDate' | 'phoneNumber' | 'locale';
const PROFILE_FIELDS: readonly ProfileField[] = ['fullName', 'birthDate', 'phoneNumber', 'locale'];
const ELIG_STATUS: Record<string, string> = { PENDING: 'Äang chá» duyá»‡t', NEEDS_INFO: 'Cáº§n bá»• sung minh chá»©ng', VERIFIED: 'ÄÃ£ xÃ¡c minh', REJECTED: 'Bá»‹ tá»« chá»‘i', EXPIRED: 'Háº¿t hiá»‡u lá»±c', REVOKED: 'ÄÃ£ thu há»“i' };
const ELIG_CAT: Record<string, string> = { STUDENT: 'Há»c sinh - Sinh viÃªn (âˆ’10%)', ELDERLY: 'NgÆ°á»i cao tuá»•i â‰¥ 60 tuá»•i (âˆ’20%)' };
const toEligItems = (data: unknown) => (Array.isArray(data) ? data : (data as { items?: import('../../api/types').EligibilityEvidenceItem[] } | undefined)?.items ?? []) as import('../../api/types').EligibilityEvidenceItem[];

/** /app/profile â€” UC05 Passenger profile (BE-04: read-only CCCD/Bank, identityFieldsLocked, field errors). */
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
      setDraft({}); setFieldErrors({}); setSubmitError(''); setSavedNotice('ÄÃ£ cáº­p nháº­t há»“ sÆ¡ cÃ¡ nhÃ¢n thÃ nh cÃ´ng.');
      qc.setQueryData(['me'], updated);
      if (sessionUser) setSessionUser({ ...sessionUser, fullName: updated.fullName, profileStatus: updated.status });
      message.success('ÄÃ£ cáº­p nháº­t há»“ sÆ¡.');
    },
    onError: (err: unknown) => {
      const parsed = parseApiFieldErrors(err, PROFILE_FIELDS);
      setFieldErrors(parsed.fieldErrors); setSubmitError(parsed.summary); setSavedNotice('');
    },
  });

  if (q.isLoading) return <ResourceState status="loading" title="Äang táº£i há»“ sÆ¡ cÃ¡ nhÃ¢n..." />;
  if (q.isError) return <section className="page-wrap workspace-page"><ResourceState status="error" title="KhÃ´ng táº£i Ä‘Æ°á»£c há»“ sÆ¡" description={(q.error as Error).message} /><Button style={{ marginTop: 'var(--space-3)' }} onClick={() => void q.refetch()}>Thá»­ láº¡i</Button></section>;
  if (!q.data) return <ResourceState status="empty" title="ChÆ°a cÃ³ dá»¯ liá»‡u há»“ sÆ¡" description="Há»“ sÆ¡ cÃ¡ nhÃ¢n chÆ°a sáºµn sÃ ng." />;

  const p = q.data;
  const locked = Boolean(p.identityFieldsLocked);
  const values = {
    fullName: draft.fullName ?? p.fullName,
    birthDate: draft.birthDate ?? (p.birthDate ?? ''),
    phoneNumber: draft.phoneNumber ?? (p.phoneNumber ?? ''),
    locale: draft.locale ?? (p.locale || 'vi-VN'),
    emailNotifications: draft.emailNotifications ?? Boolean(p.emailNotifications),
  };
  const localeOptions = [{ value: 'vi-VN', label: 'Tiáº¿ng Viá»‡t (vi-VN)' }, { value: 'en-US', label: 'English (en-US)' },
    ...(values.locale && !['vi-VN', 'en-US'].includes(values.locale) ? [{ value: values.locale, label: values.locale }] : [])];

  const handleSave = (event: FormEvent) => {
    event.preventDefault(); setSubmitError(''); setSavedNotice('');
    const errs: FieldErrorMap<ProfileField> = {};
    const name = values.fullName.trim();
    const phone = values.phoneNumber.trim();
    if (!locked && (!name || name.length > 200)) errs.fullName = 'Há» vÃ  tÃªn pháº£i tá»« 1 Ä‘áº¿n 200 kÃ½ tá»±.';
    if (!locked && values.birthDate && values.birthDate >= new Date().toISOString().slice(0, 10)) errs.birthDate = 'NgÃ y sinh pháº£i trÆ°á»›c ngÃ y hÃ´m nay.';
    if (phone && !/^\+?[0-9]{9,15}$/.test(phone)) errs.phoneNumber = 'Sá»‘ Ä‘iá»‡n thoáº¡i pháº£i gá»“m 9â€“15 chá»¯ sá»‘ (cÃ³ thá»ƒ báº¯t Ä‘áº§u báº±ng +).';
    if (!values.locale.trim() || values.locale.length > 20) errs.locale = 'NgÃ´n ngá»¯ khÃ´ng há»£p lá»‡.';
    if (Object.keys(errs).length > 0) { setFieldErrors(errs); setSubmitError('Vui lÃ²ng kiá»ƒm tra láº¡i cÃ¡c trÆ°á»ng Ä‘Æ°á»£c Ä‘Ã¡nh dáº¥u.'); return; }
    setFieldErrors({});
    saveMut.mutate({
      fullName: locked ? p.fullName : name, birthDate: locked ? (p.birthDate ?? undefined) : (values.birthDate || undefined),
      phoneNumber: phone, locale: values.locale.trim(), emailNotifications: values.emailNotifications,
    });
  };

  const bankSummary = p.bankAccountLast4 ? `${p.bankCode || ''} â€¢â€¢â€¢â€¢${p.bankAccountLast4}${p.bankHolderName ? ` (${p.bankHolderName})` : ''}`.trim() : 'ChÆ°a cáº­p nháº­t';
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
      <div className="eyebrow">HÃ€NH KHÃCH Â· TÃ€I KHOáº¢N</div>
      <h1>Há»“ sÆ¡ cÃ¡ nhÃ¢n</h1>
      <Card style={{ maxWidth: 680 }}>
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          {locked && <Alert type="warning" showIcon title="TrÆ°á»ng Ä‘á»‹nh danh Ä‘ang Ä‘Æ°á»£c khÃ³a" description="Há» vÃ  tÃªn cÃ¹ng ngÃ y sinh khÃ´ng thá»ƒ tá»± chá»‰nh sá»­a sau khi Ä‘Ã£ xÃ¡c minh Ä‘á»‹nh danh hoáº·c há»“ sÆ¡ Æ°u Ä‘Ã£i." />}
          <Descriptions bordered size="small" column={1}>
            <Descriptions.Item label="Email (chá»‰ Ä‘á»c)">{p.email}</Descriptions.Item>
            <Descriptions.Item label="Tráº¡ng thÃ¡i"><Tag color={statusColor(p.status)}>{p.status}</Tag></Descriptions.Item>
            <Descriptions.Item label="CCCD (chá»‰ Ä‘á»c)">{p.citizenIdLast4 ? `â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢${p.citizenIdLast4}` : 'ChÆ°a cáº­p nháº­t'}</Descriptions.Item>
            <Descriptions.Item label="NgÃ¢n hÃ ng (chá»‰ Ä‘á»c)">{bankSummary}</Descriptions.Item>
            <Descriptions.Item label="Tráº¡ng thÃ¡i Æ°u Ä‘Ã£i">
              <Space wrap size="small">
                {eligQ.isLoading ? <span role="status">Äang kiá»ƒm tra...</span> : eligQ.isError ? <span role="alert">KhÃ´ng táº£i Ä‘Æ°á»£c há»“ sÆ¡ Æ°u tiÃªn. <Button type="link" size="small" onClick={() => void eligQ.refetch()}>Thá»­ láº¡i</Button></span>
                  : activeElig ? <><Tag color={statusColor(activeElig.status)}>{ELIG_STATUS[activeElig.status] ?? activeElig.status}</Tag><span>{ELIG_CAT[activeElig.category] ?? activeElig.category}{activeElig.validTo ? ` Â· Ä‘áº¿n ${activeElig.validTo}` : ''}</span></>
                  : <Tag>ChÆ°a Ä‘Äƒng kÃ½ Æ°u Ä‘Ã£i</Tag>}
                <Button type="link" size="small" style={{ padding: 0 }} onClick={() => navigate('/app/eligibility')}>Quáº£n lÃ½ Æ°u Ä‘Ã£i</Button>
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label="Cáº­p nháº­t gáº§n nháº¥t">{formatUtc7(p.updatedAt)}</Descriptions.Item>
          </Descriptions>
          <Divider />
          <form onSubmit={handleSave} noValidate>
            <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
              {inputField('fullName', 'Há» vÃ  tÃªn', { disabled: locked })}
              {inputField('birthDate', 'NgÃ y sinh', { type: 'date', disabled: locked })}
              {inputField('phoneNumber', 'Sá»‘ Ä‘iá»‡n thoáº¡i', { placeholder: '+84901234567' })}
              <div className="fe-form-field">
                <label className="fe-form-label" htmlFor="profile-locale">NgÃ´n ngá»¯</label>
                <Select id="profile-locale" value={values.locale} options={localeOptions} onChange={(val) => setDraft((d) => ({ ...d, locale: val }))} />
                {fieldErrors.locale && <span className="fe-field-error" role="alert">{fieldErrors.locale}</span>}
              </div>
              <Space align="center">
                <Switch id="profile-notify" checked={values.emailNotifications} onChange={(c) => setDraft((d) => ({ ...d, emailNotifications: c }))} />
                <label htmlFor="profile-notify">Nháº­n thÃ´ng bÃ¡o giao dá»‹ch vÃ  Æ°u Ä‘Ã£i qua email</label>
              </Space>
              {submitError && <div className="fe-alert fe-alert-error" role="alert">{submitError}</div>}
              {savedNotice && <div className="fe-alert fe-alert-success" role="status">{savedNotice}</div>}
              <Button type="primary" htmlType="submit" loading={saveMut.isPending}>LÆ°u thay Ä‘á»•i</Button>
            </Space>
          </form>
        </Space>
      </Card>
    </section>
  );
}

type EligField = 'category' | 'validFrom' | 'validTo';
const ELIG_FIELDS: readonly EligField[] = ['category', 'validFrom', 'validTo'];

/** /app/eligibility â€” UC06 Concession verification (BE-04: create, 1â€“3 evidence upload/replace/download, decision audit). */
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
      setActionMsg({ kind: 'success', text: 'ÄÃ£ táº¡o yÃªu cáº§u xÃ¡c minh Æ°u Ä‘Ã£i. Vui lÃ²ng táº£i 1â€“3 tá»‡p minh chá»©ng bÃªn dÆ°á»›i.' });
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
      setFieldErrors({ validTo: 'NgÃ y háº¿t hiá»‡u lá»±c pháº£i tá»« ngÃ y báº¯t Ä‘áº§u trá»Ÿ Ä‘i.' });
      setCreateError('Vui lÃ²ng kiá»ƒm tra khoáº£ng thá»i gian hiá»‡u lá»±c giáº¥y tá».'); return;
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
      setActionMsg({ kind: 'success', text: replaceId ? 'ÄÃ£ thay tháº¿ tá»‡p minh chá»©ng thÃ nh cÃ´ng.' : 'ÄÃ£ táº£i minh chá»©ng lÃªn thÃ nh cÃ´ng.' });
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
      <div className="eyebrow">HÃ€NH KHÃCH Â· THáºº Æ¯U TIÃŠN</div>
      <h1>Há»“ sÆ¡ Æ°u tiÃªn (HSSV âˆ’10% / NgÆ°á»i cao tuá»•i âˆ’20%)</h1>
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        {!q.isLoading && !q.isError && current && (
          <Alert showIcon type={current.status === 'VERIFIED' ? 'success' : current.status === 'NEEDS_INFO' ? 'warning' : current.status === 'REJECTED' || current.status === 'EXPIRED' ? 'error' : 'info'}
            title={`Tráº¡ng thÃ¡i Æ°u Ä‘Ã£i hiá»‡n táº¡i: ${ELIG_STATUS[current.status] ?? current.status} (${ELIG_CAT[current.category] ?? current.category})`}
            description={current.status === 'VERIFIED' ? `Hiá»‡u lá»±c: ${current.validFrom || 'â€”'} â†’ ${current.validTo || 'KhÃ´ng giá»›i háº¡n'}. Æ¯u Ä‘Ã£i sáº½ tá»± Ä‘á»™ng Ã¡p dá»¥ng khi tÃ­nh giÃ¡ vÃ© Ä‘á»§ Ä‘iá»u kiá»‡n.`
              : current.status === 'REJECTED' || current.status === 'EXPIRED' ? 'Báº¡n cÃ³ thá»ƒ táº¡o yÃªu cáº§u xÃ¡c minh má»›i á»Ÿ khung bÃªn dÆ°á»›i; há»“ sÆ¡ cÅ© vÃ  lá»‹ch sá»­ duyá»‡t váº«n Ä‘Æ°á»£c giá»¯ Ä‘á»ƒ tra cá»©u.'
              : 'Há»“ sÆ¡ Ä‘ang trong quy trÃ¬nh xÃ¡c minh. Kiá»ƒm tra má»¥c minh chá»©ng bÃªn dÆ°á»›i náº¿u cáº§n bá»• sung.'} />
        )}
        <Card title="Gá»­i yÃªu cáº§u xÃ¡c thá»±c má»›i">
          <form onSubmit={handleCreate} noValidate>
            <Space wrap align="start">
              <div className="fe-form-field"><label className="fe-form-label" htmlFor="elig-category">NhÃ³m Æ°u Ä‘Ã£i</label>
                <Select id="elig-category" value={category} onChange={setCategory} style={{ width: 280 }}
                  options={[{ value: 'STUDENT', label: ELIG_CAT.STUDENT }, { value: 'ELDERLY', label: ELIG_CAT.ELDERLY }]} /></div>
              <div className="fe-form-field"><label className="fe-form-label" htmlFor="elig-validFrom">Hiá»‡u lá»±c tá»« (tuá»³ chá»n)</label>
                <Input id="elig-validFrom" type="date" value={validFrom} status={fieldErrors.validFrom ? 'error' : undefined} onChange={(e) => { setValidFrom(e.target.value); setFieldErrors((f) => ({ ...f, validFrom: undefined })); }} />
                {fieldErrors.validFrom && <span className="fe-field-error" role="alert">{fieldErrors.validFrom}</span>}</div>
              <div className="fe-form-field"><label className="fe-form-label" htmlFor="elig-validTo">Hiá»‡u lá»±c Ä‘áº¿n (tuá»³ chá»n)</label>
                <Input id="elig-validTo" type="date" value={validTo} status={fieldErrors.validTo ? 'error' : undefined} onChange={(e) => { setValidTo(e.target.value); setFieldErrors((f) => ({ ...f, validTo: undefined })); }} />
                {fieldErrors.validTo && <span className="fe-field-error" role="alert">{fieldErrors.validTo}</span>}</div>
              <Button type="primary" htmlType="submit" loading={createMut.isPending} style={{ marginTop: 24 }}>Táº¡o yÃªu cáº§u</Button>
            </Space>
            {createError && <div className="fe-alert fe-alert-error" role="alert">{createError}</div>}
          </form>
          <p className="metro-note">Cháº¥p nháº­n 1â€“3 tá»‡p JPG, PNG hoáº·c PDF (tá»‘i Ä‘a 5 MiB/tá»‡p). LiÃªn káº¿t giÃ¡m há»™ Tráº» &lt; 6 tuá»•i chÆ°a cÃ³ API tá»± Ä‘Äƒng kÃ½.</p>
        </Card>
        {actionMsg && <div className={`fe-alert ${actionMsg.kind === 'error' ? 'fe-alert-error' : 'fe-alert-success'}`} role={actionMsg.kind === 'error' ? 'alert' : 'status'}>{actionMsg.text}</div>}
        {q.isLoading ? <ResourceState status="loading" title="Äang táº£i há»“ sÆ¡ Æ°u tiÃªn..." /> :
          q.isError ? <ResourceState status="error" title="KhÃ´ng táº£i Ä‘Æ°á»£c há»“ sÆ¡ Æ°u tiÃªn" description={(q.error as Error).message} onRetry={() => void q.refetch()} /> :
          items.length === 0 ? <ResourceState status="empty" title="ChÆ°a cÃ³ há»“ sÆ¡ Æ°u tiÃªn" description="Táº¡o yÃªu cáº§u phÃ­a trÃªn vÃ  táº£i lÃªn 1â€“3 tá»‡p minh chá»©ng (JPG, PNG hoáº·c PDF â‰¤ 5 MiB)." /> : (
            <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
              {items.map((r) => {
                const canUpload = ['PENDING', 'NEEDS_INFO'].includes(r.status);
                const activeFiles = (r.attachments ?? []).filter((a) => !a.replacedAt && !a.purgedAt);
                return (
                  <Card key={r.id} title={ELIG_CAT[r.category] ?? r.category} extra={<Tag color={statusColor(r.status)}>{ELIG_STATUS[r.status] ?? r.status}</Tag>}>
                    {r.status === 'NEEDS_INFO' && <Alert type="warning" showIcon style={{ marginBottom: 'var(--space-3)' }} title="Cáº§n bá»• sung minh chá»©ng" description="Táº£i thÃªm hoáº·c thay tháº¿ tá»‡p minh chá»©ng Ä‘á»ƒ há»‡ thá»‘ng tá»± Ä‘á»™ng gá»­i láº¡i há»“ sÆ¡ sang tráº¡ng thÃ¡i Äang chá» duyá»‡t." />}
                    <Descriptions size="small" column={1}>
                      <Descriptions.Item label="Hiá»‡u lá»±c">{r.validFrom ? `${r.validFrom} â†’ ${r.validTo || 'KhÃ´ng giá»›i háº¡n'}` : 'ChÆ°a áº¥n Ä‘á»‹nh'}</Descriptions.Item>
                      <Descriptions.Item label="Cáº­p nháº­t">{formatUtc7(r.updatedAt ?? r.createdAt)}</Descriptions.Item>
                      {r.decisionReason && <Descriptions.Item label="LÃ½ do quyáº¿t Ä‘á»‹nh">{r.decisionReason}</Descriptions.Item>}
                    </Descriptions>
                    <div className="fe-elig-section">
                      <Space wrap style={{ justifyContent: 'space-between', width: '100%', marginBottom: 'var(--space-2)' }}>
                        <strong>Minh chá»©ng ({activeFiles.length}/3 tá»‡p)</strong>
                        {canUpload && activeFiles.length < 3 && (
                          <label className="fe-file-trigger"><span>{busyId === r.id ? 'Äang táº£i...' : 'Táº£i tá»‡p minh chá»©ng'}</span>
                            <input type="file" multiple accept=".jpg,.jpeg,.png,.pdf" disabled={busyId === r.id} aria-label={`Táº£i tá»‡p minh chá»©ng cho há»“ sÆ¡ ${r.id}`}
                              onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) void handleUpload(r.id, f, activeFiles.length); }} />
                          </label>
                        )}
                      </Space>
                      {activeFiles.length === 0 ? <span className="fe-field-hint">{(r.attachments?.length ?? 0) > 0 ? 'Tá»‡p minh chá»©ng cÅ© Ä‘Ã£ Ä‘Æ°á»£c thay tháº¿ hoáº·c tá»± Ä‘á»™ng xÃ³a sau thá»i háº¡n lÆ°u trá»¯.' : 'ChÆ°a cÃ³ tá»‡p minh chá»©ng nÃ o Ä‘Æ°á»£c táº£i lÃªn.'}</span> : (
                        <Space orientation="vertical" size="small" style={{ width: '100%' }}>
                          {activeFiles.map((att) => (
                            <div key={att.id} className="fe-elig-file-row">
                              <span>{att.fileName} ({Math.max(1, Math.round(att.size / 1024))} KB)</span>
                              <Space size="small">
                                <Button size="small" loading={busyId === att.id} onClick={() => void handleDownload(r.id, att.id, att.fileName)}>Táº£i xuá»‘ng</Button>
                                {canUpload && <label className="fe-file-trigger"><span>Thay tháº¿</span>
                                  <input type="file" accept=".jpg,.jpeg,.png,.pdf" disabled={busyId === r.id} aria-label={`Thay tháº¿ tá»‡p ${att.fileName}`}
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
                        <strong>Lá»‹ch sá»­ xÃ©t duyá»‡t</strong>
                        {(r.decisions ?? []).map((d, idx) => (
                          <div key={d.id ?? `${r.id}-d-${idx}`} className="fe-decision-item">
                            <Tag color={statusColor(d.status)}>{ELIG_STATUS[d.status] ?? d.status}</Tag>
                            <span>{d.reason || 'KhÃ´ng cÃ³ ghi chÃº'} Â· {formatUtc7(d.occurredAt)}</span>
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

