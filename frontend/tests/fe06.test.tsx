import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GateScannerWorkspace, StaffLookupWorkspace, StaffQrSupportWorkspace } from '../src/features/staff/StaffWorkspaces';
import apiClient from '../src/lib/axios';

const qrReader = vi.hoisted(() => ({ loadQrDecoder: vi.fn(), readQrImage: vi.fn() }));
vi.mock('../src/features/staff/qr-reader', () => ({
  loadQrDecoder: qrReader.loadQrDecoder,
  readQrImage: qrReader.readQrImage,
}));

const originalAdapter = apiClient.defaults.adapter;
const OriginalUrl = globalThis.URL;
const stationId = '00000000-0000-4000-8000-000000000011';
const tripId = '00000000-0000-4000-8000-000000000012';
const ticketId = '00000000-0000-4000-8000-000000000013';
const challengeId = '00000000-0000-4000-8000-000000000014';
const qrSample = 'fixture-qr-not-a-real-ticket';

type Request = { url: string; method: string; key?: string; body: Record<string, unknown>; params?: Record<string, string> };
let requests: Request[];
let client: QueryClient;
const createUrl = vi.fn(() => 'blob:verified-staff-qr');
const revokeUrl = vi.fn();

beforeEach(() => {
  requests = [];
  vi.clearAllMocks();
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('URL', class extends OriginalUrl {
    static createObjectURL = createUrl;
    static revokeObjectURL = revokeUrl;
  });
});

afterEach(() => {
  client?.clear();
  apiClient.defaults.adapter = originalAdapter;
  vi.unstubAllGlobals();
});

function mount(node: ReactNode, respond: (request: Request) => unknown, deviceResponse?: (request: Request) => unknown,
  tripResponse?: (request: Request) => unknown) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  apiClient.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    const request: Request = {
      url: config.url!, method: config.method!, key: config.headers.get('Idempotency-Key') as string | undefined,
      body: config.data ? JSON.parse(config.data) : {},
      params: config.params,
    };
    requests.push(request);
    const data = request.url === '/api/v1/gate/devices'
      ? deviceResponse ? deviceResponse(request) : { items: [{ id: 'fixture-device', stationId: request.params?.stationId,
        code: 'FIXTURE-GATE', name: 'Cổng Fixture', gateAction: 'BOTH', isSimulated: true }] }
      : request.url === '/api/v1/gate/trips' ? tripResponse ? tripResponse(request) : boardingTrips : respond(request);
    if (data instanceof Error) throw data;
    const status = data && typeof data === 'object' && 'status' in data && typeof data.status === 'number' ? data.status : 200;
    const response = { data, status, statusText: 'Fixture', config, headers: {} };
    if (status >= 400) throw new AxiosError('Fixture request failure', undefined, config, undefined, response);
    return response;
  };
  return render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={[{ pathname: '/staff/gate/qr-support', state: { ticketId } }]}>{node}</MemoryRouter>
  </QueryClientProvider>);
}

const write = () => requests.filter(({ method }) => method === 'post');
const field = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByPlaceholderText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const stations = { operatorCode: 'FIXTURE', stations: [{ id: stationId, code: 'Q01', name: 'Ga Fixture' }] };
const boardingTrips = { items: [{ id: tripId, stationId, tripCode: 'FIXTURE-T1', lineCode: 'FX', direction: 0,
  plannedDepartureAt: '2026-12-15T01:00:00Z', destinationStationName: 'Ga cuối', loadStatus: 'AVAILABLE', isSimulated: true }] };

async function choose(label: string, value: string | RegExp) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
  const options = await screen.findAllByText(value);
  const option = options.find(el => el.closest('.ant-select-item-option'));
  expect(option).toBeDefined();
  fireEvent.click(option!);
}

async function scanFields() {
  await choose('Nhà ga', 'Ga Fixture (Q01)');
  await choose('Mã thiết bị', 'Cổng Fixture (FIXTURE-GATE) · Mô phỏng');
  await choose('Chuyến đang đón khách', /FIXTURE-T1/);
}

it('loads registered devices for the selected station and clears selection when switching gate action', async () => {
  mount(<GateScannerWorkspace />, ({ url }) => url.endsWith('/stations') ? stations : {});
  expect(screen.getByRole('combobox', { name: 'Mã thiết bị' })).toBeDisabled();
  await scanFields();
  field(/Mã QR vé chính/, qrSample);
  expect(screen.getByRole('button', { name: 'Quét & Xác thực' })).toBeEnabled();
  expect(requests.find(r => r.url.endsWith('/devices'))?.params).toMatchObject({ stationId, action: 'ENTRY', operatorCode: 'FIXTURE' });
  await choose('Cổng vào hoặc ra', 'Cổng ra (EXIT)');
  expect(screen.getByRole('button', { name: 'Quét & Xác thực' })).toBeDisabled();
  await waitFor(() => expect(requests.filter(r => r.url.endsWith('/devices')).at(-1)?.params?.action).toBe('EXIT'));
  await choose('Mã thiết bị', 'Cổng Fixture (FIXTURE-GATE) · Mô phỏng');
  expect(screen.getByRole('button', { name: 'Quét & Xác thực' })).toBeEnabled();
});

it.each(['empty', 'error'])('blocks scans when the station device list is %s', async (state) => {
  mount(<GateScannerWorkspace />, () => stations, () => state === 'empty' ? { items: [] } : { status: 503, code: 'GATE_DEVICES_UNAVAILABLE' });
  await choose('Nhà ga', 'Ga Fixture (Q01)');
  await choose('Chuyến đang đón khách', /FIXTURE-T1/);
  field(/Mã QR vé chính/, qrSample);
  expect(await screen.findByRole('button', { name: 'Tải lại thiết bị' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Quét & Xác thực' })).toBeDisabled();
  expect(write()).toHaveLength(0);
});

it('clears the previous device when switching stations and loads the new station inventory', async () => {
  const secondStation = '00000000-0000-4000-8000-000000000099';
  mount(<GateScannerWorkspace />, () => ({ ...stations, stations: [...stations.stations, { id: secondStation, code: 'Q02', name: 'Ga khác' }] }));
  await scanFields();
  field(/Mã QR vé chính/, qrSample);
  await choose('Nhà ga', 'Ga khác (Q02)');
  expect(screen.getByRole('button', { name: 'Quét & Xác thực' })).toBeDisabled();
  await waitFor(() => expect(requests.filter(r => r.url.endsWith('/devices')).at(-1)?.params?.stationId).toBe(secondStation));
});

it('selects a published boarding trip and derives its direction without a manual UUID', async () => {
  mount(<GateScannerWorkspace />, ({ url, body }) => url.endsWith('/stations') ? stations :
    { requestId: body.requestId, decision: 'Deny', reasonCode: 'QR_INVALID' }, undefined,
    () => ({ items: [{ ...boardingTrips.items[0], direction: 1 }] }));
  await scanFields();
  expect(screen.getByLabelText('Chiều chuyến')).toHaveValue('Chiều về (1)');
  expect(screen.getByLabelText('Chiều chuyến')).toHaveAttribute('readonly');
  expect(requests.find(r => r.url.endsWith('/trips'))?.params).toMatchObject({ stationId, operatorCode: 'FIXTURE' });
  field(/Mã QR vé chính/, qrSample);
  click('Quét & Xác thực');
  await waitFor(() => expect(write()).toHaveLength(1));
  expect(write()[0].body).toMatchObject({ plannedTripId: tripId, direction: 1 });
});

it.each(['empty', 'error', 'full'])('blocks entry when boarding trips are %s', async (state) => {
  mount(<GateScannerWorkspace />, () => stations, undefined, () => state === 'error'
    ? { status: 503, code: 'GATE_TRIPS_UNAVAILABLE' } : { items: state === 'empty' ? [] : [{ ...boardingTrips.items[0], loadStatus: 'FULL' }] });
  await choose('Nhà ga', 'Ga Fixture (Q01)');
  await choose('Mã thiết bị', 'Cổng Fixture (FIXTURE-GATE) · Mô phỏng');
  field(/Mã QR vé chính/, qrSample);
  if (state === 'full') {
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Chuyến đang đón khách' }));
    expect((await screen.findByText(/FIXTURE-T1.*Đầy tải/)).closest('.ant-select-item-option')).toHaveClass('ant-select-item-option-disabled');
  } else expect(await screen.findByRole('button', { name: 'Tải lại chuyến' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Quét & Xác thực' })).toBeDisabled();
  expect(write()).toHaveLength(0);
});

it('reads an uploaded QR locally and waits for explicit scan confirmation', async () => {
  let finish: (token: string) => void = () => {};
  qrReader.readQrImage.mockImplementationOnce(() => new Promise<string>((resolve) => { finish = resolve; }));
  mount(<GateScannerWorkspace />, () => stations);
  await scanFields();
  fireEvent.change(screen.getByLabelText('Chọn ảnh vé chính'), { target: { files: [new File(['png'], 'ticket.png', { type: 'image/png' })] } });
  expect(screen.getByRole('button', { name: 'Quét & Xác thực' })).toBeDisabled();
  await act(async () => finish(qrSample));
  expect(screen.getByLabelText('Mã QR vé chính')).toHaveValue(qrSample);
  expect(screen.getByRole('button', { name: 'Quét & Xác thực' })).toBeEnabled();
  expect(write()).toHaveLength(0);
});

it('reports unreadable uploaded images without submitting any scan', async () => {
  qrReader.readQrImage.mockRejectedValueOnce(new Error('Không tìm thấy mã QR đọc được.'));
  mount(<GateScannerWorkspace />, () => stations);
  fireEvent.change(screen.getByLabelText('Chọn ảnh vé chính'), { target: { files: [new File(['bad'], 'bad.png', { type: 'image/png' })] } });
  expect(await screen.findByText('Không tìm thấy mã QR đọc được.')).toBeInTheDocument();
  expect(screen.getByLabelText('Mã QR vé chính')).toHaveValue('');
  expect(write()).toHaveLength(0);
});

it('stops a camera permission request that completes after the reader was closed', async () => {
  const media = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  let finish: (stream: unknown) => void = () => {};
  const stop = vi.fn();
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
    getUserMedia: vi.fn(() => new Promise((resolve) => { finish = resolve; })),
  } });
  try {
    mount(<GateScannerWorkspace />, () => stations);
    click('Camera vé chính');
    click('Đóng camera');
    await act(async () => finish({ getTracks: () => [{ stop }] }));
    expect(stop).toHaveBeenCalledOnce();
    expect(screen.getByLabelText('Mã QR vé chính')).toHaveValue('');
  } finally {
    if (media) Object.defineProperty(navigator, 'mediaDevices', media);
    else Reflect.deleteProperty(navigator, 'mediaDevices');
  }
});

it('explains denied camera permission and keeps the image input available after closing', async () => {
  const media = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  const denied = new Error('Permission denied'); denied.name = 'NotAllowedError';
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockRejectedValue(denied) } });
  try {
    mount(<GateScannerWorkspace />, () => stations);
    click('Camera vé chính');
    expect(await screen.findByText('Camera chưa được cấp quyền. Cho phép truy cập camera trong trình duyệt rồi thử lại.')).toBeInTheDocument();
    click('Đóng camera');
    expect(screen.getByRole('button', { name: 'Chọn ảnh vé chính' })).toBeEnabled();
    expect(write()).toHaveLength(0);
  } finally {
    if (media) Object.defineProperty(navigator, 'mediaDevices', media);
    else Reflect.deleteProperty(navigator, 'mediaDevices');
  }
});

function identityFields() {
  expect(screen.getByLabelText('Mã vé cần hỗ trợ QR')).toHaveValue(ticketId);
  field(/Họ tên hành khách/, 'Fixture Passenger');
  fireEvent.change(screen.getByLabelText('Ngày sinh hành khách'), { target: { value: '1990-01-01' } });
  field(/Lý do hỗ trợ QR/, 'Fixture hỗ trợ vé');
}

it.each([['Allow', 'PASSAGE_RECORDED'], ['Deny', 'TICKET_EXPIRED'], ['Pending', 'GATE_RESULT_UNCONFIRMED']])(
  'renders %s for manual entry and recovers a pending scan',
  async (decision, reasonCode) => {
    mount(<GateScannerWorkspace />, ({ method, url, body }) => {
      if (url.endsWith('/stations')) return stations;
      if (method === 'get') return { requestId: url.split('/').at(-1), decision: 'Allow', reasonCode: 'PASSAGE_RECORDED' };
      return { requestId: body.requestId, decision, reasonCode };
    });
    await scanFields();
    field(/Mã QR vé chính/, qrSample);
    click('Quét & Xác thực');
    expect(await screen.findByText('QUYẾT ĐỊNH: ' + decision.toUpperCase())).toBeInTheDocument();
    expect(write()[0].key).toBe(write()[0].body.requestId);
    expect(write()[0].body).toMatchObject({ stationId, deviceCode: 'FIXTURE-GATE', plannedTripId: tripId, qrTokens: [qrSample] });
    if (decision === 'Deny') expect(screen.getByText(reasonCode)).toBeInTheDocument();
    if (decision === 'Pending') {
      expect(screen.getByRole('button', { name: 'Quét & Xác thực' })).toBeDisabled();
      click('Khôi phục kết quả');
      expect(await screen.findByText('QUYẾT ĐỊNH: ALLOW')).toBeInTheDocument();
      expect(requests.at(-1)?.url).toBe('/api/v1/gate/scans/' + write()[0].key);
      expect(write()).toHaveLength(1);
    }
  }
);

it('keeps the same scan payload and request ID when the response is lost', async () => {
  mount(<GateScannerWorkspace />, ({ url, body }) => url.endsWith('/stations') ? stations :
    write().length === 1 ? new AxiosError('Fixture network failure') :
      { requestId: body.requestId, decision: 'Allow', reasonCode: 'PASSAGE_RECORDED' });
  await scanFields();
  field(/Mã QR vé chính/, qrSample);
  click('Quét & Xác thực');
  expect(await screen.findByText('QUYẾT ĐỊNH: PENDING')).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/Mã QR vé chính/)).toBeDisabled();
  act(() => { client.setQueriesData({ queryKey: ['gate-boarding-trips'] }, { items: [] }); });
  click('Gửi lại cùng yêu cầu');
  expect(await screen.findByText('QUYẾT ĐỊNH: ALLOW')).toBeInTheDocument();
  expect(write()[1]).toEqual(write()[0]);
});

it('puts the decoded QR in the input, stops the camera, and waits for manual confirmation', async () => {
  const media = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  const stop = vi.fn();
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
    getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] }),
    enumerateDevices: vi.fn().mockResolvedValue([]),
  } });
  try {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(2);
    vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640);
    vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(480);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn(), getImageData: vi.fn(() => ({})) } as unknown as CanvasRenderingContext2D);
    qrReader.loadQrDecoder.mockResolvedValue(() => qrSample);
    mount(<GateScannerWorkspace />, () => stations);
    click('Camera vé chính');
    await waitFor(() => expect(screen.getByPlaceholderText(/Mã QR vé chính/)).toHaveValue(qrSample));
    expect(stop).toHaveBeenCalledOnce();
    expect(write()).toHaveLength(0);
  } finally {
    vi.restoreAllMocks();
    if (media) Object.defineProperty(navigator, 'mediaDevices', media);
    else Reflect.deleteProperty(navigator, 'mediaDevices');
  }
});

it('requires evidence and explicit verification before undoing an allowed scan', async () => {
  mount(<GateScannerWorkspace />, ({ url, body }) => url.endsWith('/stations') ? stations :
    { requestId: body.requestId, decision: 'Allow', reasonCode: 'PASSAGE_RECORDED' });
  await scanFields();
  field(/Mã QR vé chính/, qrSample);
  click('Quét & Xác thực');
  expect(await screen.findByText('QUYẾT ĐỊNH: ALLOW')).toBeInTheDocument();
  field(/Mã bằng chứng nội bộ/, 'Fixture evidence');
  field(/Lý do xử lý/, 'Fixture lý do');
  const resolve = screen.getByRole('button', { name: 'Gửi xử lý ngoại lệ' });
  expect(resolve).toBeDisabled();
  fireEvent.click(screen.getByLabelText('Đã xác minh danh tính hành khách'));
  fireEvent.click(screen.getByLabelText('Hành khách chưa thực hiện lượt đi này'));
  fireEvent.click(resolve);
  expect(await screen.findByText('XỬ LÝ NGOẠI LỆ: ALLOW')).toBeInTheDocument();
  expect(write()[1].url).toBe('/api/v1/gate/resolutions');
  expect(write()[1].body).toMatchObject({
    action: 'UNDO_SCAN', sourceRequestId: write()[0].key, passengerHasNotTravelled: true, identityVerified: true,
  });
});

it('keeps all four resolution options and fills editable entry fields from the scanned ticket', async () => {
  const originalStation = '00000000-0000-4000-8000-000000000088';
  const originalTrip = '00000000-0000-4000-8000-000000000077';
  mount(<GateScannerWorkspace />, ({ url, body }) => url.endsWith('/stations')
    ? { ...stations, stations: [...stations.stations, { id: originalStation, code: 'Q00', name: 'Ga vào thực tế' }] }
    : { requestId: body.requestId, decision: 'Deny', reasonCode: 'EXIT_REQUIRES_VERIFICATION', passages: [{ ticketId,
      entryContext: { stationId: originalStation, plannedTripId: originalTrip, direction: 1, enteredAt: '2026-12-15T01:02:03Z', source: 'RECORDED_ENTRY' } }] });
  await choose('Nhà ga', 'Ga Fixture (Q01)'); await choose('Cổng vào hoặc ra', 'Cổng ra (EXIT)');
  await choose('Mã thiết bị', 'Cổng Fixture (FIXTURE-GATE) · Mô phỏng');
  field(/Mã QR vé chính/, qrSample); click('Quét & Xác thực');
  await screen.findByText('QUYẾT ĐỊNH: DENY');
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Cách xử lý ngoại lệ' }));
  const popup = document.getElementById('gate-resolution-action_list')?.closest('.ant-select-dropdown');
  expect(Array.from(popup?.querySelectorAll('.ant-select-item-option-content') ?? []).map((item) => item.textContent)).toEqual([
    'Chuyển quản trị viên', 'Đóng hành trình', 'Bổ sung lượt vào và ra', 'Đóng hỗ trợ',
  ]);
  const options = await screen.findAllByText('Bổ sung lượt vào và ra');
  fireEvent.click(options.find((element) => element.closest('.ant-select-item-option'))!);
  expect(screen.getByLabelText('Mã chuyến vào theo bằng chứng')).toHaveValue(originalTrip);
  expect(screen.getByLabelText('Mã chuyến vào theo bằng chứng')).not.toHaveAttribute('readonly');
  expect(screen.getByRole('combobox', { name: 'Ga vào theo bằng chứng' }).closest('.ant-select')).toHaveTextContent('Ga vào thực tế (Q00)');
  expect(screen.getByRole('combobox', { name: 'Chiều chuyến vào theo bằng chứng' }).closest('.ant-select')).toHaveTextContent('Chiều về (1)');
  expect((screen.getByLabelText('Thời điểm vào theo bằng chứng') as HTMLInputElement).value).toMatch(/^2026-12-15T08:02:03(?:\.000)?$/);
  expect(screen.getByLabelText('Mã bằng chứng xử lý ngoại lệ')).toHaveValue('');
  expect(screen.getByLabelText('Đã xác minh danh tính hành khách')).not.toBeChecked();
  expect(screen.getByRole('button', { name: 'Gửi xử lý ngoại lệ' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Mã chuyến vào theo bằng chứng'), { target: { value: tripId } });
  await choose('Cách xử lý ngoại lệ', 'Đóng hành trình');
  await choose('Cách xử lý ngoại lệ', 'Bổ sung lượt vào và ra');
  expect(screen.getByLabelText('Mã chuyến vào theo bằng chứng')).toHaveValue(tripId);
  expect(write()).toHaveLength(1);
});

it('clears previous entry defaults and only suggests the purchased origin if no entry was recorded', async () => {
  let scans = 0;
  mount(<GateScannerWorkspace />, ({ url, body }) => url.endsWith('/stations') ? stations : {
    requestId: body.requestId, decision: 'Deny', reasonCode: 'MISSING_ENTRY_OR_NEEDS_SUPPORT', passages: [{ ticketId,
      entryContext: scans++ === 0
        ? { stationId, plannedTripId: tripId, direction: 0, enteredAt: '2026-12-15T01:00:00Z', source: 'RECORDED_ENTRY' }
        : { stationId, plannedTripId: null, direction: null, enteredAt: null, source: 'TICKET_ORIGIN' } }],
  });
  await choose('Nhà ga', 'Ga Fixture (Q01)'); await choose('Cổng vào hoặc ra', 'Cổng ra (EXIT)');
  await choose('Mã thiết bị', 'Cổng Fixture (FIXTURE-GATE) · Mô phỏng');
  field(/Mã QR vé chính/, qrSample); click('Quét & Xác thực'); await screen.findByText('QUYẾT ĐỊNH: DENY');
  await choose('Cách xử lý ngoại lệ', 'Bổ sung lượt vào và ra');
  expect(screen.getByLabelText('Mã chuyến vào theo bằng chứng')).toHaveValue(tripId);
  field(/Mã QR vé chính/, 'next-passenger'); click('Quét & Xác thực'); await screen.findByText('QUYẾT ĐỊNH: DENY');
  await choose('Cách xử lý ngoại lệ', 'Bổ sung lượt vào và ra');
  expect(screen.getByLabelText('Mã chuyến vào theo bằng chứng')).toHaveValue('');
  expect(screen.getByLabelText('Thời điểm vào theo bằng chứng')).toHaveValue('');
  expect(screen.getByRole('combobox', { name: 'Ga vào theo bằng chứng' }).closest('.ant-select')).toHaveTextContent('Ga Fixture (Q01)');
  expect(screen.getByRole('combobox', { name: 'Chiều chuyến vào theo bằng chứng' }).closest('.ant-select')).toHaveTextContent('Chọn chiều theo bằng chứng');
  expect(screen.getByText(/Ga vào được gợi ý theo ga đi của vé/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Gửi xử lý ngoại lệ' })).toBeDisabled();
});

it('does not mix entry defaults between two scanned tickets with conflicting recorded trips', async () => {
  mount(<GateScannerWorkspace />, ({ url, body }) => url.endsWith('/stations') ? stations : {
    requestId: body.requestId, decision: 'Deny', reasonCode: 'GUARDIAN_PAIR_MISMATCH', passages: [
      { ticketId, entryContext: { stationId, plannedTripId: tripId, direction: 0, enteredAt: '2026-12-15T01:00:00Z', source: 'RECORDED_ENTRY' } },
      { ticketId: 'child', entryContext: { stationId, plannedTripId: 'other-trip', direction: 0, enteredAt: '2026-12-15T01:00:00Z', source: 'RECORDED_ENTRY' } },
    ],
  });
  await choose('Nhà ga', 'Ga Fixture (Q01)'); await choose('Cổng vào hoặc ra', 'Cổng ra (EXIT)');
  await choose('Mã thiết bị', 'Cổng Fixture (FIXTURE-GATE) · Mô phỏng');
  fireEvent.click(screen.getByRole('checkbox', { name: /Người giám hộ đi cùng trẻ dưới 6 tuổi/ }));
  field(/Mã QR vé chính/, qrSample); field(/Mã QR vé Trẻ/, 'child-qr');
  click('Quét & Xác thực'); await screen.findByText('QUYẾT ĐỊNH: DENY');
  await choose('Cách xử lý ngoại lệ', 'Bổ sung lượt vào và ra');
  expect(screen.getByLabelText('Mã chuyến vào theo bằng chứng')).toHaveValue('');
  expect(screen.getByLabelText('Thời điểm vào theo bằng chứng')).toHaveValue('');
  expect(screen.getByText('Vé chưa có dữ liệu thống nhất để tự điền.')).toBeInTheDocument();
});

it('looks up a phone with its audit reason and drops stale results on a new lookup', async () => {
  mount(<StaffLookupWorkspace />, ({ url }) => url.endsWith('/stations') ? stations : write().length === 1 ? { ticketId, ticketCode: 'TKT-FIXTURE', status: 'ACTIVE' } :
    { status: 404, code: 'TICKET_NOT_FOUND' });
  await choose('Cách tra cứu', 'Số điện thoại');
  field(/Nhập số điện thoại/, '0900000000');
  field(/Lý do kiểm toán/, 'Fixture lý do');
  click('Tra cứu vé');
  expect(await screen.findByRole('link', { name: 'Hỗ trợ QR cho vé này' })).toHaveAttribute('href', '/staff/gate/qr-support');
  expect(write()[0].body).toEqual({ phone: '0900000000', reason: 'Fixture lý do' });
  field(/Nhập số điện thoại/, '0900000001');
  click('Tra cứu vé');
  expect(await screen.findByText('Không tìm thấy vé phù hợp.')).toBeInTheDocument();
  expect(screen.queryByText('TKT-FIXTURE')).not.toBeInTheDocument();
});

it('requires a loaded operator and can retry catalog failure before an ordinary ticket-code lookup', async () => {
  let catalogCalls = 0;
  mount(<StaffLookupWorkspace />, ({ url }) => url.endsWith('/stations') ? (++catalogCalls === 1 ? { status: 503 } : stations) :
    { ticketId, ticketCode: 'TKT-CODE-FIXTURE', status: 'ACTIVE' });
  field(/Nhập mã vé/, 'TKT-CODE-FIXTURE'); field(/Lý do kiểm toán/, 'Code support');
  await screen.findByText('Chưa xác định được đơn vị vận hành. Vui lòng tải lại.');
  expect(screen.getByRole('button', { name: 'Tra cứu vé' })).toBeDisabled();
  expect(write()).toHaveLength(0);
  click('Tải lại đơn vị');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Tra cứu vé' })).toBeEnabled());
  click('Tra cứu vé'); await screen.findByRole('region', { name: 'Kết quả tra cứu vé' });
  expect(write()[0].body).toEqual({ ticketCode: 'TKT-CODE-FIXTURE', reason: 'Code support' });
  expect(write()[0].params).toMatchObject({ operatorCode: 'FIXTURE' });
});

it('looks up an uploaded QR only after entering an audit reason and clears stale tickets on image failure', async () => {
  const token = 'M1.fixture-lookup-qr';
  let finish: (token: string) => void = () => {};
  qrReader.readQrImage.mockImplementationOnce(() => new Promise<string>((resolve) => { finish = resolve; }));
  mount(<StaffLookupWorkspace />, ({ url }) => url.endsWith('/stations') ? stations : ({ ticketId, ticketCode: 'TKT-QR-FIXTURE', status: 'ACTIVE' }));
  field(/Nhập mã vé/, 'TKT-OLD');
  fireEvent.change(screen.getByLabelText('Chọn ảnh QR tra cứu'), { target: { files: [new File(['png'], 'ticket.png', { type: 'image/png' })] } });
  expect(screen.getByRole('button', { name: 'Tra cứu vé' })).toBeDisabled();
  await act(async () => finish(token));
  expect(screen.getByLabelText('Mã QR vé cần tra cứu')).toHaveValue(token);
  expect(screen.getByRole('button', { name: 'Tra cứu vé' })).toBeDisabled();
  expect(write()).toHaveLength(0);
  field(/Lý do kiểm toán/, 'QR counter support'); click('Tra cứu vé');
  await screen.findByText('TKT-QR-FIXTURE');
  expect(write()[0]).toMatchObject({ url: '/api/v1/gate/lookup', body: { qrToken: token, reason: 'QR counter support' } });
  expect(write()[0].body).not.toHaveProperty('ticketCode');
  expect(write()[0].params).toMatchObject({ operatorCode: 'FIXTURE' });
  expect(write()).toHaveLength(1);
  qrReader.readQrImage.mockRejectedValueOnce(new Error('Không tìm thấy mã QR đọc được.'));
  fireEvent.change(screen.getByLabelText('Chọn ảnh QR tra cứu'), { target: { files: [new File(['bad'], 'bad.png', { type: 'image/png' })] } });
  await screen.findByText('Không tìm thấy mã QR đọc được.');
  expect(screen.queryByText('TKT-QR-FIXTURE')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Mã QR vé cần tra cứu')).toHaveValue('');
  expect(screen.getByRole('button', { name: 'Tra cứu vé' })).toBeDisabled();
  expect(write()).toHaveLength(1);
});

it('accepts a reader-pasted QR in the ticket field and resets it when switching to phone', async () => {
  mount(<StaffLookupWorkspace />, ({ url }) => url.endsWith('/stations') ? stations : ({ ticketId, ticketCode: 'TKT-QR', status: 'ACTIVE' }));
  field(/Nhập mã vé/, 'M1.scanner-token'); field(/Lý do kiểm toán/, 'Scanner support');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Tra cứu vé' })).toBeEnabled());
  click('Tra cứu vé');
  await screen.findByText('TKT-QR');
  expect(write()[0].body).toEqual({ qrToken: 'M1.scanner-token', reason: 'Scanner support' });
  await choose('Cách tra cứu', 'Số điện thoại');
  expect(screen.queryByText('TKT-QR')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Camera tra cứu vé' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Tra cứu vé' })).toBeDisabled();
});

it('reads a lookup QR using the shared camera and stops the stream without recording passage', async () => {
  const media = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  const stop = vi.fn();
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
    getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] }), enumerateDevices: vi.fn().mockResolvedValue([]),
  } });
  try {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(2);
    vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640);
    vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(480);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn(), getImageData: vi.fn(() => ({})) } as unknown as CanvasRenderingContext2D);
    qrReader.loadQrDecoder.mockResolvedValue(() => 'M1.camera-lookup');
    mount(<StaffLookupWorkspace />, () => ({}));
    click('Camera tra cứu vé');
    await waitFor(() => expect(screen.getByLabelText('Mã QR vé cần tra cứu')).toHaveValue('M1.camera-lookup'));
    expect(stop).toHaveBeenCalledOnce();
    expect(screen.queryByLabelText('Hình ảnh camera quét QR')).not.toBeInTheDocument();
    expect(write()).toHaveLength(0);
  } finally {
    vi.restoreAllMocks();
    if (media) Object.defineProperty(navigator, 'mediaDevices', media);
    else Reflect.deleteProperty(navigator, 'mediaDevices');
  }
});

it('binds the OTP and REPLACE to the same operation and retries a failed image with GET only', async () => {
  mount(<StaffQrSupportWorkspace />, ({ url, body }) => {
    if (url.endsWith('/qr-challenges')) return { ...body, ticketId, status: 'QUEUED', challengeId, deliveryStatus: 'QUEUED' };
    if (url.endsWith('/qr-support')) return { ...body, ticketId, status: 'READY', code: 'QR_REPLACED' };
    if (requests.filter((request) => request.method === 'get').length === 1) return { status: 503 };
    return new Blob(['fixture'], { type: 'image/png' });
  });
  identityFields();
  await choose('Thao tác với QR', 'Cấp lại QR và thu hồi mã cũ');
  click('Gửi OTP tới email khách');
  expect(await screen.findByText(/OTP đang chờ gửi/)).toBeInTheDocument();
  field(/Nhập OTP 6 số/, '123456');
  click('Xác thực và cấp lại QR');
  expect(await screen.findByText('Không tải được ảnh QR đã xác thực.')).toBeInTheDocument();

  const [challenge, access] = write();
  expect(challenge.body).toMatchObject({ action: 'REPLACE', fullName: 'Fixture Passenger', birthDate: '1990-01-01' });
  expect(access.body).toMatchObject({ operationId: challenge.body.operationId, challengeId, verificationMethod: 'EMAIL', emailCode: '123456' });
  expect(challenge.key).toBe(challenge.body.requestId);
  expect(access.key).toBe(access.body.requestId);
  expect(access.key).not.toBe(challenge.key);
  expect(access.key).not.toBe(access.body.operationId);

  click('Tải lại ảnh QR');
  expect(await screen.findByRole('img', { name: 'Mã QR xác thực' })).toHaveAttribute('src', 'blob:verified-staff-qr');
  expect(write()).toHaveLength(2);
  expect(requests.at(-1)?.url).toBe('/api/v1/gate/qr-requests/' + access.key + '/image');
  click('Đóng ảnh QR');
  await waitFor(() => expect(revokeUrl).toHaveBeenCalledWith('blob:verified-staff-qr'));
});

it('requires both document confirmations and recovers a pending QR request before loading the image', async () => {
  mount(<StaffQrSupportWorkspace />, ({ url, body }) => {
    if (url.endsWith('/qr-support')) return { ...body, ticketId, status: 'Pending' };
    if (url.endsWith('/image')) return new Blob(['fixture'], { type: 'image/png' });
    return { requestId: url.split('/').at(-1), ticketId, status: 'READY', code: 'QR_VERIFIED' };
  });
  identityFields();
  await choose('Cách xác minh QR', 'Xác minh qua giấy tờ tùy thân');
  field('Mã tham chiếu bằng chứng nội bộ', 'Fixture evidence');
  fireEvent.click(screen.getByLabelText('Hành khách không thể truy cập email'));
  expect(screen.getByRole('button', { name: 'Xác thực và hiển thị QR' })).toBeDisabled();
  fireEvent.click(screen.getByLabelText('Đã đối chiếu giấy tờ với hồ sơ'));
  click('Xác thực và hiển thị QR');
  expect(await screen.findByText('Chưa xác nhận được kết quả hỗ trợ QR.')).toBeInTheDocument();
  expect(write()[0].body).toMatchObject({
    verificationMethod: 'DOCUMENT', noEmailAccess: true, documentMatchesProfile: true, evidenceReference: 'Fixture evidence',
  });
  expect(write()[0].body).not.toHaveProperty('emailCode');
  expect(requests).toHaveLength(1);
  click('Tra kết quả');
  expect(await screen.findByRole('img', { name: 'Mã QR xác thực' })).toBeInTheDocument();
  expect(write()).toHaveLength(1);
});
