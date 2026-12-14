import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Descriptions, Input, Select, Space, Table, Tabs } from 'antd';
import { admin } from '../../../api/admin';
import type { CalendarInput, ScheduleInput, StopTimeInput, Trip, TripInput, TripUpdate } from '../../../api/admin-types';
import { QueryError, VersionActions, displayTime, effectiveFields, entityOptions, nowLocal, number, reasonField, select, statusTag, text, todayLocal, useAdminData, useAdminEditor, type Field } from './AdminCommon';
import { AdminFleet } from './AdminFleet';

export function AdminSchedulesWorkspace() {
  const editor = useAdminEditor();
  const { lines, stations } = useAdminData();
  const calendars = useQuery({ queryKey: ['admin', 'calendars'], queryFn: admin.calendars });
  const schedules = useQuery({ queryKey: ['admin', 'schedules'], queryFn: admin.schedules });
  const trainsets = useQuery({ queryKey: ['admin', 'trainsets'], queryFn: admin.trainsets });
  const profiles = useQuery({ queryKey: ['admin', 'load-profiles'], queryFn: admin.loadProfiles });
  const [lineId, setLineId] = useState<string>();
  const [serviceDate, setServiceDate] = useState('');
  const [status, setStatus] = useState<string>();
  const trips = useQuery({ queryKey: ['admin', 'trips', lineId, serviceDate, status], queryFn: () => admin.trips({ lineId, serviceDate: serviceDate || undefined, status }) });
  function createCalendar() {
    const initial: CalendarInput = { code: '', name: '', dayType: 'WEEKDAY', daysOfWeek: [1, 2, 3, 4, 5], effectiveFrom: todayLocal(), effectiveTo: null, priority: 0, status: 'PUBLISHED', reason: '' };
    editor.open('Tạo lịch dịch vụ', [text('code', 'Mã lịch', true, 40), text('name', 'Tên lịch'), select('dayType', 'Loại ngày', ['WEEKDAY', 'WEEKEND', 'HOLIDAY', 'EVENT', 'DISRUPTION']),
      { name: 'daysOfWeek', label: 'Ngày trong tuần', kind: 'multi', required: true, options: ['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'].map((label, i) => ({ value: i + 1, label })) },
      { name: 'effectiveFrom', label: 'Từ ngày', kind: 'date', required: true }, { name: 'effectiveTo', label: 'Đến ngày', kind: 'date' }, number('priority', 'Độ ưu tiên', -32768, 32767),
      select('status', 'Trạng thái', ['DRAFT', 'PUBLISHED', 'SUPERSEDED', 'EXPIRED', 'CANCELLED']), reasonField,
    ], initial, admin.createCalendar);
  }
  function createSchedule() {
    // Keep the offset explicit: the editor converts initial timestamps to UTC+7.
    const initial: ScheduleInput = { code: '', lineId: '', serviceCalendarId: '', effectiveFrom: `${nowLocal()}+07:00`, effectiveTo: null, reason: '' };
    editor.open('Tạo phiên bản lịch chạy', [text('code', 'Mã phiên bản lịch', true, 60),
      { name: 'lineId', label: 'Tuyến', kind: 'select', required: true, options: entityOptions(lines.data) },
      { name: 'serviceCalendarId', label: 'Lịch dịch vụ', kind: 'select', required: true, options: entityOptions(calendars.data) }, ...effectiveFields, reasonField,
    ], initial, admin.createSchedule);
  }
  function createTrip() {
    const now = Date.now();
    const initial: Omit<TripInput, 'stopTimes'> & { stopTimes: StopTimeInput[] } = { tripCode: '', lineId: '', scheduleVersionId: '', serviceDate: todayLocal(now), direction: 0, plannedStartAt: `${nowLocal(now)}+07:00`, plannedEndAt: `${nowLocal(now + 3600000)}+07:00`, trainsetId: null, loadProfileId: null, stopTimes: [], reason: '' };
    const fields: Field[] = [text('tripCode', 'Mã chuyến', true, 60),
      { name: 'lineId', label: 'Tuyến', kind: 'select', required: true, options: entityOptions(lines.data) },
      { name: 'scheduleVersionId', label: 'Phiên bản lịch', kind: 'select', required: true, options: (schedules.data ?? []).map(s => ({ value: s.id, label: `${s.code} · v${s.version} · ${s.status} · ${lines.data?.find(l => l.id === s.lineId)?.code ?? s.lineId}` })) },
      { name: 'serviceDate', label: 'Ngày phục vụ (UTC+7)', kind: 'date', required: true }, { name: 'direction', label: 'Chiều chạy', kind: 'select', required: true, options: [{ value: 0, label: 'Chiều 0' }, { value: 1, label: 'Chiều 1' }] },
      { name: 'plannedStartAt', label: 'Khởi hành dự kiến (UTC+7)', kind: 'datetime', required: true }, { name: 'plannedEndAt', label: 'Kết thúc dự kiến (UTC+7)', kind: 'datetime', required: true },
      { name: 'trainsetId', label: 'Đoàn tàu', kind: 'select', options: entityOptions(trainsets.data?.filter(t => !['MAINTENANCE', 'OUT_OF_SERVICE'].includes(t.status))) },
      { name: 'loadProfileId', label: 'Hồ sơ tải', kind: 'select', options: entityOptions(profiles.data?.filter(p => p.status === 'PUBLISHED')) },
      { name: 'stopTimes', label: 'Giờ dừng tại ga (không bắt buộc)', kind: 'list', hint: 'Để trống để tự sinh theo tuyến. Nếu nhập thủ công, thứ tự dòng là thứ tự ga của chuyến.', fields: [
        { name: 'stationId', label: 'Ga dừng', kind: 'select', required: true, options: entityOptions(stations.data) },
        { name: 'plannedArrivalAt', label: 'Đến ga dự kiến (UTC+7)', kind: 'datetime', required: true },
        { name: 'plannedDepartureAt', label: 'Rời ga dự kiến (UTC+7)', kind: 'datetime', required: true }, number('dwellSeconds', 'Thời gian dừng (giây)'),
      ] }, reasonField,
    ];
    editor.open('Tạo chuyến tàu', fields, initial, (v, key) => admin.createTrip({ ...v, trainsetId: v.trainsetId || null, loadProfileId: v.loadProfileId || null, stopTimes: v.stopTimes?.length ? v.stopTimes.map((s, i) => ({ ...s, sequenceNo: i + 1 })) : null }, key), {
      description: <p>Giờ dừng tại ga được tự sinh theo thứ tự ga và thời gian chạy của chiều tuyến đã cấu hình. Xem chi tiết chuyến sau khi tạo.</p>,
      validate: v => {
        if (schedules.data?.find(s => s.id === v.scheduleVersionId)?.lineId !== v.lineId) throw new Error('Phiên bản lịch phải thuộc tuyến đã chọn.');
        const stops = v.stopTimes ?? [];
        if (new Set(stops.map(s => s.stationId)).size !== stops.length) throw new Error('Ga dừng không được trùng nhau.');
        const routeStations = new Set(lines.data?.find(l => l.id === v.lineId)?.stops.filter(s => s.direction === v.direction).map(s => s.stationId));
        if (stops.some(s => !routeStations.has(s.stationId))) throw new Error('Ga dừng phải thuộc chiều tuyến đã chọn.');
        if (stops.some((s, i) => s.plannedDepartureAt < s.plannedArrivalAt || s.plannedArrivalAt < v.plannedStartAt || s.plannedDepartureAt > v.plannedEndAt || (i > 0 && s.plannedArrivalAt < stops[i - 1].plannedDepartureAt))) throw new Error('Giờ dừng cần tăng theo thứ tự ga và nằm trong khoảng thời gian chuyến.');
      },
    });
  }
  function updateTrip(trip: Trip) {
    const initial: TripUpdate = { status: trip.status, boardingStationId: trip.boardingStationId, boardingStatus: trip.boardingStatus, loadProfileId: trip.loadProfileId, cancellationReason: trip.cancellationReason, actualArrivalAt: null, actualDepartureAt: null, reason: '' };
    editor.open(`Cập nhật chuyến · ${trip.tripCode}`, [select('status', 'Trạng thái chuyến', ['PLANNED', 'READY', 'IN_SERVICE', 'COMPLETED', 'DELAYED', 'CANCELLED', 'DISRUPTED']),
      { name: 'boardingStationId', label: 'Ga nhận khách / ghi giờ thực tế', kind: 'select', options: trip.stopTimes.map(s => ({ value: s.stationId, label: s.stationName })) },
      select('boardingStatus', 'Trạng thái nhận khách', ['OPEN', 'PAUSED', 'CLOSED']), text('cancellationReason', 'Lý do hủy (bắt buộc khi CANCELLED)', false, 1000),
      { name: 'loadProfileId', label: 'Hồ sơ tải', kind: 'select', options: entityOptions(profiles.data?.filter(p => p.status === 'PUBLISHED')) },
      { name: 'actualArrivalAt', label: 'Giờ đến thực tế (UTC+7)', kind: 'datetime' }, { name: 'actualDepartureAt', label: 'Giờ rời ga thực tế (UTC+7)', kind: 'datetime' }, reasonField,
    ], initial, (v, key) => admin.updateTrip(trip.id, { ...v, boardingStationId: v.boardingStationId || null, cancellationReason: v.cancellationReason || null, loadProfileId: v.loadProfileId || null }, key), { validate: v => {
      if (v.status === 'CANCELLED' && !v.cancellationReason) throw new Error('Cần nhập lý do hủy chuyến.');
      if (['CANCELLED', 'COMPLETED', 'DISRUPTED'].includes(v.status) && v.boardingStatus === 'OPEN') throw new Error('Cần đóng hoặc tạm dừng nhận khách cho trạng thái này.');
      if ((v.actualArrivalAt || v.actualDepartureAt) && !v.boardingStationId) throw new Error('Cần chọn ga khi ghi giờ thực tế.');
    } });
  }
  function allocate(trip: Trip) {
    editor.open(`Gán đoàn tàu · ${trip.tripCode}`, [
      { name: 'trainsetId', label: 'Đoàn tàu', kind: 'select', required: true, options: entityOptions(trainsets.data?.filter(t => !['MAINTENANCE', 'OUT_OF_SERVICE'].includes(t.status))) },
      { name: 'loadProfileId', label: 'Hồ sơ tải', kind: 'select', options: entityOptions(profiles.data?.filter(p => p.status === 'PUBLISHED')) },
      { name: 'allocatedFrom', label: 'Bắt đầu phân công (UTC+7)', kind: 'datetime' }, { name: 'allocatedTo', label: 'Kết thúc phân công (UTC+7)', kind: 'datetime' }, reasonField,
    ], { trainsetId: trip.activeAllocation?.trainsetId ?? '', loadProfileId: trip.loadProfileId, allocatedFrom: trip.plannedStartAt as string | null, allocatedTo: trip.plannedEndAt as string | null, reason: '' },
    (v, key) => admin.allocate(trip.id, { ...v, loadProfileId: v.loadProfileId || null }, key), { description: 'Khi thay đoàn tàu đang chạy, cần tạm dừng nhận khách trước. Hệ thống kiểm tra trùng lịch và tình trạng bảo trì.' });
  }
  return <section className="page-wrap workspace-page admin-page"><div className="eyebrow">QUẢN TRỊ · LỊCH & CHUYẾN</div><h1>Lịch chạy & chuyến tàu</h1>
    {[lines, stations, calendars, schedules, trainsets, profiles].map((q, i) => <QueryError key={i} query={q} />)}
    <Tabs items={[
      { key: 'calendars', label: 'Lịch dịch vụ', children: <Card extra={<Button type="primary" onClick={createCalendar}>Tạo lịch dịch vụ</Button>}><Table rowKey="id" loading={calendars.isFetching} scroll={{ x: 800 }} dataSource={calendars.data ?? []} columns={[
        { title: 'Mã', dataIndex: 'code' }, { title: 'Tên lịch', dataIndex: 'name' }, { title: 'Loại ngày', dataIndex: 'dayType' }, { title: 'Ngày tuần (1–7)', dataIndex: 'daysOfWeek', render: (days: number[]) => days.join(', ') },
        { title: 'Từ ngày', dataIndex: 'effectiveFrom' }, { title: 'Đến ngày', dataIndex: 'effectiveTo' }, { title: 'Ưu tiên', dataIndex: 'priority' }, { title: 'Trạng thái', dataIndex: 'status', render: statusTag },
      ]} /></Card> },
      { key: 'schedules', label: 'Phiên bản lịch', children: <Card extra={<Button type="primary" disabled={!lines.data || !calendars.data} onClick={createSchedule}>Tạo phiên bản lịch</Button>}><Table rowKey="id" loading={schedules.isFetching} scroll={{ x: 900 }} dataSource={schedules.data ?? []} columns={[
        { title: 'Phiên bản', render: (_, s) => `${s.code} · v${s.version}` }, { title: 'Tuyến', render: (_, s) => lines.data?.find(l => l.id === s.lineId)?.name ?? s.lineId },
        { title: 'Lịch dịch vụ', render: (_, s) => calendars.data?.find(c => c.id === s.serviceCalendarId)?.name ?? s.serviceCalendarId },
        { title: 'Trạng thái', dataIndex: 'status', render: statusTag }, { title: 'Từ (UTC+7)', dataIndex: 'effectiveFrom', render: displayTime }, { title: 'Đến (UTC+7)', dataIndex: 'effectiveTo', render: displayTime },
        { title: 'Duyệt / công bố', render: (_, s) => <VersionActions item={s} path="schedules" editor={editor} publishRequiresChecker /> },
      ]} expandable={{ expandedRowRender: s => <Descriptions items={[{ key: 'creator', label: 'Người tạo', children: s.createdByUserId }, { key: 'approver', label: 'Người duyệt', children: s.approvedByUserId ?? '—' }, { key: 'published', label: 'Công bố (UTC+7)', children: displayTime(s.publishedAt) }]} /> }} /></Card> },
      { key: 'trips', label: 'Chuyến tàu', children: <Card extra={<Button type="primary" disabled={!lines.data || !schedules.data || !trainsets.data || !profiles.data} onClick={createTrip}>Tạo chuyến tàu</Button>}>
        <Space wrap className="admin-toolbar"><Select aria-label="Lọc tuyến chuyến" allowClear placeholder="Tất cả tuyến" value={lineId} onChange={setLineId} options={entityOptions(lines.data)} style={{ width: 240 }} />
          <Input aria-label="Ngày phục vụ" type="date" value={serviceDate} onChange={e => setServiceDate(e.target.value)} style={{ width: 170 }} />
          <Select aria-label="Lọc trạng thái chuyến" allowClear placeholder="Tất cả trạng thái" value={status} onChange={setStatus} style={{ width: 200 }} options={['PLANNED', 'READY', 'IN_SERVICE', 'COMPLETED', 'DELAYED', 'CANCELLED', 'DISRUPTED'].map(value => ({ value, label: value }))} />
        </Space><QueryError query={trips} />
        <Table rowKey="id" loading={trips.isFetching} scroll={{ x: 1000 }} dataSource={trips.data ?? []} columns={[
          { title: 'Chuyến', dataIndex: 'tripCode' }, { title: 'Ngày phục vụ', dataIndex: 'serviceDate' }, { title: 'Chiều', dataIndex: 'direction' },
          { title: 'Khởi hành (UTC+7)', dataIndex: 'plannedStartAt', render: displayTime }, { title: 'Trạng thái', dataIndex: 'status', render: statusTag }, { title: 'Nhận khách', dataIndex: 'boardingStatus', render: statusTag },
          { title: 'Đoàn tàu', render: (_, t) => t.activeAllocation?.trainsetCode ?? 'Chưa gán' },
          { title: 'Thao tác', render: (_, t) => <Space wrap><Button size="small" disabled={!profiles.data} onClick={() => updateTrip(t)}>Cập nhật chuyến</Button><Button size="small" disabled={!trainsets.data || !profiles.data || ['COMPLETED', 'CANCELLED'].includes(t.status)} onClick={() => allocate(t)}>Gán đoàn tàu</Button></Space> },
        ]} expandable={{ expandedRowRender: t => <Table rowKey="id" size="small" pagination={false} dataSource={t.stopTimes} columns={[
          { title: 'Thứ tự', dataIndex: 'sequenceNo' }, { title: 'Ga', dataIndex: 'stationName' }, { title: 'Đến dự kiến (UTC+7)', dataIndex: 'plannedArrivalAt', render: displayTime }, { title: 'Đi dự kiến (UTC+7)', dataIndex: 'plannedDepartureAt', render: displayTime }, { title: 'Dừng (giây)', dataIndex: 'dwellSeconds' },
        ]} /> }} />
      </Card> },
      { key: 'fleet', label: 'Đoàn tàu & hồ sơ tải', children: <AdminFleet /> },
    ]} />{editor.dialog}
  </section>;
}
