import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { ConfigProvider } from 'antd';
import type { ReactNode } from 'react';
import apiClient from '../src/lib/axios';
import { adminApi } from '../src/api/endpoints';
import type { UpsertLineGeometryRequest } from '../src/api/types';
import { useSessionStore } from '../src/app/session-store';
import { AdminAccountsWorkspace } from '../src/features/dashboard/admin/AdminAccounts';
import { AdminNetworkWorkspace } from '../src/features/dashboard/admin/AdminNetwork';
import { AdminCatalogWorkspace } from '../src/features/dashboard/admin/AdminCatalog';
import { AdminSchedulesWorkspace } from '../src/features/dashboard/admin/AdminSchedules';
import { AdminNoticesWorkspace } from '../src/features/dashboard/admin/AdminNotices';
import { AdminOperationsWorkspace } from '../src/features/dashboard/admin/AdminOperations';
import { AdminFleet } from '../src/features/dashboard/admin/AdminFleet';
import { AdminReportsWorkspace } from '../src/features/dashboard/AdminWorkspaces';
import { AccessGate } from '../src/app/AccessGate';

// These tests exercise the actual API client and DTO serialization at the HTTP
// adapter boundary. No database writes or external backend calls are performed.
type Request = { method: string; path: string; body: Record<string, unknown>; params: Record<string, unknown>; key?: string };
let requests: Request[];
let data: Record<string, unknown>;
let failure: ((request: Request) => { status: number; code: string; detail: string } | undefined) | undefined;
let client: QueryClient;
const originalAdapter = apiClient.defaults.adapter;
const line = { id: 'line-1', code: 'L1', name: 'Tuyến số 1', status: 'ACTIVE', openedOn: null, stops: [
  { id: 'stop-1', stationId: 'station-1', stationCode: 'S1', stationName: 'Ga đầu', direction: 0, sequenceNo: 1, distanceFromOriginM: 0, travelTimeSeconds: 0 },
  { id: 'stop-2', stationId: 'station-2', stationCode: 'S2', stationName: 'Ga cuối', direction: 0, sequenceNo: 2, distanceFromOriginM: 1000, travelTimeSeconds: 120 },
] };
const product = { id: 'product-1', code: 'SINGLE', name: 'Vé lượt', productType: 'SINGLE_TRIP', status: 'ACTIVE', expiryRule: 'SINGLE_JOURNEY', durationValue: null, durationUnit: null, latestActivationInterval: null, requiresNamedHolder: true, capacityControlled: false };
const fare = { id: 'fare-1', code: 'PRICE-1', scopeKey: 'DEFAULT', version: 1, status: 'DRAFT', createdByUserId: 'other-admin', approvedByUserId: null, effectiveFrom: '2027-01-01T00:00:00Z', effectiveTo: null, entries: [] };
const notice = { id: 'notice-1', code: 'N1', title: 'Điều chỉnh lịch chạy', content: '<script>window.bad = true</script> Thông báo tại ga', audience: 'PUBLIC', status: 'DRAFT', emergencyTemplate: false, validFrom: '2027-01-01T00:00:00Z', validTo: null, isCurrentlyEffective: false, createdByUserId: 'other-admin', approvedByUserId: null, publishedByUserId: null };
const trip = { id: 'trip-1', tripCode: 'TRIP-1', lineId: 'line-1', scheduleVersionId: 'schedule-1', serviceDate: '2027-01-01', direction: 0,
  plannedStartAt: '2027-01-01T00:00:00Z', plannedEndAt: '2027-01-01T01:00:00Z', status: 'PLANNED', boardingStationId: 'station-1', boardingStatus: 'OPEN', loadProfileId: null, cancellationReason: null, activeAllocation: null,
  stopTimes: [{ id: 'time-1', stationId: 'station-1', stationName: 'Ga đầu', stationCode: 'S1', sequenceNo: 1, plannedArrivalAt: '2027-01-01T00:00:00Z', plannedDepartureAt: '2027-01-01T00:00:00Z', dwellSeconds: 0 }] };

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', { writable: true, value: (query: string) => ({ matches: false, media: query, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  const computed = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation(element => computed(element));
});
beforeEach(() => {
  requests = []; failure = undefined;
  data = {
    accounts: { items: [{ userId: 'passenger-1', email: 'passenger@example.test', fullName: 'Hành khách A', status: 'ACTIVE', roles: ['Passenger'] }], total: 21, page: 1, pageSize: 20 },
    roles: [{ code: 'Passenger', name: 'Passenger', permissions: [] }, { code: 'StationStaff', name: 'Ticket Inspector', permissions: [] }, { code: 'Admin', name: 'Administrator', permissions: [] }],
    lines: [line], stations: [{ id: 'station-1', code: 'S1', name: 'Ga đầu', stationType: 'ELEVATED', status: 'ACTIVE', latitude: 21, longitude: 105, minTransferSeconds: 120 }, { id: 'station-2', code: 'S2', name: 'Ga cuối', stationType: 'ELEVATED', status: 'ACTIVE', latitude: 22, longitude: 105, minTransferSeconds: 120 }],
    'api/v1/metro/map': { lines: [{ ...line, color: '#009B77' }], stations: [], geometries: [] },
    products: [product], fares: [fare], 'eligibility-policies': [{ ...fare, id: 'policy-1', code: 'STUDENT10', beneficiaryGroup: 'STUDENT', discountType: 'PERCENT', discountValue: 10, eligibleProductCodes: ['SINGLE'], requiredEvidenceTypes: [] }],
    'schedules/calendars': [{ id: 'calendar-1', code: 'DAILY', name: 'Hằng ngày', dayType: 'WEEKDAY', daysOfWeek: [1, 2, 3, 4, 5], effectiveFrom: '2027-01-01', effectiveTo: null, priority: 0, status: 'PUBLISHED' }],
    schedules: [{ ...fare, id: 'schedule-1', code: 'SCHEDULE-1', lineId: 'line-1', serviceCalendarId: 'calendar-1' }], trips: [trip],
    'trip-load/trainsets': [{ id: 'trainset-1', code: 'TRAIN-1', status: 'AVAILABLE', depotCode: null, totalCarMaxLoadKg: 18000, cars: [] }],
    'trip-load/profiles': [], 'trip-load': [{ plannedTripId: 'trip-1', tripCode: 'TRIP-1', serviceDate: '2027-01-01', boardingStatus: 'OPEN', observedLoadKg: null, observedAt: null, maxLoadKg: 18000, loadStatus: 'NO_DATA' }],
    notices: [notice], 'passengers/passenger-1': { userId: 'passenger-1', email: 'passenger@example.test', fullName: 'Hành khách A', birthDate: '2000-01-01', phoneNumber: '****1234', status: 'ACTIVE', citizenId: '****5678', bankAccount: '****9012', bankCode: 'BANK', eligibility: [] },
  };
  apiClient.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    const path = config.url!.replace('/api/v1/admin/', '').replace(/^\//, '');
    const request: Request = { method: config.method!, path, params: config.params ?? {}, body: config.data ? JSON.parse(config.data) : {}, key: config.headers.get('Idempotency-Key') as string | undefined };
    requests.push(request);
    const error = failure?.(request);
    const payload = data[path];
    const responseData = typeof payload === 'function' ? (payload as (request: Request) => unknown)(request) : payload;
    const response = { data: error ?? (request.method === 'get' ? responseData : { id: 'saved' }), status: error?.status ?? 200, statusText: 'OK', headers: {}, config };
    if (error) throw new AxiosError('Request failed', undefined, config, undefined, response);
    if (request.method === 'get' && !(path in data)) throw new Error(`Unexpected GET ${path}`);
    return response;
  };
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  useSessionStore.setState({ accessToken: 'test-token', refreshToken: 'test-refresh', user: { userId: 'admin-1', fullName: 'Admin', email: 'admin@example.test', roles: ['Passenger', 'Admin'], profileStatus: 'ACTIVE' } });
});
afterEach(async () => { await act(async () => { client.clear(); useSessionStore.getState().clearSession(); }); apiClient.defaults.adapter = originalAdapter; vi.useRealTimers(); });
function mount(component: ReactNode) {
  return render(<ConfigProvider theme={{ token: { motion: false } }}><QueryClientProvider client={client}><MemoryRouter>{component}</MemoryRouter></QueryClientProvider></ConfigProvider>);
}
function fill(label: string, value: string) { fireEvent.change(screen.getByLabelText(label), { target: { value } }); }
async function choose(label: string, option: string) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label, exact: true }));
  const matches = await screen.findAllByText(option, { exact: true });
  fireEvent.click(matches.at(-1)!);
}
function button(name: string) { return screen.getByText(name, { exact: true }).closest('button')!; }
function save() { fireEvent.click(button('Xác nhận lưu')); }
const writes = () => requests.filter(r => r.method !== 'get');

describe('FE-07 administration', () => {
  it.each([
    ['2026-12-31T17:30:00Z', '2027-01-01', '2026-12-25'],
    ['2027-01-01T00:30:00Z', '2027-01-01', '2026-12-25'],
  ])('uses Vietnam dates for report requests at %s', async (now, today, weekAgo) => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(now));
    data['api/v1/reports/revenue'] = { totals: {}, lineRows: [], passengerUsage: { validEntryCount: 0, validExitCount: 0, uniquePassengerAccountCount: 0 }, rows: [] };
    data['api/v1/reports/tickets'] = { totals: {} };
    const view = mount(<AdminReportsWorkspace />);
    const dates = view.container.querySelectorAll('input[type="date"]');
    expect(dates[0]).toHaveValue(weekAgo); expect(dates[1]).toHaveValue(today);
    await waitFor(() => expect(requests.find(r => r.path === 'api/v1/reports/revenue')).toMatchObject({ params: { from: weekAgo, to: today } }));
    expect(requests.some(r => r.path === 'api/v1/reports/tickets')).toBe(false);
    fireEvent.click(screen.getByRole('tab', { name: 'Báo cáo vé' }));
    await waitFor(() => expect(requests.find(r => r.path === 'api/v1/reports/tickets')).toMatchObject({ params: { from: weekAgo, to: today } }));
  });

  it('renders the revenue chart and daily table from the report API response', async () => {
    data['api/v1/reports/revenue'] = {
      from: '2026-11-30', to: '2026-12-07', timezone: 'Asia/Ho_Chi_Minh', dataAsOf: '2026-12-07T08:00:00Z',
      totals: { actualCollectedMinor: 50000, validPaidOrderValueMinor: 50000, incorrectOrExcessCollectedMinor: 0, successfulRefundMinor: 0, pendingRefundMinor: 0, netCashflowMinor: 50000, paymentCount: 1 },
      lineRows: [], passengerUsage: { validEntryCount: 0, validExitCount: 0, uniquePassengerAccountCount: 0 },
      rows: [{ businessDate: '2026-12-07', paymentCount: 1, actualCollectedMinor: 50000, validPaidOrderValueMinor: 50000, incorrectOrExcessCollectedMinor: 0, successfulRefundMinor: 0, pendingRefundMinor: 0, netCashflowMinor: 50000 }],
    };
    data['api/v1/reports/tickets'] = {
      from: '2026-11-30', to: '2026-12-07', timezone: 'Asia/Ho_Chi_Minh', dataAsOf: '2026-12-07T08:00:00Z',
      totals: { readyTicketCount: 2, pendingIssuanceTicketCount: 0, freeOrderCount: 0, paidOrderCount: 1 }, page: 1, pageSize: 20, totalRows: 0, rows: [],
    };

    const view = mount(<AdminReportsWorkspace />);

    expect(await screen.findByText('Chi tiết doanh thu theo ngày')).toBeInTheDocument();
    expect(screen.getAllByText('50.000 ₫').length).toBeGreaterThan(0);
    expect(screen.getByText('07/12/2026')).toBeInTheDocument();
    expect(view.container.querySelector('.report-chart')).not.toBeNull();
    expect(requests.some(request => request.path === 'api/v1/reports/revenue')).toBe(true);
  });

  it('applies the selected line and ticket product to revenue and ticket reports', async () => {
    data['api/v1/reports/revenue'] = { from: '2026-11-30', to: '2026-12-07', timezone: 'Asia/Ho_Chi_Minh', dataAsOf: '2026-12-07T08:00:00Z', totals: {}, lineRows: [], passengerUsage: { validEntryCount: 0, validExitCount: 0, uniquePassengerAccountCount: 0 }, rows: [] };
    data['api/v1/reports/tickets'] = { from: '2026-11-30', to: '2026-12-07', timezone: 'Asia/Ho_Chi_Minh', dataAsOf: '2026-12-07T08:00:00Z', totals: {}, page: 1, pageSize: 20, totalRows: 0, rows: [] };
    mount(<AdminReportsWorkspace />);
    await screen.findByText('Chưa có dữ liệu báo cáo');

    await choose('Tuyến', 'L1 · Tuyến số 1');
    await choose('Sản phẩm vé', 'SINGLE · Vé lượt');
    fireEvent.click(button('Áp dụng'));

    await waitFor(() => {
      const revenueRequest = requests.filter(request => request.path === 'api/v1/reports/revenue').at(-1);
      expect(revenueRequest?.params).toMatchObject({ lineId: 'line-1', ticketProductId: 'product-1' });
    });
    expect(requests.some(request => request.path === 'api/v1/reports/tickets')).toBe(false);
    fireEvent.click(screen.getByRole('tab', { name: 'Báo cáo vé' }));
    await waitFor(() => {
      const ticketRequest = requests.filter(request => request.path === 'api/v1/reports/tickets').at(-1);
      expect(ticketRequest?.params).toMatchObject({ lineId: 'line-1', ticketProductId: 'product-1', page: 1, pageSize: 20 });
    });
  });

  it('requests the next ticket page and renders the matching server page', async () => {
    data['api/v1/reports/revenue'] = { totals: {}, lineRows: [], passengerUsage: { validEntryCount: 0, validExitCount: 0, uniquePassengerAccountCount: 0 }, rows: [] };
    data['api/v1/reports/tickets'] = (request: Request) => {
      const page = Number(request.params.page ?? 1);
      return {
        from: '2026-11-30', to: '2026-12-07', timezone: 'Asia/Ho_Chi_Minh', dataAsOf: '2026-12-07T08:00:00Z',
        totals: { readyTicketCount: 21, pendingIssuanceTicketCount: 0, freeOrderCount: 0, paidOrderCount: 21 },
        page, pageSize: 20, totalRows: 21,
        rows: [{ ticketId: `ticket-${page}`, ticketCode: `TICKET-PAGE-${page}`, issuedAt: '2026-12-07T02:00:00Z', ticketProductId: 'product-1', lineId: 'line-1', ticketStatus: 'ACTIVE', issuanceStatus: 'READY', isFreeOrder: false }],
      };
    };

    mount(<AdminReportsWorkspace />);
    await screen.findByText('Chưa có dữ liệu báo cáo');
    fireEvent.click(screen.getByRole('tab', { name: 'Báo cáo vé' }));

    expect(await screen.findByText('TICKET-PAGE-1')).toBeInTheDocument();
    await waitFor(() => expect(requests.filter(r => r.path === 'api/v1/reports/tickets').at(-1)?.params).toMatchObject({ page: 1, pageSize: 20 }));

    fireEvent.click(within(screen.getByTitle('2')).getByText('2'));

    expect(await screen.findByText('TICKET-PAGE-2')).toBeInTheDocument();
    expect(screen.queryByText('TICKET-PAGE-1')).not.toBeInTheDocument();
    await waitFor(() => expect(requests.filter(r => r.path === 'api/v1/reports/tickets').at(-1)?.params).toMatchObject({ page: 2, pageSize: 20 }));
  });

  it('exports revenue CSV only after an audit purpose is entered', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-07T05:00:00Z'));
    data['api/v1/reports/revenue'] = { from: '2026-11-30', to: '2026-12-07', timezone: 'Asia/Ho_Chi_Minh', dataAsOf: '2026-12-07T08:00:00Z', totals: {}, lineRows: [], passengerUsage: { validEntryCount: 0, validExitCount: 0, uniquePassengerAccountCount: 0 }, rows: [] };
    data['api/v1/reports/tickets'] = { from: '2026-11-30', to: '2026-12-07', timezone: 'Asia/Ho_Chi_Minh', dataAsOf: '2026-12-07T08:00:00Z', totals: {}, page: 1, pageSize: 20, totalRows: 0, rows: [] };
    data['api/v1/reports/revenue/export'] = new Blob(['businessDate,netCashflowMinor\n2026-12-07,50000'], { type: 'text/csv' });
    const createObjectUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:report-csv');
    const revokeObjectUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const downloadClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      mount(<AdminReportsWorkspace />);
      await screen.findByText('Chưa có dữ liệu báo cáo');
      fireEvent.click(button('Xuất CSV'));
      fill('Mục đích xuất CSV', 'Đối soát doanh thu');
      fireEvent.click(button('OK'));

      await waitFor(() => {
        const exportRequest = requests.find(request => request.path === 'api/v1/reports/revenue/export');
        expect(exportRequest?.params).toMatchObject({ from: '2026-11-30', to: '2026-12-07', purpose: 'Đối soát doanh thu' });
      });
      expect(createObjectUrl).toHaveBeenCalled();
    } finally {
      createObjectUrl.mockRestore();
      revokeObjectUrl.mockRestore();
      downloadClick.mockRestore();
    }
  });

  it('searches and paginates accounts using backend search, and requires an explicit reason for roles', async () => {
    mount(<AdminAccountsWorkspace />);
    await screen.findByText('Hành khách A');
    fill('Tìm tài khoản', 'passenger');
    await waitFor(() => expect(requests.some(r => r.params.search === 'passenger' && r.params.page === 1)).toBe(true));
    fireEvent.click(within(screen.getByTitle('2')).getByText('2'));
    await waitFor(() => expect(requests.some(r => r.path === 'accounts' && r.params.page === 2)).toBe(true));
    fireEvent.click(button('Phân quyền'));
    await choose('Vai trò', 'Ticket Inspector'); save();
    await screen.findByText('Vui lòng nhập lý do thay đổi.');
    expect(writes()).toHaveLength(0);
    fill('Lý do thay đổi', 'Phân công nhân viên nhà ga'); save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ method: 'put', path: 'accounts/passenger-1/roles', body: { roles: ['Passenger', 'StationStaff'], reason: 'Phân công nhân viên nhà ga' } });
  });

  it('shows masked passenger fields and clears previous details when the target or purpose changes', async () => {
    mount(<AdminAccountsWorkspace focusPassenger />);
    fill('Mã tài khoản hành khách', 'passenger-1'); fireEvent.click(button('Tra cứu'));
    expect(await screen.findByText('****5678')).toBeInTheDocument();
    expect(requests.find(r => r.path === 'passengers/passenger-1')?.params.purpose).toBe('SUPPORT_CASE');
    fill('Mã tài khoản hành khách', 'missing');
    expect(screen.queryByText('****5678')).not.toBeInTheDocument();
    failure = r => r.path === 'passengers/missing' ? { status: 404, code: 'PASSENGER_NOT_FOUND', detail: 'Không tìm thấy hành khách' } : undefined;
    fireEvent.click(button('Tra cứu'));
    expect(await screen.findByText(/PASSENGER_NOT_FOUND/)).toBeInTheDocument();
    expect(screen.queryByText('****9012')).not.toBeInTheDocument();
  });

  it('preserves the session on LAST_ACTIVE_ADMIN and clears it after a successful self-lock', async () => {
    data.accounts = { items: [{ userId: 'admin-1', email: 'admin@example.test', fullName: 'Admin', status: 'ACTIVE', roles: ['Passenger', 'Admin'] }], total: 1, page: 1, pageSize: 20 };
    mount(<AdminAccountsWorkspace />);
    fireEvent.click((await screen.findByText('Khóa', { exact: true })).closest('button')!);
    fill('Lý do thay đổi', 'Tạm khóa tài khoản');
    failure = r => r.method === 'put' ? { status: 409, code: 'LAST_ACTIVE_ADMIN', detail: 'Cần giữ một quản trị viên hoạt động' } : undefined;
    save(); await screen.findByText(/LAST_ACTIVE_ADMIN/);
    expect(useSessionStore.getState().accessToken).toBe('test-token');
    failure = undefined; save();
    await waitFor(() => expect(useSessionStore.getState().accessToken).toBeNull());
  });

  it('updates passenger identity with a reason and keeps the email out of the update payload', async () => {
    mount(<AdminAccountsWorkspace focusPassenger />);
    fill('Mã tài khoản hành khách', 'passenger-1'); fireEvent.click(button('Tra cứu'));
    fireEvent.click((await screen.findByText('Sửa thông tin hành khách', { exact: true })).closest('button')!);
    fill('Họ tên', 'Hành khách đã sửa'); fill('Ngày sinh', '2001-05-03'); fill('Lý do thay đổi', 'Đối chiếu thông tin'); save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ path: 'passengers/passenger-1', body: { fullName: 'Hành khách đã sửa', birthDate: '2001-05-03', reason: 'Đối chiếu thông tin' } });
    expect(writes()[0].body).not.toHaveProperty('email');
  });

  it('saves directional line stops with contiguous sequence numbers and retains idempotency on retry', async () => {
    mount(<AdminNetworkWorkspace />);
    fireEvent.click((await screen.findByText('Cấu hình ga', { exact: true })).closest('button')!);
    const distances = screen.getAllByLabelText('Khoảng cách từ đầu tuyến (m)');
    fireEvent.change(distances[1], { target: { value: '1250' } });
    fill('Lý do thay đổi', 'Điều chỉnh khoảng cách');
    let attempts = 0;
    failure = r => r.method === 'put' && ++attempts === 1 ? { status: 503, code: 'TEMPORARY_FAILURE', detail: 'Thử lại' } : undefined;
    save(); await screen.findByText(/TEMPORARY_FAILURE/); save();
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[0].key).toBeTruthy(); expect(writes()[1].key).toBe(writes()[0].key);
    expect(writes()[1]).toMatchObject({ method: 'put', path: 'lines/line-1/stations', body: { direction: 0, stops: [
      { stationId: 'station-1', sequenceNo: 1, distanceFromOriginM: 0, travelTimeSeconds: 0 },
      { stationId: 'station-2', sequenceNo: 2, distanceFromOriginM: 1250, travelTimeSeconds: 120 },
    ] } });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(requests.filter(r => r.path === 'lines' && r.method === 'get').length).toBeGreaterThan(1);
  });

  it('creates a station with coordinates and nonnegative transfer time', async () => {
    mount(<AdminNetworkWorkspace />);
    fireEvent.click(screen.getByRole('tab', { name: 'Nhà ga' }));
    fireEvent.click(button('Thêm ga'));
    fill('Mã ga', 'S3'); fill('Tên ga', 'Ga mới'); fill('Vĩ độ', '21.015'); fill('Kinh độ', '105.8001'); fill('Lý do thay đổi', 'Mở rộng mạng lưới'); save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ method: 'post', path: 'stations', body: { code: 'S3', name: 'Ga mới', latitude: 21.015, longitude: 105.8001, minTransferSeconds: 120, status: 'PLANNED' } });
  });

  it('requires a reason and a hex color before sending the backend color request', async () => {
    mount(<AdminNetworkWorkspace />);
    fireEvent.click((await screen.findByText('Màu bản đồ', { exact: true })).closest('button')!);
    fill('Màu tuyến (#RRGGBB)', '#AABBCC'); save();
    await screen.findByText('Vui lòng nhập lý do thay đổi.');
    expect(writes()).toHaveLength(0);

    fill('Lý do thay đổi', 'Điều chỉnh màu tuyến trên bản đồ');
    fill('Màu tuyến (#RRGGBB)', 'red'); save();
    await screen.findByText('Màu phải theo dạng #RRGGBB.');
    expect(writes()).toHaveLength(0);

    fill('Màu tuyến (#RRGGBB)', '#AABBCC'); save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ method: 'put', path: 'metro/lines/line-1/color', body: { color: '#AABBCC', reason: 'Điều chỉnh màu tuyến trên bản đồ' } });
    expect(writes()[0].key).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(requests.filter(r => r.path === 'api/v1/metro/map' && r.method === 'get').length).toBeGreaterThan(1);
  });

  it('reuses the color request idempotency key when retrying an uncertain write', async () => {
    mount(<AdminNetworkWorkspace />);
    fireEvent.click((await screen.findByText('Màu bản đồ', { exact: true })).closest('button')!);
    fill('Màu tuyến (#RRGGBB)', '#112233'); fill('Lý do thay đổi', 'Cập nhật màu đã kiểm tra');
    let attempts = 0;
    failure = request => request.path.endsWith('/color') && request.method === 'put' && ++attempts === 1
      ? { status: 503, code: 'TEMPORARY_FAILURE', detail: 'Thử lại' } : undefined;
    save(); await screen.findByText(/TEMPORARY_FAILURE/); save();
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[0].key).toBeTruthy();
    expect(writes()[1].key).toBe(writes()[0].key);
    expect(writes()[1].body).toEqual(writes()[0].body);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('sends nested GeoJSON with source, notes, reason and an idempotency key', async () => {
    const body: UpsertLineGeometryRequest = {
      direction: 1, geometry: { type: 'LineString', coordinates: [[105.8, 21.01], [105.81, 21.02]] },
      source: 'MANUAL_VALIDATED', notes: 'Đã đối chiếu hình học đường ray', reason: 'Cập nhật đường tuyến đã xác minh',
    };
    await adminApi.updateLineGeometry('line-1', body, 'geometry-update-1');
    expect(writes()).toHaveLength(1);
    expect(writes()[0]).toMatchObject({ method: 'put', path: 'metro/lines/line-1/geometry', key: 'geometry-update-1', body: {
      direction: 1, geometry: { type: 'LineString', coordinates: [[105.8, 21.01], [105.81, 21.02]] },
      source: 'MANUAL_VALIDATED', notes: 'Đã đối chiếu hình học đường ray', reason: 'Cập nhật đường tuyến đã xác minh',
    } });
    expect(writes()[0].body).not.toHaveProperty('coordinates');
  });

  it.each([
    { name: 'line only', lineId: 'line-1', trainsetId: null },
    { name: 'trainset only', lineId: null, trainsetId: 'trainset-1' },
    { name: 'both line and trainset', lineId: 'line-1', trainsetId: 'trainset-1' },
  ])('requires a load profile scope and accepts $name', async ({ lineId, trainsetId }) => {
    mount(<AdminFleet />);
    await screen.findByText('TRAIN-1');
    fireEvent.click(button('Tạo hồ sơ tải'));
    fill('Mã hồ sơ', 'LOAD-NEW'); fill('Lý do thay đổi', 'Cấu hình giới hạn tải');
    if (lineId && !trainsetId) {
      save(); await screen.findByText('Vui lòng chọn ít nhất một tuyến hoặc đoàn tàu.');
      expect(writes()).toHaveLength(0);
    }
    if (lineId) await choose('Tuyến', 'L1 — Tuyến số 1');
    if (trainsetId) await choose('Đoàn tàu', 'TRAIN-1');
    save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ method: 'post', path: 'trip-load/profiles', body: { code: 'LOAD-NEW', lineId, trainsetId, maxLoadKg: 18000, reason: 'Cấu hình giới hạn tải' } });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('serializes WEEK product duration and blocks incompatible expiry rules', async () => {
    mount(<AdminCatalogWorkspace tab="products" />);
    fireEvent.click(button('Thêm loại vé'));
    fill('Mã loại vé', 'WEEK'); fill('Tên loại vé', 'Vé tuần'); await choose('Loại', 'WEEK'); fill('Lý do thay đổi', 'Thêm vé tuần'); save();
    await screen.findByText('Quy tắc hết hạn không phù hợp với loại vé.'); expect(writes()).toHaveLength(0);
    await choose('Quy tắc hết hạn', 'ELAPSED_DURATION'); save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0].body).toMatchObject({ productType: 'WEEK', durationValue: 7, durationUnit: 'DAY', expiryRule: 'ELAPSED_DURATION', capacityControlled: false });
  });

  it('converts UTC+7 input to UTC and keeps edits in the dialog after a backend conflict', async () => {
    mount(<AdminCatalogWorkspace tab="fares" />);
    fireEvent.click(button('Tạo phiên bản giá'));
    fill('Mã phiên bản', 'PRICE-NEW'); fill('Hiệu lực từ (UTC+7)', '2027-01-01T07:30'); fill('Hiệu lực đến (UTC+7, không bao gồm mốc này)', '2027-02-01T07:30'); fill('Lý do thay đổi', 'Điều chỉnh giá');
    failure = r => r.method === 'post' ? { status: 409, code: 'FARE_VERSION_WINDOW_OVERLAP', detail: 'Khoảng hiệu lực bị chồng lấn' } : undefined;
    save(); await screen.findByText(/FARE_VERSION_WINDOW_OVERLAP/);
    expect(screen.getByLabelText('Mã phiên bản')).toHaveValue('PRICE-NEW');
    expect(writes()[0].body).toMatchObject({ effectiveFrom: '2027-01-01T00:30:00.000Z', effectiveTo: '2027-02-01T00:30:00.000Z' });
    fill('Lý do thay đổi', 'Điều chỉnh giá lần hai'); save();
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1].key).not.toBe(writes()[0].key);
  });

  it('disables self-approval and self-publication of fare versions', async () => {
    data.fares = [{ ...fare, status: 'APPROVED', createdByUserId: 'admin-1' }];
    mount(<AdminCatalogWorkspace tab="fares" />);
    await screen.findByText('PRICE-1 · v1');
    expect(button('Duyệt')).toBeDisabled();
    expect(button('Công bố')).toBeDisabled();
  });

  it('renders actual policy group/value fields and submits approval with the supplied reason', async () => {
    mount(<AdminCatalogWorkspace tab="eligibility" />);
    await screen.findByText('STUDENT10 · v1'); expect(screen.getByText('10 %')).toBeInTheDocument(); expect(screen.getByText('STUDENT')).toBeInTheDocument();
    fireEvent.click(button('Duyệt')); fill('Lý do thay đổi', 'Đã kiểm tra chính sách'); save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ path: 'eligibility-policies/policy-1/approve', body: { reason: 'Đã kiểm tra chính sách' } });
  });

  it('creates calendars with numeric days and versioned schedules', async () => {
    mount(<AdminSchedulesWorkspace />);
    fireEvent.click(button('Tạo lịch dịch vụ'));
    fill('Mã lịch', 'WKD'); fill('Tên lịch', 'Lịch trong tuần'); fill('Lý do thay đổi', 'Bổ sung lịch'); save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ path: 'schedules/calendars', body: { daysOfWeek: [1, 2, 3, 4, 5], status: 'PUBLISHED' } });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('tab', { name: 'Phiên bản lịch' }));
    expect(await screen.findByText('SCHEDULE-1 · v1')).toBeInTheDocument();
  });

  it('displays a Vietnam schedule default and submits the same instant in UTC', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-31T17:30:00Z'));
    mount(<AdminSchedulesWorkspace />);
    fireEvent.click(screen.getByRole('tab', { name: 'Phiên bản lịch' }));
    await screen.findByText('SCHEDULE-1 · v1');
    fireEvent.click(button('Tạo phiên bản lịch'));
    expect(screen.getByLabelText('Hiệu lực từ (UTC+7)')).toHaveValue('2027-01-01T00:30');
    fill('Mã phiên bản lịch', 'SCHEDULE-2'); await choose('Tuyến', 'L1 — Tuyến số 1'); await choose('Lịch dịch vụ', 'DAILY — Hằng ngày');
    fill('Lý do thay đổi', 'Thêm lịch'); save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ path: 'schedules', body: { effectiveFrom: '2026-12-31T17:30:00.000Z' } });
  });

  it('creates a trip using Vietnam defaults and the chosen schedule, requesting generated stop times', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-31T17:30:00Z'));
    mount(<AdminSchedulesWorkspace />);
    fireEvent.click(screen.getByRole('tab', { name: 'Chuyến tàu' }));
    await screen.findByText('TRIP-1'); fireEvent.click(button('Tạo chuyến tàu'));
    expect(screen.getByLabelText('Ngày phục vụ (UTC+7)')).toHaveValue('2027-01-01');
    expect(screen.getByLabelText('Khởi hành dự kiến (UTC+7)')).toHaveValue('2027-01-01T00:30');
    expect(screen.getByLabelText('Kết thúc dự kiến (UTC+7)')).toHaveValue('2027-01-01T01:30');
    fill('Mã chuyến', 'TRIP-2'); await choose('Tuyến', 'L1 — Tuyến số 1'); await choose('Phiên bản lịch', 'SCHEDULE-1 · v1 · DRAFT · L1');
    fill('Lý do thay đổi', 'Thêm chuyến'); save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ path: 'trips', body: { tripCode: 'TRIP-2', scheduleVersionId: 'schedule-1', lineId: 'line-1', direction: 0, serviceDate: '2027-01-01', plannedStartAt: '2026-12-31T17:30:00.000Z', plannedEndAt: '2026-12-31T18:30:00.000Z', stopTimes: null, trainsetId: null } });
  });

  it('serializes manually entered stop times with UTC timestamps and generated sequence numbers', async () => {
    mount(<AdminSchedulesWorkspace />); fireEvent.click(screen.getByRole('tab', { name: 'Chuyến tàu' }));
    await screen.findByText('TRIP-1'); fireEvent.click(button('Tạo chuyến tàu'));
    fill('Mã chuyến', 'MANUAL-1'); await choose('Tuyến', 'L1 — Tuyến số 1'); await choose('Phiên bản lịch', 'SCHEDULE-1 · v1 · DRAFT · L1');
    fill('Ngày phục vụ (UTC+7)', '2027-01-01'); fill('Khởi hành dự kiến (UTC+7)', '2027-01-01T07:00'); fill('Kết thúc dự kiến (UTC+7)', '2027-01-01T08:00');
    fireEvent.click(button('Thêm dòng')); await choose('Ga dừng', 'S1 — Ga đầu');
    fill('Đến ga dự kiến (UTC+7)', '2027-01-01T07:00'); fill('Rời ga dự kiến (UTC+7)', '2027-01-01T07:01'); fill('Thời gian dừng (giây)', '60'); fill('Lý do thay đổi', 'Giờ dừng đã kiểm tra'); save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0].body.stopTimes).toEqual([{ stationId: 'station-1', sequenceNo: 1, plannedArrivalAt: '2027-01-01T00:00:00.000Z', plannedDepartureAt: '2027-01-01T00:01:00.000Z', dwellSeconds: 60 }]);
  }, 15000);

  it('previews escaped notice content before publication, then expires a published notice', async () => {
    data.notices = [{ ...notice, status: 'APPROVED' }];
    mount(<AdminNoticesWorkspace />);
    fireEvent.click((await screen.findByText('Công bố', { exact: true })).closest('button')!);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(notice.content)).toBeInTheDocument(); expect(dialog.querySelector('script')).toBeNull();
    fill('Lý do thay đổi', 'Đã kiểm tra thông báo');
    data.notices = [{ ...notice, status: 'PUBLISHED', isCurrentlyEffective: true }]; save();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(button('Kết thúc')); fill('Lý do thay đổi', 'Đã kết thúc thay đổi lịch'); save();
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]).toMatchObject({ path: 'notices/notice-1/cancel', body: { expire: true } });
  });

  it('rejects invalid notice windows before sending a write', async () => {
    mount(<AdminNoticesWorkspace />); fireEvent.click(button('Soạn thông báo'));
    fill('Mã thông báo', 'N2'); fill('Tiêu đề', 'Thông báo'); fill('Nội dung', 'Nội dung mới'); fill('Hiển thị từ (UTC+7)', '2027-02-01T08:00'); fill('Hiển thị đến (UTC+7, không bao gồm mốc này)', '2027-01-01T08:00'); fill('Lý do thay đổi', 'Soạn mới'); save();
    await screen.findByText('Mốc kết thúc phải sau mốc bắt đầu.'); expect(writes()).toHaveLength(0);
  });

  it('records a full load in kg through BE-13 without treating zero as missing', async () => {
    mount(<AdminOperationsWorkspace />); fireEvent.click((await screen.findByText('Ghi tải trọng', { exact: true })).closest('button')!);
    fill('Tải thực đo (kg)', '18000.1'); fill('Lý do thay đổi', 'Đo tại ga'); save();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ path: 'trip-load/observations', body: { plannedTripId: 'trip-1', observedLoadKg: 18000.1, note: 'Đo tại ga' } });
  });

  it('does not query admin data for a passenger denied by the route guard', async () => {
    useSessionStore.setState({ user: { userId: 'passenger-1', email: 'p@example.test', fullName: 'Passenger', roles: ['Passenger'], profileStatus: 'ACTIVE' } });
    mount(<Routes><Route path="/" element={<AccessGate roles={['Admin']}><AdminAccountsWorkspace /></AccessGate>} /><Route path="/unauthorized" element={<p>Không có quyền quản trị</p>} /></Routes>);
    await screen.findByText('Không có quyền quản trị');
    expect(requests).toHaveLength(0); expect(screen.queryByText('Tài khoản & phân quyền')).not.toBeInTheDocument();
  });

  it('shows backend permission failures with a retry action instead of presenting a successful empty list', async () => {
    failure = r => r.path === 'accounts' ? { status: 403, code: 'ADMIN_REQUIRED', detail: 'An active administrator is required.' } : undefined;
    mount(<AdminAccountsWorkspace />);
    expect(await screen.findByText(/ADMIN_REQUIRED/)).toBeInTheDocument();
    expect(button('Thử lại')).toBeInTheDocument();
    expect(screen.queryByText('Hành khách A')).not.toBeInTheDocument();
  });
});
