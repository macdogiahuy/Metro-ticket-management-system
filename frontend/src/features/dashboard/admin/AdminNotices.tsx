import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Descriptions, Input, Modal, Select, Space, Table } from 'antd';
import { admin } from '../../../api/admin';
import type { Notice, NoticeInput } from '../../../api/admin-types';
import { QueryError, VersionActions, displayTime, reasonField, select, statusTag, text, useAdminEditor } from './AdminCommon';

export function AdminNoticesWorkspace() {
  const editor = useAdminEditor();
  const notices = useQuery({ queryKey: ['admin', 'notices'], queryFn: admin.notices });
  const [previewId, setPreviewId] = useState<string>();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string>();
  const [audience, setAudience] = useState<string>();
  const preview = notices.data?.find(n => n.id === previewId);
  function editNotice(n?: Notice) {
    const initial: NoticeInput = { code: n?.code ?? '', incidentId: n?.incidentId ?? null, audience: n?.audience ?? 'PUBLIC', title: n?.title ?? '', content: n?.content ?? '', emergencyTemplate: n?.emergencyTemplate ?? false, validFrom: n?.validFrom ?? new Date().toISOString(), validTo: n?.validTo ?? null, reason: '' };
    editor.open(n ? `Sửa thông báo · ${n.code}` : 'Soạn thông báo', [{ ...text('code', 'Mã thông báo', true, 50), disabled: !!n },
      select('audience', 'Đối tượng nhận', ['PUBLIC', 'INTERNAL']), text('title', 'Tiêu đề', true, 240), { ...text('content', 'Nội dung', true, 4000), kind: 'textarea' },
      { name: 'emergencyTemplate', label: 'Mẫu thông báo khẩn cấp', kind: 'switch', hint: 'Thông báo khẩn cấp được phép công bố ngay từ bản nháp; cần kiểm tra kỹ nội dung trước khi xác nhận.' },
      { name: 'validFrom', label: 'Hiển thị từ (UTC+7)', kind: 'datetime', required: true }, { name: 'validTo', label: 'Hiển thị đến (UTC+7, không bao gồm mốc này)', kind: 'datetime' },
      text('incidentId', 'Mã sự cố liên quan (không bắt buộc)', false, 36), reasonField,
    ], initial, (v, key) => admin.saveNotice(n?.id, { ...v, incidentId: v.incidentId || null }, key), { validate: v => {
      if (v.incidentId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.incidentId)) throw new Error('Mã sự cố phải là UUID hợp lệ.');
    } });
  }
  return <section className="page-wrap workspace-page admin-page"><div className="eyebrow">QUẢN TRỊ · THÔNG BÁO</div><h1>Thông báo dịch vụ</h1>
    <Card extra={<Button type="primary" onClick={() => editNotice()}>Soạn thông báo</Button>}>
      <Space wrap className="admin-toolbar"><Input.Search aria-label="Tìm thông báo" placeholder="Tìm mã hoặc tiêu đề" value={search} allowClear onChange={e => setSearch(e.target.value)} style={{ width: 260 }} />
        <Select aria-label="Lọc trạng thái thông báo" placeholder="Tất cả trạng thái" allowClear value={status} onChange={setStatus} style={{ width: 210 }} options={['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PUBLISHED', 'EXPIRED', 'CANCELLED'].map(value => ({ value, label: value }))} />
        <Select aria-label="Lọc đối tượng nhận" placeholder="Tất cả đối tượng" allowClear value={audience} onChange={setAudience} style={{ width: 200 }} options={['PUBLIC', 'INTERNAL'].map(value => ({ value, label: value }))} />
      </Space><QueryError query={notices} />
      <Table rowKey="id" loading={notices.isFetching} scroll={{ x: 1200 }} dataSource={(notices.data ?? []).filter(n => (!status || n.status === status) && (!audience || n.audience === audience) && `${n.code} ${n.title}`.toLowerCase().includes(search.toLowerCase()))} columns={[
        { title: 'Mã', dataIndex: 'code' }, { title: 'Tiêu đề', dataIndex: 'title' }, { title: 'Đối tượng', dataIndex: 'audience' }, { title: 'Trạng thái', dataIndex: 'status', render: statusTag },
        { title: 'Hiệu lực', render: (_, n) => n.isCurrentlyEffective && (!n.validTo || new Date(n.validTo).getTime() > Date.now()) ? 'Đang hiển thị' : 'Chưa / hết hiệu lực' },
        { title: 'Từ (UTC+7)', dataIndex: 'validFrom', render: displayTime }, { title: 'Đến (UTC+7)', dataIndex: 'validTo', render: displayTime },
        { title: 'Thao tác', render: (_, n) => <Space wrap>
          <Button size="small" onClick={() => setPreviewId(n.id)}>Xem trước</Button><Button size="small" disabled={!['DRAFT', 'PENDING_APPROVAL'].includes(n.status)} onClick={() => editNotice(n)}>Sửa</Button>
          <VersionActions item={n} path="notices" editor={editor} publishRequiresChecker emergency={n.emergencyTemplate} preview={<NoticePreview notice={n} />} />
          <Button size="small" danger disabled={['EXPIRED', 'CANCELLED'].includes(n.status)} onClick={() => editor.decide('Hủy thông báo', `notices/${n.id}`, 'cancel', <NoticePreview notice={n} />)}>Hủy</Button>
          <Button size="small" disabled={n.status !== 'PUBLISHED'} onClick={() => editor.decide('Kết thúc hiệu lực thông báo', `notices/${n.id}`, 'cancel', <NoticePreview notice={n} />, true)}>Kết thúc</Button>
        </Space> },
      ]} />
    </Card>
    <Modal open={!!preview} title="Xem trước thông báo" footer={<Button onClick={() => setPreviewId(undefined)}>Đóng</Button>} onCancel={() => setPreviewId(undefined)}>
      {preview && <><NoticePreview notice={preview} /><Descriptions column={1} items={[
        { key: 'maker', label: 'Người tạo', children: preview.createdByUserId }, { key: 'checker', label: 'Người duyệt', children: preview.approvedByUserId ?? '—' },
        { key: 'publisher', label: 'Người công bố', children: preview.publishedByUserId ?? '—' }, { key: 'published', label: 'Công bố (UTC+7)', children: displayTime(preview.publishedAt) },
        { key: 'reason', label: 'Lý do quyết định', children: preview.decisionReason ?? '—' },
      ]} /></>}
    </Modal>{editor.dialog}
  </section>;
}
function NoticePreview({ notice }: { notice: Notice }) {
  return <div className="admin-notice-preview"><Alert type={notice.emergencyTemplate ? 'warning' : 'info'} showIcon title={`${notice.audience} · ${notice.status}`} />
    <h2>{notice.title}</h2><p style={{ whiteSpace: 'pre-wrap' }}>{notice.content}</p><p>{displayTime(notice.validFrom)} → {displayTime(notice.validTo)} (UTC+7)</p>
  </div>;
}
