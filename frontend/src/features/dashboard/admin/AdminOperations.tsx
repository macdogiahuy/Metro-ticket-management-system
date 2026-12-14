import { useQuery } from '@tanstack/react-query';
import { Button, Card, Space, Table } from 'antd';
import { Link } from 'react-router-dom';
import { admin } from '../../../api/admin';
import { QueryError, displayTime, number, reasonField, statusTag, useAdminEditor } from './AdminCommon';

export function AdminOperationsWorkspace() {
  const editor = useAdminEditor();
  const trips = useQuery({ queryKey: ['admin', 'operations-trips'], queryFn: () => admin.trips() });
  const loads = useQuery({ queryKey: ['admin', 'trip-load'], queryFn: admin.tripLoad });
  return <section className="page-wrap workspace-page admin-page"><div className="eyebrow">QUẢN TRỊ · VẬN HÀNH</div><h1>Tải trọng & giờ đến dự kiến</h1>
    <p>Cập nhật số đo thực tế theo chuyến và giờ dự kiến tại ga. <Link to="/admin/notices">Quản lý thông báo dịch vụ</Link></p>
    <QueryError query={trips} /><QueryError query={loads} />
    <Card title="Tình trạng tải trọng"><Table rowKey="plannedTripId" loading={loads.isFetching} dataSource={loads.data ?? []} scroll={{ x: 900 }} columns={[
      { title: 'Chuyến', dataIndex: 'tripCode' }, { title: 'Ngày phục vụ', dataIndex: 'serviceDate' }, { title: 'Nhận khách', dataIndex: 'boardingStatus', render: statusTag },
      { title: 'Tải đo (kg)', dataIndex: 'observedLoadKg', render: (n: number | null) => n ?? 'Chưa đo' }, { title: 'Giới hạn (kg)', dataIndex: 'maxLoadKg', render: (n: number | null) => n ?? 'Chưa cấu hình' },
      { title: 'Tình trạng', dataIndex: 'loadStatus', render: statusTag }, { title: 'Đo lúc (UTC+7)', dataIndex: 'observedAt', render: displayTime },
      { title: 'Thao tác', render: (_, load) => <Space wrap>
        <Button size="small" onClick={() => editor.open(`Ghi tải trọng · ${load.tripCode}`, [number('observedLoadKg', 'Tải thực đo (kg)', 0, 9999999.9, 1), { name: 'observedAt', label: 'Thời điểm đo (UTC+7)', kind: 'datetime' }, reasonField],
          { observedLoadKg: load.observedLoadKg ?? 0, observedAt: new Date().toISOString() as string | null, reason: '' }, (v, key) => admin.recordLoad({ plannedTripId: load.plannedTripId, observedLoadKg: v.observedLoadKg, observedAt: v.observedAt, note: v.reason }, key), {
            description: 'Tải vượt giới hạn vẫn được ghi để cảnh báo đầy. Số đo có tối đa một chữ số thập phân.',
            validate: v => { if (v.observedAt && new Date(v.observedAt).getTime() > Date.now() + 5000) throw new Error('Thời điểm đo không được ở tương lai.'); },
          })}>Ghi tải trọng</Button>
        <Button size="small" disabled={!trips.data?.some(t => t.id === load.plannedTripId)} onClick={() => {
          const trip = trips.data!.find(t => t.id === load.plannedTripId)!;
          editor.open(`Cập nhật ETA · ${load.tripCode}`, [
            { name: 'stationId', label: 'Ga', kind: 'select', required: true, options: trip.stopTimes.map(s => ({ value: s.stationId, label: s.stationName })) },
            { name: 'expectedArrivalAt', label: 'Đến dự kiến (UTC+7)', kind: 'datetime' }, { name: 'expectedDepartureAt', label: 'Đi dự kiến (UTC+7)', kind: 'datetime' }, reasonField,
          ], { stationId: trip.boardingStationId ?? '', expectedArrivalAt: null as string | null, expectedDepartureAt: null as string | null, reason: '' },
          (v, key) => admin.recordEta({ plannedTripId: trip.id, stationId: v.stationId, expectedArrivalAt: v.expectedArrivalAt, expectedDepartureAt: v.expectedDepartureAt, note: v.reason }, key), {
            validate: v => { if (!v.expectedArrivalAt && !v.expectedDepartureAt) throw new Error('Cần nhập giờ đến hoặc giờ đi dự kiến.'); },
          });
        }}>Cập nhật ETA</Button>
      </Space> },
    ]} /></Card>{editor.dialog}
  </section>;
}
