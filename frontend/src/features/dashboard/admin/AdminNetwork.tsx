import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Input, Space, Table, Tabs } from 'antd';
import { admin } from '../../../api/admin';
import { adminApi, metroApi } from '../../../api/endpoints';
import type { Line, LineInput, StationInput, Station } from '../../../api/admin-types';
import { QueryError, entityOptions, number, reasonField, select, statusTag, text, useAdminData, useAdminEditor, type Field } from './AdminCommon';

const statuses = ['PLANNED', 'ACTIVE', 'SUSPENDED', 'CLOSED'];
export function AdminNetworkWorkspace() {
  const { lines, stations } = useAdminData();
  const map = useQuery({ queryKey: ['metro', 'map'], queryFn: metroApi.map });
  const editor = useAdminEditor();
  const [search, setSearch] = useState('');
  const [direction, setDirection] = useState('0');
  function editLine(line?: Line) {
    const initial: LineInput = line ? { code: line.code, name: line.name, status: line.status, openedOn: line.openedOn, reason: '' } : { code: '', name: '', status: 'PLANNED', openedOn: null, reason: '' };
    editor.open(line ? `Sửa tuyến · ${line.code}` : 'Thêm tuyến', [{ ...text('code', 'Mã tuyến', true, 40), disabled: !!line }, text('name', 'Tên tuyến'), select('status', 'Trạng thái', statuses), { name: 'openedOn', label: 'Ngày khai trương', kind: 'date' }, reasonField], initial,
      (values, key) => admin.saveLine(line?.id, values, key));
  }
  function editStation(station?: Station) {
    const initial: StationInput = station ? { code: station.code, name: station.name, stationType: station.stationType, latitude: station.latitude, longitude: station.longitude, minTransferSeconds: station.minTransferSeconds, status: station.status, reason: '' }
      : { code: '', name: '', stationType: 'ELEVATED', latitude: null, longitude: null, minTransferSeconds: 120, status: 'PLANNED', reason: '' };
    const fields: Field[] = [{ ...text('code', 'Mã ga', true, 40), disabled: !!station }, text('name', 'Tên ga'), select('stationType', 'Loại ga', ['AT_GRADE', 'ELEVATED', 'UNDERGROUND', 'INTERCHANGE']),
      { ...number('latitude', 'Vĩ độ', -90, 90, 8), required: false }, { ...number('longitude', 'Kinh độ', -180, 180, 8), required: false }, number('minTransferSeconds', 'Thời gian chuyển tuyến tối thiểu (giây)'), select('status', 'Trạng thái', statuses), reasonField];
    editor.open(station ? `Sửa ga · ${station.code}` : 'Thêm ga', fields, initial, (values, key) => admin.saveStation(station?.id, { ...values, latitude: values.latitude ?? null, longitude: values.longitude ?? null }, key));
  }
  function configure(line: Line) {
    editor.open(`Cấu hình thứ tự ga · ${line.code} · chiều ${direction}`, [{ name: 'stops', label: 'Các ga theo thứ tự chạy', kind: 'list', required: true, hint: 'Thứ tự được đánh số từ 1 theo vị trí dòng. Khoảng cách từ đầu tuyến phải tăng dần.', fields: [
      { name: 'stationId', label: 'Ga', kind: 'select', required: true, options: entityOptions(stations.data) }, number('distanceFromOriginM', 'Khoảng cách từ đầu tuyến (m)'), number('travelTimeSeconds', 'Thời gian chạy từ ga trước (giây)'),
    ] }, reasonField], { stops: line.stops.filter(s => s.direction === Number(direction)).sort((a, b) => a.sequenceNo - b.sequenceNo).map(s => ({ stationId: s.stationId, sequenceNo: s.sequenceNo, distanceFromOriginM: s.distanceFromOriginM, travelTimeSeconds: s.travelTimeSeconds })), reason: '' },
    (v, key) => admin.setLineStops(line.id, Number(direction), v.stops.map((s, index) => ({ ...s, sequenceNo: index + 1 })), v.reason, key), {
      validate: v => {
        if (new Set(v.stops.map(s => s.stationId)).size !== v.stops.length) throw new Error('Một ga chỉ được xuất hiện một lần trong mỗi chiều.');
        if (v.stops.some((s, index) => index > 0 && s.distanceFromOriginM < v.stops[index - 1].distanceFromOriginM)) throw new Error('Khoảng cách phải tăng dần theo thứ tự ga.');
      },
    });
  }
  return <section className="page-wrap workspace-page admin-page"><div className="eyebrow">QUẢN TRỊ · MẠNG LƯỚI</div><h1>Tuyến & nhà ga</h1>
    <Input.Search aria-label="Tìm tuyến hoặc ga" placeholder="Tìm mã hoặc tên" value={search} allowClear onChange={e => setSearch(e.target.value)} className="admin-search" />
    <QueryError query={lines} /><QueryError query={stations} /><QueryError query={map} />
    <Tabs items={[
      { key: 'lines', label: 'Tuyến metro', children: <Card extra={<Button type="primary" onClick={() => editLine()}>Thêm tuyến</Button>}>
        <Space className="admin-toolbar"><span>Chiều cấu hình ga</span><select aria-label="Chiều cấu hình ga" value={direction} onChange={e => setDirection(e.target.value)}><option value="0">Chiều 0</option><option value="1">Chiều 1</option></select></Space>
        <Table rowKey="id" loading={lines.isFetching} scroll={{ x: 850 }} dataSource={(lines.data ?? []).filter(x => `${x.code} ${x.name}`.toLowerCase().includes(search.toLowerCase()))} columns={[
          { title: 'Mã tuyến', dataIndex: 'code' }, { title: 'Tên tuyến', dataIndex: 'name' }, { title: 'Trạng thái', dataIndex: 'status', render: statusTag },
          { title: 'Thao tác', render: (_, line) => <Space wrap><Button size="small" onClick={() => editLine(line)}>Sửa tuyến</Button>
            <Button size="small" disabled={!stations.data} onClick={() => configure(line)}>Cấu hình ga</Button>
            <Button size="small" onClick={() => editor.open(`Màu bản đồ · ${line.code}`, [text('color', 'Màu tuyến (#RRGGBB)'), reasonField], { color: map.data?.lines.find(l => l.id === line.id)?.color ?? '', reason: '' }, (v, key) => adminApi.updateLineColor(line.id, v.color, v.reason, key), { validate: v => { if (!/^#[\da-f]{6}$/i.test(v.color)) throw new Error('Màu phải theo dạng #RRGGBB.'); } })}>Màu bản đồ</Button>
            <Button size="small" danger disabled={line.status !== 'PLANNED'} onClick={() => editor.open(`Xóa tuyến · ${line.code}`, [reasonField], { reason: '' }, (v, key) => admin.deleteLine(line.id, v.reason, key), { description: 'Chỉ xóa tuyến dự kiến chưa được tham chiếu. Tuyến có lịch sử cần chuyển ngừng hoạt động.' })}>Xóa</Button>
          </Space> },
        ]} expandable={{ expandedRowRender: line => <Table rowKey="id" pagination={false} size="small" dataSource={line.stops.filter(s => s.direction === Number(direction)).sort((a, b) => a.sequenceNo - b.sequenceNo)} columns={[
          { title: 'Thứ tự', dataIndex: 'sequenceNo' }, { title: 'Ga', dataIndex: 'stationName' }, { title: 'Khoảng cách (m)', dataIndex: 'distanceFromOriginM' }, { title: 'Thời gian chạy (giây)', dataIndex: 'travelTimeSeconds' },
        ]} /> }} />
      </Card> },
      { key: 'stations', label: 'Nhà ga', children: <Card extra={<Button type="primary" onClick={() => editStation()}>Thêm ga</Button>}><Table rowKey="id" loading={stations.isFetching} scroll={{ x: 850 }} dataSource={(stations.data ?? []).filter(x => `${x.code} ${x.name}`.toLowerCase().includes(search.toLowerCase()))} columns={[
        { title: 'Mã ga', dataIndex: 'code' }, { title: 'Tên ga', dataIndex: 'name' }, { title: 'Loại', dataIndex: 'stationType' }, { title: 'Trạng thái', dataIndex: 'status', render: statusTag },
        { title: 'Chuyển tuyến (giây)', dataIndex: 'minTransferSeconds' }, { title: 'Tọa độ', render: (_, s) => `${s.latitude ?? '—'}, ${s.longitude ?? '—'}` },
        { title: 'Thao tác', render: (_, station) => <Space><Button size="small" onClick={() => editStation(station)}>Sửa ga</Button><Button size="small" danger disabled={station.status !== 'PLANNED'} onClick={() => editor.open(`Xóa ga · ${station.code}`, [reasonField], { reason: '' }, (v, key) => admin.deleteStation(station.id, v.reason, key), { description: 'Chỉ xóa ga dự kiến chưa được tham chiếu.' })}>Xóa</Button></Space> },
      ]} /></Card> },
    ]} />{editor.dialog}
  </section>;
}
