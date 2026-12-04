import { useQuery } from '@tanstack/react-query';
import { Button, Card, Space, Table } from 'antd';
import { admin } from '../../../api/admin';
import type { LoadProfileInput, Trainset, TrainsetInput } from '../../../api/admin-types';
import { QueryError, VersionActions, displayTime, effectiveFields, entityOptions, number, reasonField, select, statusTag, text, useAdminData, useAdminEditor } from './AdminCommon';

export function AdminFleet() {
  const editor = useAdminEditor();
  const { lines } = useAdminData();
  const trainsets = useQuery({ queryKey: ['admin', 'trainsets'], queryFn: admin.trainsets });
  const profiles = useQuery({ queryKey: ['admin', 'load-profiles'], queryFn: admin.loadProfiles });
  function editTrainset(t?: Trainset) {
    const initial: TrainsetInput = { code: t?.code ?? '', depotCode: t?.depotCode ?? null, status: t?.status ?? 'AVAILABLE', cars: t?.cars ?? [{ code: '', sequenceNo: 1, carType: null, maxLoadKg: 6000 }], reason: '' };
    editor.open(t ? `Sửa đoàn tàu · ${t.code}` : 'Tạo đoàn tàu', [{ ...text('code', 'Mã đoàn tàu', true, 40), disabled: !!t }, text('depotCode', 'Mã depot', false, 40),
      select('status', 'Trạng thái', ['AVAILABLE', 'ASSIGNED', 'IN_SERVICE', 'MAINTENANCE', 'OUT_OF_SERVICE']),
      { name: 'cars', label: 'Các toa theo thứ tự', kind: 'list', required: true, fields: [text('code', 'Mã toa', true, 40), text('carType', 'Loại toa', false, 40), number('maxLoadKg', 'Tải tối đa (kg)', 0.1, 99999999.9, 1)] }, reasonField,
    ], initial, (v, key) => admin.saveTrainset(t?.id, { ...v, depotCode: v.depotCode || null, cars: v.cars.map((car, i) => ({ code: car.code, maxLoadKg: car.maxLoadKg, carType: car.carType || null, sequenceNo: i + 1 })) }, key), {
      validate: v => { if (new Set(v.cars.map(car => car.code)).size !== v.cars.length) throw new Error('Mã toa không được trùng nhau.'); },
    });
  }
  function createProfile() {
    const initial: LoadProfileInput = { code: '', lineId: null, trainsetId: null, maxLoadKg: 18000, effectiveFrom: new Date().toISOString(), effectiveTo: null, reason: '' };
    editor.open('Tạo hồ sơ tải', [text('code', 'Mã hồ sơ', true, 40), { name: 'lineId', label: 'Tuyến', kind: 'select', options: entityOptions(lines.data), hint: 'Chọn ít nhất một tuyến hoặc đoàn tàu cho hồ sơ tải.' },
      { name: 'trainsetId', label: 'Đoàn tàu', kind: 'select', options: entityOptions(trainsets.data) }, number('maxLoadKg', 'Tải tối đa (kg)', 0.1, 99999999.9, 1), ...effectiveFields, reasonField,
    ], initial, (v, key) => admin.createLoadProfile({ ...v, lineId: v.lineId || null, trainsetId: v.trainsetId || null }, key), {
      validate: v => { if (!v.lineId && !v.trainsetId) throw new Error('Vui lòng chọn ít nhất một tuyến hoặc đoàn tàu.'); },
    });
  }
  return <Space orientation="vertical" size="large" style={{ width: '100%' }}>
    <QueryError query={lines} /><QueryError query={trainsets} /><QueryError query={profiles} />
    <Card title="Đoàn tàu" extra={<Button type="primary" onClick={() => editTrainset()}>Tạo đoàn tàu</Button>}><Table rowKey="id" loading={trainsets.isFetching} dataSource={trainsets.data ?? []} scroll={{ x: 700 }} columns={[
      { title: 'Mã đoàn', dataIndex: 'code' }, { title: 'Depot', dataIndex: 'depotCode' }, { title: 'Trạng thái', dataIndex: 'status', render: statusTag }, { title: 'Tổng tải toa (kg)', dataIndex: 'totalCarMaxLoadKg' },
      { title: 'Thao tác', render: (_, t) => <Button size="small" onClick={() => editTrainset(t)}>Sửa đoàn tàu</Button> },
    ]} expandable={{ expandedRowRender: t => <Table rowKey="code" pagination={false} size="small" dataSource={t.cars} columns={[
      { title: 'Mã toa', dataIndex: 'code' }, { title: 'Thứ tự', dataIndex: 'sequenceNo' }, { title: 'Loại toa', dataIndex: 'carType' }, { title: 'Tải tối đa (kg)', dataIndex: 'maxLoadKg' },
    ]} /> }} /></Card>
    <Card title="Phiên bản hồ sơ tải" extra={<Button type="primary" disabled={!trainsets.data || !lines.data} onClick={createProfile}>Tạo hồ sơ tải</Button>}><Table rowKey="id" loading={profiles.isFetching} dataSource={profiles.data ?? []} scroll={{ x: 900 }} columns={[
      { title: 'Phiên bản', render: (_, p) => `${p.code} · v${p.version}` }, { title: 'Tải tối đa (kg)', dataIndex: 'maxLoadKg' }, { title: 'Trạng thái', dataIndex: 'status', render: statusTag },
      { title: 'Từ (UTC+7)', dataIndex: 'effectiveFrom', render: displayTime }, { title: 'Đến (UTC+7)', dataIndex: 'effectiveTo', render: displayTime },
      { title: 'Duyệt / công bố', render: (_, p) => <VersionActions item={p} path="trip-load/profiles" editor={editor} /> },
    ]} /></Card>{editor.dialog}
  </Space>;
}
