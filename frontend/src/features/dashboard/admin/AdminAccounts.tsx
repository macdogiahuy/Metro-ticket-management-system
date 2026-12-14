import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Descriptions, Input, Select, Space, Table } from 'antd';
import { admin } from '../../../api/admin';
import type { Account } from '../../../api/admin-types';
import { useSessionStore } from '../../../app/session-store';
import { QueryError, reasonField, select, statusTag, text, todayLocal, useAdminEditor } from './AdminCommon';

export function AdminAccountsWorkspace({ focusPassenger = false }: { focusPassenger?: boolean }) {
  const editor = useAdminEditor();
  const actor = useSessionStore(s => s.user?.userId);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<string>();
  const [status, setStatus] = useState<string>();
  const [page, setPage] = useState(1);
  const [userId, setUserId] = useState('');
  const [purpose, setPurpose] = useState('SUPPORT_CASE');
  const [lookup, setLookup] = useState<{ id: string; purpose: string } | null>(null);
  const accounts = useQuery({ queryKey: ['admin', 'accounts', search, role, status, page], queryFn: () => admin.accounts({ search: search || undefined, role, status, page }), placeholderData: keepPreviousData });
  const roles = useQuery({ queryKey: ['admin', 'roles'], queryFn: admin.roles });
  const passenger = useQuery({ queryKey: ['admin', 'passenger', lookup?.id, lookup?.purpose], queryFn: () => admin.passenger(lookup!.id, lookup!.purpose), enabled: !!lookup, gcTime: 0, staleTime: 0, retry: false });
  const p = lookup && !passenger.isError && !passenger.isFetching ? passenger.data : undefined;
  function editRoles(account: Account) {
    const current = account.roles.includes('Admin') ? 'Admin' : account.roles.includes('StationStaff') ? 'StationStaff' : 'Passenger';
    editor.open(`Phân quyền · ${account.email}`, [{ ...select('role', 'Vai trò', []), options: (roles.data ?? []).map(r => ({ value: r.code, label: r.name })) }, reasonField],
      { role: current, reason: '' }, v => admin.updateRoles(account.userId, v.role === 'Passenger' ? ['Passenger'] : ['Passenger', v.role], v.reason), {
        description: <Alert type="info" showIcon title="Thay đổi quyền sẽ kết thúc các phiên đăng nhập cũ. Tài khoản luôn giữ vai trò Passenger." />,
        afterSuccess: () => { if (account.userId === actor) useSessionStore.getState().clearSession(); },
        validate: v => { if (v.role === current) throw new Error('Vui lòng chọn vai trò khác vai trò hiện tại.'); },
      });
  }
  function changeStatus(account: Account) {
    const next = account.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE';
    editor.open(`${next === 'LOCKED' ? 'Khóa' : 'Mở khóa'} · ${account.email}`, [reasonField], { reason: '' }, v => admin.updateStatus(account.userId, next, v.reason), {
      description: <p>{next === 'LOCKED' ? 'Các phiên đăng nhập hiện tại sẽ bị thu hồi.' : 'Hành khách cần đăng nhập lại sau khi mở khóa.'}</p>,
      afterSuccess: () => { if (account.userId === actor) useSessionStore.getState().clearSession(); },
    });
  }
  return <section className="page-wrap workspace-page admin-page">
    <div className="eyebrow">QUẢN TRỊ · TÀI KHOẢN</div><h1>{focusPassenger ? 'Thông tin hành khách' : 'Tài khoản & phân quyền'}</h1>
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <Card title="Tra cứu hành khách">
        <p>Chọn mục đích truy cập để ghi nhật ký. Thông tin định danh và tài khoản ngân hàng được che bởi hệ thống.</p>
        <Space wrap>
          <Input aria-label="Mã tài khoản hành khách" placeholder="Mã tài khoản hành khách" value={userId} onChange={e => { setUserId(e.target.value); setLookup(null); }} style={{ width: 280 }} />
          <Select aria-label="Mục đích truy cập" value={purpose} onChange={value => { setPurpose(value); setLookup(null); }} style={{ width: 240 }} options={[
            { value: 'SUPPORT_CASE', label: 'Hỗ trợ hành khách' }, { value: 'ELIGIBILITY_REVIEW', label: 'Kiểm tra hồ sơ ưu tiên' }, { value: 'ACCOUNT_MAINTENANCE', label: 'Cập nhật tài khoản' },
          ]} />
          <Button type="primary" disabled={!userId.trim()} loading={!!lookup && passenger.isFetching} onClick={() => {
            if (lookup?.id === userId.trim() && lookup.purpose === purpose) void passenger.refetch();
            else setLookup({ id: userId.trim(), purpose });
          }}>Tra cứu</Button>
        </Space>
        {lookup && <QueryError query={passenger} />}
        {p && <>
          <Descriptions bordered size="small" column={{ xs: 1, md: 2 }} style={{ marginTop: 20 }} items={[
            { key: 'name', label: 'Họ tên', children: p.fullName }, { key: 'email', label: 'Email', children: p.email },
            { key: 'dob', label: 'Ngày sinh', children: p.birthDate }, { key: 'phone', label: 'Điện thoại', children: p.phoneNumber ?? '—' },
            { key: 'id', label: 'CCCD', children: p.citizenId ?? '—' }, { key: 'bank', label: 'Ngân hàng', children: `${p.bankCode ?? ''} ${p.bankAccount ?? '—'}` },
            { key: 'status', label: 'Trạng thái', children: statusTag(p.status) },
          ]} />
          <Button style={{ marginTop: 16 }} onClick={() => editor.open(`Cập nhật hành khách · ${p.fullName}`, [text('fullName', 'Họ tên'), { name: 'birthDate', label: 'Ngày sinh', kind: 'date', required: true }, reasonField],
            { fullName: p.fullName, birthDate: p.birthDate, reason: '' }, v => admin.updatePassenger(p.userId, v), {
              description: <p>Sửa họ tên hoặc ngày sinh có thể yêu cầu xét duyệt lại hồ sơ ưu tiên.</p>,
              validate: v => { if (v.birthDate > todayLocal()) throw new Error('Ngày sinh không được ở tương lai.'); },
            })}>Sửa thông tin hành khách</Button>
          <Table rowKey="id" size="small" dataSource={p.eligibility} pagination={false} columns={[
            { title: 'Nhóm ưu tiên', dataIndex: 'category' }, { title: 'Trạng thái', dataIndex: 'status', render: statusTag },
            { title: 'Từ ngày', dataIndex: 'validFrom' }, { title: 'Đến ngày', dataIndex: 'validTo' },
          ]} />
        </>}
      </Card>
      <Card title="Danh sách tài khoản đã xác minh">
        <Space wrap className="admin-toolbar">
          <Input.Search aria-label="Tìm tài khoản" placeholder="Email hoặc họ tên" maxLength={200} value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} allowClear style={{ width: 280 }} />
          <Select aria-label="Lọc vai trò" placeholder="Tất cả vai trò" allowClear value={role} style={{ width: 190 }} onChange={v => { setRole(v); setPage(1); }} options={(roles.data ?? []).map(r => ({ value: r.code, label: r.name }))} />
          <Select aria-label="Lọc trạng thái" placeholder="Tất cả trạng thái" allowClear value={status} style={{ width: 190 }} onChange={v => { setStatus(v); setPage(1); }} options={['ACTIVE', 'LOCKED'].map(value => ({ value, label: value }))} />
        </Space>
        <QueryError query={accounts} /><QueryError query={roles} />
        <Table rowKey="userId" loading={accounts.isFetching} dataSource={accounts.data?.items ?? []} scroll={{ x: 850 }} pagination={{ current: page, pageSize: 20, total: accounts.data?.total ?? 0, showSizeChanger: false, onChange: setPage }} columns={[
          { title: 'Họ tên', dataIndex: 'fullName' }, { title: 'Email', dataIndex: 'email' },
          { title: 'Vai trò', dataIndex: 'roles', render: (values: string[]) => values.join(', ') }, { title: 'Trạng thái', dataIndex: 'status', render: statusTag },
          { title: 'Thao tác', render: (_, account) => <Space wrap>
            <Button size="small" onClick={() => { setUserId(account.userId); setLookup(null); }}>Chọn hành khách</Button>
            <Button size="small" disabled={!roles.data} onClick={() => editRoles(account)}>Phân quyền</Button>
            <Button size="small" danger={account.status === 'ACTIVE'} onClick={() => changeStatus(account)}>{account.status === 'ACTIVE' ? 'Khóa' : 'Mở khóa'}</Button>
          </Space> },
        ]} />
      </Card>
    </Space>{editor.dialog}
  </section>;
}
