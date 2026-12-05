import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Input, Modal, Select, Space, Statistic, Table, Tag } from 'antd';
import { message } from '../../lib/antd-feedback';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { adminApi, gateApi, metroApi, paymentApi } from '../../api/endpoints';
import { ResourceState } from '../../shared/ui/ResourceState';
import { createIdempotencyKey } from '../../lib/axios';
import { AdminSchedulesWorkspace } from './admin/AdminSchedules';
import { AdminOperationsWorkspace as AdminLiveOperationsWorkspace } from './admin/AdminOperations';
import { todayLocal } from './admin/AdminCommon';

const formatVnd = (n?: number | null) => typeof n === 'number' ? `${n.toLocaleString('vi-VN')} ₫` : '—';

/** /admin/reports — Revenue & Ticket Reports + Audit-Purpose CSV Export. */
export function AdminReportsWorkspace() {
  const [from, setFrom] = useState(() => todayLocal(Date.now() - 7 * 86400000));
  const [to, setTo] = useState(() => todayLocal());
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

export { AdminAccountsWorkspace } from './admin/AdminAccounts';
export { AdminNetworkWorkspace } from './admin/AdminNetwork';
export { AdminCatalogWorkspace } from './admin/AdminCatalog';

export function AdminOperationsWorkspace({ mode }: { mode: 'schedules' | 'operations' }) {
  return mode === 'schedules' ? <AdminSchedulesWorkspace /> : <AdminLiveOperationsWorkspace />;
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
