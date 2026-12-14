import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GateScannerWorkspace, StaffLookupWorkspace, StaffQrSupportWorkspace } from '../src/features/staff/StaffWorkspaces';
import apiClient from '../src/lib/axios';

const camera = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn(), clear: vi.fn() }));
vi.mock('html5-qrcode', () => ({
  Html5QrcodeSupportedFormats: { QR_CODE: 0 },
  Html5Qrcode: class {
    isScanning = true;
    start = camera.start;
    stop = camera.stop;
    clear = camera.clear;
  },
}));

const originalAdapter = apiClient.defaults.adapter;
const OriginalUrl = globalThis.URL;
const stationId = '00000000-0000-4000-8000-000000000011';
const tripId = '00000000-0000-4000-8000-000000000012';
const ticketId = '00000000-0000-4000-8000-000000000013';
const challengeId = '00000000-0000-4000-8000-000000000014';
const qrSample = 'fixture-qr-not-a-real-ticket';

type Request = { url: string; method: string; key?: string; body: Record<string, unknown> };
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

function mount(node: ReactNode, respond: (request: Request) => unknown) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  apiClient.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    const request: Request = {
      url: config.url!, method: config.method!, key: config.headers.get('Idempotency-Key') as string | undefined,
      body: config.data ? JSON.parse(config.data) : {},
    };
    requests.push(request);
    const data = respond(request);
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
const stations = { stations: [{ id: stationId, code: 'Q01', name: 'Ga Fixture' }] };

async function choose(label: string, value: string) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
  const options = await screen.findAllByText(value);
  const option = options.find(el => el.closest('.ant-select-item-option'));
  expect(option).toBeDefined();
  fireEvent.click(option!);
}

async function scanFields() {
  await choose('Nhà ga', 'Ga Fixture (Q01)');
  field(/Planned Trip ID/, tripId);
}

function identityFields() {
  expect(screen.getByPlaceholderText('Ticket ID *')).toHaveValue(ticketId);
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
    expect(write()[0].body).toMatchObject({ stationId, plannedTripId: tripId, qrTokens: [qrSample] });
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
  click('Gửi lại cùng yêu cầu');
  expect(await screen.findByText('QUYẾT ĐỊNH: ALLOW')).toBeInTheDocument();
  expect(write()[1]).toEqual(write()[0]);
});

it('puts the decoded QR in the input, stops the camera, and waits for manual confirmation', async () => {
  const media = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn() } });
  try {
    camera.start.mockResolvedValue(null);
    camera.stop.mockResolvedValue(undefined);
    mount(<GateScannerWorkspace />, () => stations);
    click('Camera vé chính');
    await waitFor(() => expect(camera.start).toHaveBeenCalledOnce());
    const decode = camera.start.mock.calls[0][2] as (decoded: string) => void;
    act(() => { decode(qrSample); decode('second-callback'); });
    expect(screen.getByPlaceholderText(/Mã QR vé chính/)).toHaveValue(qrSample);
    await waitFor(() => expect(camera.stop).toHaveBeenCalledOnce());
    expect(write()).toHaveLength(0);
  } finally {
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

it('looks up a phone with its audit reason and drops stale results on a new lookup', async () => {
  mount(<StaffLookupWorkspace />, () => write().length === 1 ? { ticketId, ticketCode: 'TKT-FIXTURE', status: 'ACTIVE' } :
    { status: 404, code: 'TICKET_NOT_FOUND' });
  await choose('Cách tra cứu', 'Tra cứu theo SĐT 9–10 số (phone)');
  field(/Nhập số điện thoại/, '0900000000');
  field(/Lý do kiểm toán/, 'Fixture lý do');
  click(/Tra cứu \(không hiển thị QR\)/);
  expect(await screen.findByRole('link', { name: 'Hỗ trợ QR cho vé này' })).toHaveAttribute('href', '/staff/gate/qr-support');
  expect(write()[0].body).toEqual({ phone: '0900000000', reason: 'Fixture lý do' });
  field(/Nhập số điện thoại/, '0900000001');
  click(/Tra cứu \(không hiển thị QR\)/);
  expect(await screen.findByText('Không tìm thấy vé phù hợp.')).toBeInTheDocument();
  expect(screen.queryByText('TKT-FIXTURE')).not.toBeInTheDocument();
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
