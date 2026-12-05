import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Descriptions, Input, Modal, Select, Space, Statistic, Table, Tag } from 'antd';
import { message } from '../../lib/antd-feedback';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { adminApi, gateApi, metroApi, paymentApi } from '../../api/endpoints';
import { ResourceState } from '../../shared/ui/ResourceState';
import { createIdempotencyKey } from '../../lib/axios';

const formatVnd = (n?: number | null) => typeof n === 'number' ? `${n.toLocaleString('vi-VN')} ₫` : '—';

/** ISO yyyy-mm-dd for a business day in Vietnam (UTC+7) — never UTC, or 00:00–07:00 reports the previous day. */
const localDay = (timestamp = Date.now()) => new Date(timestamp + 7 * 3600000).toISOString().slice(0, 10);

/** /admin/reports — Revenue & Ticket Reports + Audit-Purpose CSV Export. */
export function AdminReportsWorkspace() {
  const today = localDay();
  const weekAgo = localDay(Date.now() - 7 * 86400000);
  const [from, setFrom] = useState(weekAgo);
  const [to, setTo] = useState(today);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportPurpose, setExportPurpose] = useState('');

  const revQ = useQuery({ queryKey: ['admin', 'reports', 'revenue', from, to], queryFn: () => adminApi.revenueReport(from, to) });
  const tktQ = useQuery({ queryKey: ['admin', 'reports', 'tickets', from, to], queryFn: () => adminApi.ticketsReport(from, to) });

  const exportMut = useMutation({
    mutationFn: () => adminApi.exportRevenueCsv(from, to, exportPurpose.trim()),
    onSuccess: (url) => {
      const a = document.createElement('a');
      a.href = url;
      a.download = `vietnam-metro-revenue-${from}-${to}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setExportOpen(false);
      message.success('Đã xuất báo cáo CSV.');
    },
    onError: (err: Error) => message.error(err.message),
  });

  const totals = revQ.data?.totals;
  const tktTotals = tktQ.data?.totals;

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">QUẢN TRỊ · BÁO CÁO DOANH THU &amp; VÉ (UTC+7)</div>
      <h1>Dashboard Doanh thu &amp; Báo cáo</h1>
      <Space wrap style={{ marginBottom: 20 }}>
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 170 }} />
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 170 }} />
        <Button type="primary" onClick={() => setExportOpen(true)}>Xuất CSV (Cần Audit Purpose)</Button>
      </Space>

      {revQ.isLoading ? <ResourceState status="loading" title="Đang tải báo cáo doanh thu..." /> :
        revQ.isError ? <ResourceState status="error" title="Không tải được báo cáo" description={(revQ.error as Error).message} /> : (
          <Space orientation="vertical" size="large" style={{ width: '100%' }}>
            <div className="vm-kpi-grid">
              <Card><Statistic title="Thực thu (VND)" value={totals?.actualCollectedMinor ?? 0} suffix="₫" /></Card>
              <Card><Statistic title="Hoàn tiền thành công" value={totals?.successfulRefundMinor ?? 0} suffix="₫" /></Card>
              <Card><Statistic title="Dòng tiền ròng (Net)" value={totals?.netCashflowMinor ?? 0} suffix="₫" /></Card>
              <Card><Statistic title="Vé sẵn sàng (READY)" value={tktTotals?.readyTicketCount ?? 0} /></Card>
            </div>
            <Card title="Biểu đồ dòng tiền theo ngày (Tối đa 31 ngày UTC+7)">
              <div style={{ width: '100%', height: 280 }}>
                <ResponsiveContainer>
                  <BarChart data={revQ.data?.rows ?? []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="netCashflowMinor" name="Dòng tiền ròng (VND)" fill="#a52b1d" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </Space>
        )}

      <Modal title="Xuất báo cáo doanh thu CSV" open={exportOpen} onCancel={() => setExportOpen(false)}
        onOk={() => exportMut.mutate()} okButtonProps={{ loading: exportMut.isPending, disabled: !exportPurpose.trim() }}>
        <p>Hệ thống yêu cầu ghi nhận mục đích kiểm toán (<code>purpose</code>) trước khi xuất dữ liệu (tối đa 10.000 dòng).</p>
        <Input value={exportPurpose} onChange={(e) => setExportPurpose(e.target.value)} placeholder="VD: Đối soát doanh thu tháng 12/2026" />
      </Modal>
    </section>
  );
}

/** /admin/eligibility-reviews — Special Pass Verification Queue. */
export function AdminEligibilityReviewsWorkspace() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('PENDING');
  const [reason, setReason] = useState('');
  const q = useQuery({ queryKey: ['admin', 'eligibility', status], queryFn: () => adminApi.eligibilityQueue(status) });

  const decMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: string }) =>
      adminApi.decideEligibility(id, { decision, reason: reason.trim() || `Admin decision: ${decision}` }),
    onSuccess: () => { message.success('Đã ghi nhận quyết định duyệt ưu tiên.'); void qc.invalidateQueries({ queryKey: ['admin', 'eligibility'] }); },
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">QUẢN TRỊ · XÁC THỰC ƯU TIÊN</div>
      <h1>Hàng đợi duyệt hồ sơ HSSV / Người cao tuổi</h1>
      <Space wrap style={{ marginBottom: 16 }}>
        <Select value={status} onChange={setStatus} style={{ width: 200 }} options={[
          { value: 'PENDING', label: 'PENDING' }, { value: 'NEEDS_INFO', label: 'NEEDS_INFO' },
          { value: 'VERIFIED', label: 'VERIFIED' }, { value: 'REJECTED', label: 'REJECTED' },
        ]} />
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Lý do quyết định (≤1000 ký tự)" style={{ width: 340 }} />
      </Space>
      {q.isLoading ? <ResourceState status="loading" title="Đang tải hàng đợi..." /> : (
        <Table rowKey="id" dataSource={q.data?.items ?? []} columns={[
          { title: 'ID', dataIndex: 'id' },
          { title: 'Nhóm', dataIndex: 'category' },
          { title: 'Trạng thái', dataIndex: 'status', render: (v) => <Tag>{v}</Tag> },
          {
            title: 'Quyết định (Chặn tự duyệt 409)',
            render: (_, r) => (
              <Space>
                <Button size="small" type="primary" onClick={() => decMut.mutate({ id: r.id, decision: 'VERIFIED' })}>Duyệt</Button>
                <Button size="small" onClick={() => decMut.mutate({ id: r.id, decision: 'NEEDS_INFO' })}>Bổ sung</Button>
                <Button size="small" danger onClick={() => decMut.mutate({ id: r.id, decision: 'REJECTED' })}>Từ chối</Button>
              </Space>
            ),
          },
        ]} />
      )}
    </section>
  );
}

/** /admin/accounts & /admin/passengers — Accounts, RBAC (Admin XOR StationStaff), and Purpose-Gated PII. */
export function AdminAccountsWorkspace({ focusPassenger = false }: { focusPassenger?: boolean }) {
  const qc = useQueryClient();
  const [keyword, setKeyword] = useState('');
  const [piiUserId, setPiiUserId] = useState('');
  const [purpose, setPurpose] = useState<'SUPPORT_CASE' | 'ELIGIBILITY_REVIEW' | 'ACCOUNT_MAINTENANCE'>('SUPPORT_CASE');
  const [passenger, setPassenger] = useState<Awaited<ReturnType<typeof adminApi.getPassenger>> | null>(null);

  const q = useQuery({ queryKey: ['admin', 'accounts', keyword], queryFn: () => adminApi.accounts({ keyword: keyword || undefined }) });
  const [roleTarget, setRoleTarget] = useState<{ userId: string; email: string; roles: string[] } | null>(null);
  const [roleChoice, setRoleChoice] = useState<'Passenger' | 'StationStaff' | 'Admin'>('Passenger');
  const [roleReason, setRoleReason] = useState('');
  const roleMut = useMutation({
    mutationFn: () => adminApi.updateRoles(roleTarget!.userId, ['Passenger', roleChoice], roleReason.trim()),
    onSuccess: () => { message.success('Đã cập nhật vai trò tài khoản.'); setRoleTarget(null); setRoleReason(''); void qc.invalidateQueries({ queryKey: ['admin', 'accounts'] }); },
    onError: (err: Error) => message.error(err.message),
  });
  const openRoles = (account: { userId: string; email: string; roles: string[] }) => {
    const staffRole = account.roles.find((r) => r === 'Admin' || r === 'StationStaff');
    setRoleChoice((staffRole as 'Admin' | 'StationStaff' | undefined) ?? 'Passenger');
    setRoleReason('');
    setRoleTarget(account);
  };
  const statusMut = useMutation({
    mutationFn: ({ userId, status }: { userId: string; status: 'ACTIVE' | 'LOCKED' }) =>
      adminApi.updateStatus(userId, status, `Admin toggled status to ${status}`),
    onSuccess: () => { message.success('Đã cập nhật trạng thái tài khoản.'); void qc.invalidateQueries({ queryKey: ['admin', 'accounts'] }); },
    onError: (err: Error) => message.error(err.message),
  });
  const piiMut = useMutation({
    mutationFn: () => adminApi.getPassenger(piiUserId.trim(), purpose),
    onSuccess: setPassenger,
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">QUẢN TRỊ · TÀI KHOẢN &amp; HÀNH KHÁCH</div>
      <h1>{focusPassenger ? 'Tra cứu thông tin hành khách (Audit Purpose Gate)' : 'Quản lý Tài khoản &amp; Phân quyền'}</h1>
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        <Card title="Tra cứu PII hành khách (Bắt buộc Audit Purpose)">
          <Space wrap>
            <Input value={piiUserId} onChange={(e) => setPiiUserId(e.target.value)} placeholder="User ID" style={{ width: 260 }} />
            <Select value={purpose} onChange={setPurpose} style={{ width: 240 }} options={[
              { value: 'SUPPORT_CASE', label: 'SUPPORT_CASE' },
              { value: 'ELIGIBILITY_REVIEW', label: 'ELIGIBILITY_REVIEW' },
              { value: 'ACCOUNT_MAINTENANCE', label: 'ACCOUNT_MAINTENANCE' },
            ]} />
            <Button type="primary" loading={piiMut.isPending} disabled={!piiUserId.trim()} onClick={() => piiMut.mutate()}>Xem chi tiết PII</Button>
          </Space>
          {passenger && (
            <Descriptions bordered size="small" column={2} style={{ marginTop: 16 }}>
              <Descriptions.Item label="Họ tên">{passenger.fullName}</Descriptions.Item>
              <Descriptions.Item label="Email">{passenger.email}</Descriptions.Item>
              <Descriptions.Item label="CCCD">{passenger.citizenIdLast4 ? `••••${passenger.citizenIdLast4}` : '—'}</Descriptions.Item>
              <Descriptions.Item label="Ngân hàng">{passenger.bankAccountLast4 ? `${passenger.bankCode || ''} ••••${passenger.bankAccountLast4}` : '—'}</Descriptions.Item>
            </Descriptions>
          )}
        </Card>
        <Card title="Danh sách tài khoản (Admin XOR StationStaff · luôn giữ Passenger)">
          <Input.Search value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Tìm theo email / họ tên..." style={{ maxWidth: 360, marginBottom: 14 }} />
          <Table rowKey="userId" loading={q.isLoading} dataSource={q.data?.items ?? []} columns={[
            { title: 'Email', dataIndex: 'email' },
            { title: 'Họ tên', dataIndex: 'fullName' },
            { title: 'Vai trò', dataIndex: 'roles', render: (rs: string[]) => rs.map((r) => <Tag key={r}>{r}</Tag>) },
            { title: 'Trạng thái', dataIndex: 'status', render: (v) => <Tag>{v}</Tag> },
            {
              title: 'Thao tác',
              render: (_, r) => (
                <Space>
                  <Button size="small" onClick={() => openRoles(r)}>Phân quyền</Button>
                  <Button size="small" onClick={() => { setPiiUserId(r.userId); }}>Chọn xem PII</Button>
                  <Button size="small" danger={r.status === 'ACTIVE'} onClick={() => statusMut.mutate({ userId: r.userId, status: r.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE' })}>
                    {r.status === 'ACTIVE' ? 'Khóa' : 'Mở khóa'}
                  </Button>
                </Space>
              ),
            },
          ]} />
        </Card>
      </Space>
      <Modal
        open={Boolean(roleTarget)}
        title={`Phân quyền · ${roleTarget?.email ?? ''}`}
        okText="Lưu vai trò"
        cancelText="Hủy"
        confirmLoading={roleMut.isPending}
        okButtonProps={{ disabled: !roleReason.trim() }}
        onOk={() => roleMut.mutate()}
        onCancel={() => { if (!roleMut.isPending) { setRoleTarget(null); setRoleReason(''); } }}
      >
        <Alert type="info" showIcon style={{ marginBottom: 12 }} title="Luôn giữ vai trò Passenger"
          description="Nhân viên vẫn dùng được tính năng hành khách cho bản thân (BR-012). Admin và StationStaff không thể cùng tồn tại trên một tài khoản." />
        <Space orientation="vertical" size="small" style={{ width: '100%' }}>
          <Select value={roleChoice} onChange={setRoleChoice} style={{ width: '100%' }} options={[
            { value: 'Passenger', label: 'Passenger (chỉ hành khách)' },
            { value: 'StationStaff', label: 'StationStaff (nhân viên nhà ga)' },
            { value: 'Admin', label: 'Admin (quản trị hệ thống)' },
          ]} />
          <Input.TextArea rows={3} maxLength={1000} showCount value={roleReason} onChange={(e) => setRoleReason(e.target.value)}
            placeholder="Lý do thay đổi vai trò (bắt buộc, tối đa 1000 ký tự)" />
        </Space>
      </Modal>
    </section>
  );
}

/** /admin/network — Lines, Stations & VietMap GeoJSON / Color management. */
export function AdminNetworkWorkspace() {
  const mapQ = useQuery({ queryKey: ['metro', 'map'], queryFn: () => metroApi.map() });
  const [lineId, setLineId] = useState('');
  const [color, setColor] = useState('#009B77');
  const [colorReason, setColorReason] = useState('');
  const colorMut = useMutation({
    mutationFn: () => adminApi.updateLineColor(lineId, color, colorReason.trim()),
    onSuccess: () => { message.success('Đã cập nhật màu tuyến #RRGGBB cho VietMap.'); setColorReason(''); void mapQ.refetch(); },
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">QUẢN TRỊ · MẠNG LƯỚI &amp; VIETMAP</div>
      <h1>Quản lý Tuyến, Nhà ga &amp; Hình học bản đồ</h1>
      <Card title="Cập nhật màu tuyến VietMap (#RRGGBB)" style={{ marginBottom: 20 }}>
        <Space wrap>
          <Select value={lineId || undefined} onChange={setLineId} placeholder="Chọn tuyến" style={{ width: 260 }}
            options={(mapQ.data?.lines ?? []).map((l) => ({ value: l.id, label: `${l.code} — ${l.name}` }))} />
          <Input value={color} onChange={(e) => setColor(e.target.value)} style={{ width: 140 }} placeholder="#RRGGBB" />
          <Input value={colorReason} onChange={(e) => setColorReason(e.target.value)} style={{ width: 260 }} placeholder="Lý do thay đổi (bắt buộc)" maxLength={1000} />
          <Button type="primary" loading={colorMut.isPending} disabled={!lineId || !colorReason.trim()} onClick={() => colorMut.mutate()}>Lưu màu tuyến</Button>
        </Space>
      </Card>
      <Table rowKey="id" loading={mapQ.isLoading} dataSource={mapQ.data?.lines ?? []} columns={[
        { title: 'Mã tuyến', dataIndex: 'code' },
        { title: 'Tên tuyến', dataIndex: 'name' },
        { title: 'Màu', dataIndex: 'color', render: (v) => v || '—' },
        { title: 'Trạng thái', dataIndex: 'status', render: (v) => <Tag>{v}</Tag> },
        { title: 'GeoJSON', dataIndex: 'hasGeometry', render: (v) => <Tag color={v ? 'green' : 'gold'}>{v ? 'Có Geometry' : 'Chưa có Geometry'}</Tag> },
      ]} />
    </section>
  );
}

/** /admin/products, /admin/fares, /admin/eligibility — Catalog & Maker-Checker Fares/Policies. */
export function AdminCatalogWorkspace({ tab }: { tab: 'products' | 'fares' | 'eligibility' }) {
  const qc = useQueryClient();
  const prodQ = useQuery({ queryKey: ['admin', 'products'], queryFn: () => adminApi.products(), enabled: tab === 'products' });
  const fareQ = useQuery({ queryKey: ['admin', 'fares'], queryFn: () => adminApi.fares(), enabled: tab === 'fares' });
  const polQ = useQuery({ queryKey: ['admin', 'policies'], queryFn: () => adminApi.eligibilityPolicies(), enabled: tab === 'eligibility' });

  const approveFare = useMutation({
    mutationFn: (id: string) => adminApi.approveFare(id, 'Maker-checker approval from admin workspace'),
    onSuccess: () => { message.success('Đã duyệt phiên bản bảng giá (Maker-Checker).'); void qc.invalidateQueries({ queryKey: ['admin', 'fares'] }); },
    onError: (err: Error) => message.error(err.message),
  });
  const publishFare = useMutation({
    mutationFn: (id: string) => adminApi.publishFare(id, 'Publish from admin workspace'),
    onSuccess: () => { message.success('Đã phát hành phiên bản bảng giá.'); void qc.invalidateQueries({ queryKey: ['admin', 'fares'] }); },
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">QUẢN TRỊ · DANH MỤC &amp; MAKER-CHECKER</div>
      <h1>{tab === 'products' ? 'Sản phẩm vé (SINGLE_TRIP / DAY / WEEK / MONTH)' : tab === 'fares' ? 'Phiên bản chính sách giá (Maker-Checker)' : 'Chính sách đối tượng ưu tiên'}</h1>
      {tab === 'products' && (
        <Table rowKey="id" loading={prodQ.isLoading} dataSource={prodQ.data ?? []} columns={[
          { title: 'Mã', dataIndex: 'code' }, { title: 'Tên', dataIndex: 'name' },
          { title: 'Loại', dataIndex: 'productType' }, { title: 'Trạng thái', dataIndex: 'status', render: (v) => <Tag>{v}</Tag> },
        ]} />
      )}
      {tab === 'fares' && (
        <Table rowKey="id" loading={fareQ.isLoading} dataSource={fareQ.data ?? []} columns={[
          { title: 'Phiên bản', render: (_, r) => r.versionCode || r.id },
          { title: 'Hiệu lực từ', dataIndex: 'effectiveFrom' },
          { title: 'Trạng thái', dataIndex: 'status', render: (v) => <Tag>{v}</Tag> },
          {
            title: 'Maker-Checker',
            render: (_, r) => (
              <Space>
                <Button size="small" onClick={() => approveFare.mutate(r.id)}>Duyệt (Admin thứ 2)</Button>
                <Button size="small" type="primary" onClick={() => publishFare.mutate(r.id)}>Phát hành</Button>
              </Space>
            ),
          },
        ]} />
      )}
      {tab === 'eligibility' && (
        <Table rowKey="id" loading={polQ.isLoading} dataSource={polQ.data ?? []} columns={[
          { title: 'Nhóm', dataIndex: 'category' },
          { title: 'Giảm giá (%)', dataIndex: 'discountPercent' },
          { title: 'Trạng thái', dataIndex: 'status', render: (v) => <Tag>{v}</Tag> },
        ]} />
      )}
    </section>
  );
}

/** /admin/schedules & /admin/operations — Schedules, Trips, Manual ETA/Load, Disruptions & Notices. */
export function AdminOperationsWorkspace({ mode }: { mode: 'schedules' | 'operations' }) {
  const tripsQ = useQuery({ queryKey: ['admin', 'trips'], queryFn: () => adminApi.trips(), enabled: mode === 'schedules' });
  const loadQ = useQuery({ queryKey: ['admin', 'trip-load'], queryFn: () => adminApi.tripLoad(), enabled: mode === 'operations' });
  const noticeQ = useQuery({ queryKey: ['admin', 'notices'], queryFn: () => adminApi.notices(), enabled: mode === 'operations' });

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">QUẢN TRỊ · ĐIỀU HÀNH VẬN TẢI</div>
      <h1>{mode === 'schedules' ? 'Lịch chạy &amp; Chuyến tàu dự kiến' : 'Trung tâm Điều hành (Tải trọng kg, ETA thủ công &amp; Thông báo)'}</h1>
      {mode === 'schedules' ? (
        <Table rowKey="id" loading={tripsQ.isLoading} dataSource={tripsQ.data ?? []} columns={[
          { title: 'Mã chuyến', render: (_, r) => r.tripCode || r.id },
          { title: 'Ngày chạy', dataIndex: 'serviceDate' },
          { title: 'Trạng thái', dataIndex: 'status', render: (v) => <Tag>{v}</Tag> },
        ]} />
      ) : (
        <Space orientation="vertical" size="large" style={{ width: '100%' }}>
          <Card title="Theo dõi tải trọng chuyến (GET /api/v1/admin/trip-load)">
            <Table rowKey="plannedTripId" loading={loadQ.isLoading} dataSource={loadQ.data ?? []} columns={[
              { title: 'Chuyến', render: (_, r) => r.tripCode || r.plannedTripId },
              { title: 'Trạng thái tải', dataIndex: 'loadStatus', render: (v) => <Tag>{v}</Tag> },
              { title: 'Thực đo / Tối đa (kg)', render: (_, r) => `${r.observedLoadKg ?? '—'} / ${r.maxLoadKg ?? '—'} kg` },
            ]} />
          </Card>
          <Card title="Thông báo vận hành (GET /api/v1/admin/notices)">
            <Table rowKey="id" loading={noticeQ.isLoading} dataSource={noticeQ.data ?? []} columns={[
              { title: 'Tiêu đề', dataIndex: 'title' },
              { title: 'Khẩn cấp', dataIndex: 'emergencyTemplate', render: (v) => v ? <Tag color="red">Emergency</Tag> : 'Thường' },
              { title: 'Trạng thái', dataIndex: 'status', render: (v) => <Tag>{v}</Tag> },
            ]} />
          </Card>
        </Space>
      )}
    </section>
  );
}

/** /admin/gate-escalations — Escalations Queue (CLOSE_SUPPORT) & Refund Approval by ID. */
export function AdminEscalationsWorkspace() {
  const qc = useQueryClient();
  const escQ = useQuery({ queryKey: ['admin', 'escalations'], queryFn: () => gateApi.escalations() });
  const stationsQ = useQuery({ queryKey: ['stations'], queryFn: () => metroApi.stations() });
  const [stationId, setStationId] = useState('');
  const [refundId, setRefundId] = useState('');
  const [refundAmt, setRefundAmt] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundData, setRefundData] = useState<Awaited<ReturnType<typeof paymentApi.getRefund>> | null>(null);

  const closeMut = useMutation({
    mutationFn: (sourceRequestId: string) => gateApi.resolve(createIdempotencyKey(), {
      sourceRequestId,
      action: 'CLOSE_SUPPORT',
      stationId: stationId || stationsQ.data?.stations[0]?.id,
      reason: 'Admin closed support escalation case',
      evidenceReference: 'ADMIN-SUPPORT-CLOSE',
      identityVerified: true,
    }),
    onSuccess: () => { message.success('Đã đóng hồ sơ Escalation (CLOSE_SUPPORT).'); void qc.invalidateQueries({ queryKey: ['admin', 'escalations'] }); },
    onError: (err: Error) => message.error(err.message),
  });

  const getRefMut = useMutation({
    mutationFn: () => paymentApi.getRefund(refundId.trim()),
    onSuccess: (res) => { setRefundData(res); setRefundAmt(String(res.requestedAmountMinor)); },
    onError: (err: Error) => message.error(err.message),
  });

  const approveRefMut = useMutation({
    mutationFn: () => paymentApi.approveRefund(refundId.trim(), Number(refundAmt), refundReason.trim()),
    onSuccess: (res) => { setRefundData(res); message.success('Đã duyệt hoàn tiền.'); },
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">QUẢN TRỊ · XỬ LÝ TẠI CỔNG &amp; HOÀN TIỀN</div>
      <h1>Hàng đợi Escalation cổng &amp; Duyệt hoàn tiền</h1>
      <div className="vm-two-col">
        <Card title="Escalations cổng (GET /api/v1/gate/escalations)">
          <Select value={stationId || undefined} onChange={setStationId} placeholder="Chọn ga áp dụng CLOSE_SUPPORT"
            style={{ width: '100%', marginBottom: 12 }}
            options={(stationsQ.data?.stations ?? []).map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))} />
          <Table rowKey="requestId" loading={escQ.isLoading} dataSource={escQ.data?.items ?? []} columns={[
            { title: 'Source Request', dataIndex: 'sourceRequestId' },
            { title: 'Lý do', dataIndex: 'reason' },
            { title: 'Thao tác', render: (_, r) => <Button size="small" onClick={() => closeMut.mutate(r.sourceRequestId)}>CLOSE_SUPPORT</Button> },
          ]} />
        </Card>
        <Card title="Duyệt hoàn tiền theo ID (Chỉ hỗ trợ Approve)">
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            <Space.Compact style={{ width: '100%' }}>
              <Input value={refundId} onChange={(e) => setRefundId(e.target.value)} placeholder="Nhập Refund Request ID" />
              <Button loading={getRefMut.isPending} onClick={() => getRefMut.mutate()}>Tải</Button>
            </Space.Compact>
            {refundData && (
              <>
                <Alert type="info" showIcon title={`${refundData.requestCode || refundData.id} · ${refundData.status}`}
                  description={`Yêu cầu hoàn: ${formatVnd(refundData.requestedAmountMinor)} · Lý do: ${refundData.reasonType}`} />
                <Input type="number" value={refundAmt} onChange={(e) => setRefundAmt(e.target.value)} placeholder="Số tiền duyệt (VND)" />
                <Input value={refundReason} onChange={(e) => setRefundReason(e.target.value)} placeholder="Lý do duyệt (decisionReason *)" />
                <Button type="primary" loading={approveRefMut.isPending} disabled={!refundReason.trim()} onClick={() => approveRefMut.mutate()}>
                  Duyệt hoàn tiền
                </Button>
              </>
            )}
          </Space>
        </Card>
      </div>
    </section>
  );
}
