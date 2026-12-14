import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Input, Modal, Select, Space, Statistic, Table, Tabs, Tag } from 'antd';
import { message } from '../../lib/antd-feedback';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { adminApi, gateApi, metroApi, paymentApi } from '../../api/endpoints';
import { admin as catalogAdminApi } from '../../api/admin';
import { ResourceState } from '../../shared/ui/ResourceState';
import { createIdempotencyKey } from '../../lib/axios';
import { AdminSchedulesWorkspace } from './admin/AdminSchedules';
import { AdminOperationsWorkspace as AdminLiveOperationsWorkspace } from './admin/AdminOperations';
import { QueryError, todayLocal } from './admin/AdminCommon';

const formatVnd = (n?: number | null) => typeof n === 'number' ? `${n.toLocaleString('vi-VN')} ₫` : '—';
const formatReportDate = (value?: string, year = false) => {
  if (!value) return '—';
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'UTC', day: '2-digit', month: '2-digit', ...(year ? { year: 'numeric' as const } : {}) }).format(date);
};

/** /admin/reports — Revenue & Ticket Reports + Audit-Purpose CSV Export. */
export function AdminReportsWorkspace() {
  const [draft, setDraft] = useState(() => ({ from: todayLocal(Date.now() - 7 * 86400000), to: todayLocal(), lineId: '', ticketProductId: '', paymentStatus: '', ticketStatus: '', issuanceStatus: '' }));
  const [applied, setApplied] = useState(draft);
  const [activeReport, setActiveReport] = useState<'revenue' | 'tickets'>('revenue');
  const [ticketPage, setTicketPage] = useState(1);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportPurpose, setExportPurpose] = useState('');

  const linesQ = useQuery({ queryKey: ['admin', 'reports', 'lines'], queryFn: catalogAdminApi.lines });
  const productsQ = useQuery({ queryKey: ['admin', 'reports', 'products'], queryFn: catalogAdminApi.products });
  const reportFilters = { lineId: applied.lineId || undefined, ticketProductId: applied.ticketProductId || undefined };
  const revenueFilters = { ...reportFilters, paymentStatus: applied.paymentStatus || undefined };
  const ticketFilters = { ...reportFilters, ticketStatus: applied.ticketStatus || undefined, issuanceStatus: applied.issuanceStatus || undefined };
  const revQ = useQuery({
    queryKey: ['admin', 'reports', 'revenue', applied],
    queryFn: () => adminApi.revenueReport(applied.from, applied.to, revenueFilters),
    enabled: activeReport === 'revenue',
  });
  const tktQ = useQuery({
    queryKey: ['admin', 'reports', 'tickets', applied, ticketPage],
    queryFn: () => adminApi.ticketsReport(applied.from, applied.to, { ...ticketFilters, page: ticketPage, pageSize: 20 }),
    enabled: activeReport === 'tickets',
  });

  const dayCount = (Date.parse(`${draft.to}T00:00:00Z`) - Date.parse(`${draft.from}T00:00:00Z`)) / 86400000 + 1;
  const dateRangeValid = Boolean(draft.from && draft.to) && dayCount >= 1 && dayCount <= 31;
  const dateError = !draft.from || !draft.to ? 'Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc.' : !dateRangeValid ? 'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc và khoảng ngày tối đa 31 ngày.' : '';
  const filtersChanged = Object.keys(draft).some(key => draft[key as keyof typeof draft] !== applied[key as keyof typeof applied]);
  const applyFilters = () => {
    if (!dateRangeValid) return;
    setTicketPage(1);
    setApplied({ ...draft });
  };

  const exportMut = useMutation({
    mutationFn: () => adminApi.exportRevenueCsv(applied.from, applied.to, exportPurpose.trim(), revenueFilters),
    onSuccess: (url) => {
      const a = document.createElement('a');
      a.href = url;
      a.download = `vietnam-metro-revenue-${applied.from}-${applied.to}.csv`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportOpen(false);
      setExportPurpose('');
      message.success('Đã xuất báo cáo CSV.');
    },
    onError: (err: Error) => message.error(err.message),
  });

  const totals = revQ.data?.totals;
  const tktTotals = tktQ.data?.totals;
  const revenueData = revQ.data;
  const ticketData = tktQ.data;
  const lineNames = new Map((linesQ.data ?? []).map(line => [line.id, `${line.code} · ${line.name}`]));
  const productNames = new Map((productsQ.data ?? []).map(product => [product.id, `${product.code} · ${product.name}`]));
  const revenueColumns = [
    { title: 'Ngày', dataIndex: 'businessDate', key: 'businessDate', render: (value: string) => formatReportDate(value, true) },
    { title: 'Số thanh toán', dataIndex: 'paymentCount', key: 'paymentCount', align: 'right' as const },
    { title: 'Thực thu', dataIndex: 'actualCollectedMinor', key: 'actualCollectedMinor', align: 'right' as const, render: (value: number) => formatVnd(value) },
    { title: 'Giá trị đơn hợp lệ', dataIndex: 'validPaidOrderValueMinor', key: 'validPaidOrderValueMinor', align: 'right' as const, render: (value: number) => formatVnd(value) },
    { title: 'Thu thừa / sai lệch', dataIndex: 'incorrectOrExcessCollectedMinor', key: 'incorrectOrExcessCollectedMinor', align: 'right' as const, render: (value: number) => formatVnd(value) },
    { title: 'Hoàn tiền', dataIndex: 'successfulRefundMinor', key: 'successfulRefundMinor', align: 'right' as const, render: (value: number) => formatVnd(value) },
    { title: 'Hoàn đang chờ', dataIndex: 'pendingRefundMinor', key: 'pendingRefundMinor', align: 'right' as const, render: (value: number) => formatVnd(value) },
    { title: 'Dòng tiền ròng', dataIndex: 'netCashflowMinor', key: 'netCashflowMinor', align: 'right' as const, render: (value: number) => formatVnd(value) },
  ];
  const ticketColumns = [
    { title: 'Mã vé', dataIndex: 'ticketCode', key: 'ticketCode' },
    { title: 'Ngày phát hành', dataIndex: 'issuedAt', key: 'issuedAt', render: (value: string) => value ? new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—' },
    { title: 'Tuyến', dataIndex: 'lineId', key: 'lineId', render: (value: string | null) => value ? lineNames.get(value) ?? value : '—' },
    { title: 'Sản phẩm', dataIndex: 'ticketProductId', key: 'ticketProductId', render: (value: string) => productNames.get(value) ?? value },
    { title: 'Trạng thái vé', dataIndex: 'ticketStatus', key: 'ticketStatus', render: (value: string) => <Tag>{value}</Tag> },
    { title: 'Phát hành', dataIndex: 'issuanceStatus', key: 'issuanceStatus', render: (value: string) => <Tag>{value}</Tag> },
  ];

  return (
    <section className="page-wrap workspace-page admin-reports-page">
      <header className="reports-heading">
        <div><div className="eyebrow">QUẢN TRỊ · BÁO CÁO DOANH THU &amp; VÉ (UTC+7)</div><h1 className="report-title">Báo cáo doanh thu &amp; vé</h1><p className="report-subtitle">Tổng hợp theo khoảng ngày và tuyến · Tối đa 31 ngày mỗi lần xem · Tuyến dựa trên gợi ý lưu cùng đơn</p></div>
      </header>

      <div className="reports-filters" role="group" aria-label="Bộ lọc báo cáo">
        <label className="report-filter"><span>Từ ngày</span><Input aria-label="Từ ngày" type="date" value={draft.from} onChange={e => setDraft(v => ({ ...v, from: e.target.value }))} /></label>
        <label className="report-filter"><span>Đến ngày</span><Input aria-label="Đến ngày" type="date" value={draft.to} onChange={e => setDraft(v => ({ ...v, to: e.target.value }))} /></label>
        <label className="report-filter"><span>Tuyến</span><Select aria-label="Tuyến" value={draft.lineId || undefined} placeholder="Tất cả tuyến" allowClear loading={linesQ.isLoading} options={(linesQ.data ?? []).map(line => ({ value: line.id, label: `${line.code} · ${line.name}` }))} onChange={value => setDraft(v => ({ ...v, lineId: value ?? '' }))} /></label>
        <label className="report-filter"><span>Sản phẩm vé</span><Select aria-label="Sản phẩm vé" value={draft.ticketProductId || undefined} placeholder="Tất cả sản phẩm" allowClear loading={productsQ.isLoading} options={(productsQ.data ?? []).map(product => ({ value: product.id, label: `${product.code} · ${product.name}` }))} onChange={value => setDraft(v => ({ ...v, ticketProductId: value ?? '' }))} /></label>
        {activeReport === 'revenue' ? <label className="report-filter"><span>Trạng thái thanh toán</span><Select aria-label="Trạng thái thanh toán" value={draft.paymentStatus || undefined} placeholder="Tất cả trạng thái" allowClear options={[{ value: 'SUCCEEDED', label: 'Đã thanh toán' }, { value: 'PARTIALLY_REFUNDED', label: 'Hoàn một phần' }, { value: 'REFUNDED', label: 'Đã hoàn' }]} onChange={value => setDraft(v => ({ ...v, paymentStatus: value ?? '' }))} /></label> : <>
          <label className="report-filter"><span>Trạng thái vé</span><Select aria-label="Trạng thái vé" value={draft.ticketStatus || undefined} placeholder="Tất cả trạng thái" allowClear options={['ISSUED', 'ACTIVE', 'IN_USE', 'USED', 'EXPIRED', 'REFUND_PENDING', 'REFUNDED', 'REVOKED'].map(value => ({ value, label: value }))} onChange={value => setDraft(v => ({ ...v, ticketStatus: value ?? '' }))} /></label>
          <label className="report-filter"><span>Trạng thái phát hành</span><Select aria-label="Trạng thái phát hành" value={draft.issuanceStatus || undefined} placeholder="Tất cả trạng thái" allowClear options={['PENDING', 'READY', 'NEEDS_SUPPORT', 'CANCELLED'].map(value => ({ value, label: value }))} onChange={value => setDraft(v => ({ ...v, issuanceStatus: value ?? '' }))} /></label>
        </>}
        <div className="report-filter-actions"><Button onClick={() => setDraft({ from: todayLocal(Date.now() - 7 * 86400000), to: todayLocal(), lineId: '', ticketProductId: '', paymentStatus: '', ticketStatus: '', issuanceStatus: '' })}>Đặt lại</Button><Button type="primary" disabled={!dateRangeValid} onClick={applyFilters}>Áp dụng</Button>{activeReport === 'revenue' && <Button type="primary" disabled={!dateRangeValid || filtersChanged} onClick={() => setExportOpen(true)}>Xuất CSV</Button>}</div>
        <div className="report-filter-hint">{filtersChanged ? 'Bấm Áp dụng để tải lại báo cáo trước khi xuất CSV.' : 'Xuất CSV yêu cầu nhập mục đích để ghi nhận audit.'}</div>
      </div>
      {dateError && <Alert className="report-date-error" type="error" showIcon message={dateError} />}
      {(linesQ.isError || productsQ.isError) && <Alert className="report-date-error" type="warning" showIcon message="Không tải được danh sách tuyến hoặc sản phẩm vé."
        action={<Space><Button onClick={() => void linesQ.refetch()}>Tải tuyến</Button><Button onClick={() => void productsQ.refetch()}>Tải sản phẩm</Button></Space>} />}

      <Tabs activeKey={activeReport} onChange={key => setActiveReport(key as 'revenue' | 'tickets')} items={[{ key: 'revenue', label: 'Doanh thu' }, { key: 'tickets', label: 'Báo cáo vé' }]} />

      {activeReport === 'revenue' && (revQ.isLoading ? <ResourceState status="loading" title="Đang tải báo cáo doanh thu..." /> : revQ.isError ? <ResourceState status="error" title="Không tải được báo cáo doanh thu" description={(revQ.error as Error).message} onRetry={() => void revQ.refetch()} /> : revenueData ? <>
        <div className="vm-kpi-grid report-kpi-grid">
          <Card><Statistic title="Thực thu (VND)" value={totals?.actualCollectedMinor ?? 0} suffix="₫" /></Card>
          <Card><Statistic title="Giá trị đơn hợp lệ" value={totals?.validPaidOrderValueMinor ?? 0} suffix="₫" /></Card>
          <Card><Statistic title="Thu thừa / sai lệch" value={totals?.incorrectOrExcessCollectedMinor ?? 0} suffix="₫" /></Card>
          <Card><Statistic title="Hoàn thành công" value={totals?.successfulRefundMinor ?? 0} suffix="₫" /></Card>
          <Card><Statistic title="Hoàn đang chờ" value={totals?.pendingRefundMinor ?? 0} suffix="₫" /></Card>
          <Card><Statistic title="Dòng tiền ròng" value={totals?.netCashflowMinor ?? 0} suffix="₫" /></Card>
          <Card><Statistic title="Số giao dịch" value={totals?.paymentCount ?? 0} /></Card>
        </div>
        <div className="vm-kpi-grid report-passenger-grid" aria-label="Lượt sử dụng vé">
          <Card><Statistic title="Lượt vào hợp lệ" value={revenueData.passengerUsage.validEntryCount} /></Card>
          <Card><Statistic title="Lượt ra hợp lệ" value={revenueData.passengerUsage.validExitCount} /></Card>
          <Card><Statistic title="Tài khoản người đi duy nhất" value={revenueData.passengerUsage.uniquePassengerAccountCount} /></Card>
        </div>
        <div className="report-panel-note">Tài khoản duy nhất được đếm theo accountId có lượt vào hợp lệ; số này không khẳng định số người thực tế duy nhất.</div>
        {revenueData.rows.length === 0 && revenueData.lineRows.length === 0 && revenueData.passengerUsage.validEntryCount === 0 && revenueData.passengerUsage.validExitCount === 0 ? <ResourceState className="report-empty" status="empty" title="Chưa có dữ liệu báo cáo" description="Khoảng ngày hoặc bộ lọc này chưa có giao dịch, vé hoặc lượt sử dụng phù hợp." /> : <>
          {revenueData.rows.length > 0 && <>
          <Card className="report-panel" title="Biểu đồ dòng tiền theo ngày (UTC+7)" extra={<span className="report-panel-note">Đơn vị: VND · Cập nhật {revenueData.dataAsOf ? new Date(revenueData.dataAsOf).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—'}</span>}>
            <div className="report-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={revenueData.rows} margin={{ top: 8, right: 12, left: 8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" /><XAxis dataKey="businessDate" tickFormatter={value => formatReportDate(String(value))} /><YAxis tickFormatter={value => Number(value).toLocaleString('vi-VN')} /><Tooltip labelFormatter={value => formatReportDate(String(value), true)} formatter={value => [formatVnd(Number(value)), 'Dòng tiền ròng']} /><Bar dataKey="netCashflowMinor" name="Dòng tiền ròng" fill="var(--color-brand)" radius={[5, 5, 0, 0]} />
            </BarChart></ResponsiveContainer></div>
          </Card>
          <Card className="report-panel" title="Chi tiết doanh thu theo ngày">
            <Table rowKey="businessDate" size="small" scroll={{ x: 850 }} dataSource={revenueData.rows} columns={revenueColumns} pagination={false} />
          </Card>
          </>}
          {revenueData.lineRows.length > 0 && <Card className="report-panel" title="Doanh thu theo tuyến">
            <Table rowKey={row => row.lineId ?? 'unknown-line'} size="small" scroll={{ x: 850 }} dataSource={revenueData.lineRows} columns={[
              { title: 'Tuyến', dataIndex: 'lineId', key: 'lineId', render: (value: string | null) => value ? lineNames.get(value) ?? value : 'Chưa xác định tuyến' },
              { title: 'Số thanh toán', dataIndex: 'paymentCount', key: 'paymentCount', align: 'right' as const },
              { title: 'Thực thu', dataIndex: 'actualCollectedMinor', key: 'actualCollectedMinor', align: 'right' as const, render: (value: number) => formatVnd(value) },
              { title: 'Đơn hợp lệ', dataIndex: 'validPaidOrderValueMinor', key: 'validPaidOrderValueMinor', align: 'right' as const, render: (value: number) => formatVnd(value) },
              { title: 'Thu thừa / sai lệch', dataIndex: 'incorrectOrExcessCollectedMinor', key: 'incorrectOrExcessCollectedMinor', align: 'right' as const, render: (value: number) => formatVnd(value) },
              { title: 'Hoàn thành công', dataIndex: 'successfulRefundMinor', key: 'successfulRefundMinor', align: 'right' as const, render: (value: number) => formatVnd(value) },
              { title: 'Hoàn đang chờ', dataIndex: 'pendingRefundMinor', key: 'pendingRefundMinor', align: 'right' as const, render: (value: number) => formatVnd(value) },
              { title: 'Dòng tiền ròng', dataIndex: 'netCashflowMinor', key: 'netCashflowMinor', align: 'right' as const, render: (value: number) => formatVnd(value) },
            ]} pagination={false} />
          </Card>}
        </>}
      </> : <ResourceState status="loading" title="Đang tải báo cáo doanh thu..." />)}

      {activeReport === 'tickets' && (tktQ.isLoading ? <ResourceState status="loading" title="Đang tải báo cáo vé..." /> : tktQ.isError ? <ResourceState status="error" title="Không tải được báo cáo vé" description={(tktQ.error as Error).message} onRetry={() => void tktQ.refetch()} /> : ticketData ? <>
        <div className="vm-kpi-grid report-ticket-kpis">
          <Card><Statistic title="Vé sẵn sàng (READY)" value={tktTotals?.readyTicketCount ?? 0} /></Card>
          <Card><Statistic title="Chờ phát hành / cần hỗ trợ" value={tktTotals?.pendingIssuanceTicketCount ?? 0} /></Card>
          <Card><Statistic title="Đơn miễn phí" value={tktTotals?.freeOrderCount ?? 0} /></Card>
          <Card><Statistic title="Đơn đã thanh toán" value={tktTotals?.paidOrderCount ?? 0} /></Card>
        </div>
        {ticketData.totalRows === 0 ? <ResourceState className="report-empty" status="empty" title="Chưa có dữ liệu vé" description="Khoảng ngày hoặc bộ lọc này chưa có vé phù hợp." /> : <Card className="report-panel" title="Chi tiết vé đã phát hành">
          <Table rowKey="ticketId" size="small" scroll={{ x: 950 }} dataSource={ticketData.rows} columns={ticketColumns} pagination={{ current: ticketData.page, pageSize: ticketData.pageSize, total: ticketData.totalRows, showSizeChanger: false, onChange: page => setTicketPage(page) }} />
        </Card>}
      </> : <ResourceState status="loading" title="Đang tải báo cáo vé..." />)}

      <Modal title="Xuất báo cáo doanh thu CSV" open={exportOpen} onCancel={() => setExportOpen(false)}
        onOk={() => exportMut.mutate()} okButtonProps={{ loading: exportMut.isPending, disabled: exportPurpose.trim().length < 3 || !dateRangeValid || filtersChanged }}>
        <p>Hệ thống yêu cầu ghi nhận mục đích kiểm toán (<code>purpose</code>) dài 3–300 ký tự trước khi xuất dữ liệu (tối đa 10.000 dòng).</p>
        <Input aria-label="Mục đích xuất CSV" maxLength={300} showCount value={exportPurpose} onChange={(e) => setExportPurpose(e.target.value)} placeholder="Nhập mục đích (3–300 ký tự), ví dụ: Đối soát doanh thu" />
      </Modal>
    </section>
  );
}

/** /admin/eligibility-reviews — Special Pass Verification Queue. */
export function AdminEligibilityReviewsWorkspace() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('PENDING');
  const [reason, setReason] = useState('');
  const [documentBirthDates, setDocumentBirthDates] = useState<Record<string, string>>({});
  const q = useQuery({ queryKey: ['admin', 'eligibility', status], queryFn: () => adminApi.eligibilityQueue(status) });

  const decMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: string }) =>
      adminApi.decideEligibility(id, { decision, reason: reason.trim() || `Admin decision: ${decision}`, documentBirthDate: documentBirthDates[id] || undefined }),
    onSuccess: () => { message.success('Đã ghi nhận quyết định duyệt ưu tiên.'); void qc.invalidateQueries({ queryKey: ['admin', 'eligibility'] }); },
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">QUẢN TRỊ · XÁC THỰC ƯU TIÊN</div>
      <h1>Hàng đợi duyệt hồ sơ ưu tiên</h1>
      <Space wrap style={{ marginBottom: 16 }}>
        <Select value={status} aria-label="Lọc hàng đợi theo trạng thái hồ sơ" onChange={setStatus} style={{ width: 200 }} options={[
          { value: 'PENDING', label: 'PENDING' }, { value: 'NEEDS_INFO', label: 'NEEDS_INFO' },
          { value: 'VERIFIED', label: 'VERIFIED' }, { value: 'REJECTED', label: 'REJECTED' },
        ]} />
        <Input value={reason} aria-label="Lý do quyết định duyệt hồ sơ" onChange={(e) => setReason(e.target.value)} placeholder="Lý do quyết định (≤1000 ký tự)" style={{ width: 340 }} />
      </Space>
      {q.isLoading ? <ResourceState status="loading" title="Đang tải hàng đợi..." /> : q.isError ?
        <ResourceState status="error" title="Không tải được hàng đợi" description={(q.error as Error).message} onRetry={() => void q.refetch()} /> : (
        <Table rowKey="id" loading={q.isFetching} dataSource={q.data?.items ?? []} columns={[
          { title: 'ID', dataIndex: 'id' },
          { title: 'Hành khách', render: (_, r) => <Space orientation="vertical">
            <span>{r.passengerName || '—'}</span><span>Ngày sinh đăng ký: {r.passengerBirthDate || '—'}</span>
            <span>CCCD: {r.citizenIdLast4 ? `••••••••${r.citizenIdLast4}` : 'Chưa cung cấp'}</span>
          </Space> },
          { title: 'Nhóm', dataIndex: 'category' },
          { title: 'Hiệu lực', render: (_, r) => `${r.validFrom || '—'} → ${r.validTo || 'Không giới hạn'}` },
          { title: 'Minh chứng', render: (_, r) => <Space orientation="vertical">
            {(r.attachments ?? []).filter(a => !a.replacedAt && !a.purgedAt).map(a => <Button key={a.id} type="link" onClick={async () => {
              try {
                const url = URL.createObjectURL(await adminApi.downloadEligibilityEvidence(r.id, a.id));
                const anchor = document.createElement('a'); anchor.href = url; anchor.download = a.fileName; anchor.click(); URL.revokeObjectURL(url);
              } catch (err) { message.error(err instanceof Error ? err.message : 'Không tải được minh chứng.'); }
            }}>{a.fileName}</Button>)}
            {['ELDERLY', 'CHILD_UNDER_6'].includes(r.category) && <Input type="date" aria-label={`Ngày sinh trên giấy tờ ${r.id}`} value={documentBirthDates[r.id] || ''}
              onChange={e => setDocumentBirthDates(d => ({ ...d, [r.id]: e.target.value }))} />}
          </Space> },
          { title: 'Trạng thái', dataIndex: 'status', render: (v) => <Tag>{v}</Tag> },
          {
            title: 'Quyết định (Chặn tự duyệt 409)',
            render: (_, r) => (
              <Space>
                <Button size="small" type="primary" disabled={r.status !== 'PENDING' || decMut.isPending || ['ELDERLY', 'CHILD_UNDER_6'].includes(r.category) && !documentBirthDates[r.id]} onClick={() => decMut.mutate({ id: r.id, decision: 'VERIFIED' })}>Duyệt</Button>
                <Button size="small" disabled={r.status !== 'PENDING' || decMut.isPending} onClick={() => decMut.mutate({ id: r.id, decision: 'NEEDS_INFO' })}>Bổ sung</Button>
                <Button size="small" danger disabled={!['PENDING', 'VERIFIED'].includes(r.status) || decMut.isPending} onClick={() => decMut.mutate({ id: r.id, decision: 'REJECTED' })}>Từ chối</Button>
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
          <QueryError query={escQ} /><QueryError query={stationsQ} />
          <Select value={stationId || undefined} onChange={setStationId} placeholder="Chọn ga áp dụng CLOSE_SUPPORT" aria-label="Ga áp dụng thao tác đóng hỗ trợ"
            loading={stationsQ.isLoading}
            style={{ width: '100%', marginBottom: 12 }}
            options={(stationsQ.data?.stations ?? []).map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))} />
          <Table rowKey="requestId" loading={escQ.isFetching} dataSource={escQ.data?.items ?? []} columns={[
            { title: 'Source Request', dataIndex: 'sourceRequestId' },
            { title: 'Lý do', dataIndex: 'reason' },
            { title: 'Thao tác', render: (_, r) => <Button size="small" onClick={() => closeMut.mutate(r.sourceRequestId)}>CLOSE_SUPPORT</Button> },
          ]} />
        </Card>
        <Card title="Duyệt hoàn tiền theo ID (Chỉ hỗ trợ Approve)">
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            <Space.Compact style={{ width: '100%' }}>
              <Input value={refundId} aria-label="Mã yêu cầu hoàn tiền" onChange={(e) => setRefundId(e.target.value)} placeholder="Nhập Refund Request ID" />
              <Button loading={getRefMut.isPending} onClick={() => getRefMut.mutate()}>Tải</Button>
            </Space.Compact>
            {refundData && (
              <>
                <Alert type="info" showIcon title={`${refundData.requestCode || refundData.id} · ${refundData.status}`}
                  description={`Yêu cầu hoàn: ${formatVnd(refundData.requestedAmountMinor)} · Lý do: ${refundData.reasonType}`} />
                <Input type="number" value={refundAmt} aria-label="Số tiền hoàn được duyệt bằng VND" onChange={(e) => setRefundAmt(e.target.value)} placeholder="Số tiền duyệt (VND)" />
                <Input value={refundReason} aria-label="Lý do duyệt hoàn tiền" onChange={(e) => setRefundReason(e.target.value)} placeholder="Lý do duyệt (decisionReason *)" />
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
