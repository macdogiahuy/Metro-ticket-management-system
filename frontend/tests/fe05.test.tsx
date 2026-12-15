import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import apiClient from '../src/lib/axios';
import { useSessionStore } from '../src/app/session-store';
import type { OrderHistoryItem, PaymentHistoryItem, TicketItem } from '../src/api/types';
import { MyTicketsPage } from '../src/features/tickets/MyTicketsPage';
import { HistoryWorkspace } from '../src/features/tickets/HistoryWorkspace';

// These payloads use the BE-09 JSON names, not the old frontend aliases.
const ticket: TicketItem = {
  id: '00000000-0000-0000-0000-000000000001', code: 'TKT-REAL-001', productType: 'SINGLE_TRIP',
  status: 'ISSUED', issuanceStatus: 'ISSUED', effectiveFrom: '2026-12-03T00:00:00Z',
  endExclusive: '2026-12-03T17:00:00Z', serviceDate: '2026-12-03',
  originStationId: null, destinationStationId: null, qrAvailable: true, eligibilityGroup: 'ORDINARY',
};
const order: OrderHistoryItem = {
  id: 'order-id', code: 'ORDER-REAL-001', version: 2, status: 'ISSUED', totalMinor: 15000, currency: 'VND',
  createdAt: '2026-12-02T18:30:00Z', paidAt: null, freeConfirmedAt: '2026-12-02T18:32:00Z',
  issuedAt: '2026-12-02T18:33:00Z', beneficiaryName: 'Hành khách test', productType: 'SINGLE_TRIP',
  versions: [{ version: 1, status: 'SUPERSEDED', productType: 'SINGLE_TRIP', serviceDate: '2026-12-02', totalMinor: 10000, eligibilityGroup: null },
    { version: 2, status: 'CONFIRMED', productType: 'SINGLE_TRIP', serviceDate: '2026-12-03', totalMinor: 15000, eligibilityGroup: 'ORDINARY' }],
};
const payment: PaymentHistoryItem = {
  id: 'payment-id', orderId: order.id, orderVersion: 2, code: 'PAY-REAL-001', amountMinor: 15000,
  currency: 'VND', status: 'PartiallyRefunded', reconciliationStatus: 'Matched',
  initiatedAt: '2026-12-02T18:30:00Z', succeededAt: '2026-12-02T18:32:00Z',
  refunds: [{ id: 'refund-pending', amountMinor: 2000, status: 'Pending' }, { id: 'refund-done', amountMinor: 3000, status: 'Succeeded' }],
};
const page = <T,>(items: T[], current = 1, total = items.length) => ({ items, page: current, pageSize: 20, total });
const defaultAdapter = apiClient.defaults.adapter;
const originalURL = globalThis.URL;
const originalGetComputedStyle = window.getComputedStyle.bind(window);
const clients: QueryClient[] = [];
let requests: InternalAxiosRequestConfig[];
let respond: (config: InternalAxiosRequestConfig) => unknown | Promise<unknown>;
let createUrl: ReturnType<typeof vi.fn>;
let revokeUrl: ReturnType<typeof vi.fn>;

function reject(config: InternalAxiosRequestConfig, status: number) {
  throw new AxiosError('Request failed', undefined, config, undefined, {
    config, data: { status, code: status === 409 ? 'QR_NOT_AVAILABLE' : 'TEST_ERROR' }, status, statusText: 'Error', headers: {},
  });
}

function mount(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  clients.push(client);
  return render(<QueryClientProvider client={client}><MemoryRouter>{node}</MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  requests = [];
  createUrl = vi.fn(() => 'blob:fe05-private-qr'); revokeUrl = vi.fn();
  vi.stubGlobal('URL', class extends originalURL { static createObjectURL = createUrl; static revokeObjectURL = revokeUrl; });
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => originalGetComputedStyle(element));
  vi.spyOn(window, 'print').mockImplementation(() => {});
  useSessionStore.setState({ accessToken: 'fe05-access-token', user: { userId: 'passenger-one', email: 'test@example.invalid', fullName: 'Test', roles: ['Passenger'], profileStatus: 'ACTIVE' } });
  respond = (config) => {
    if (config.url?.endsWith('/qr')) return new Blob(['PNG'], { type: 'image/png' });
    if (config.url === `/api/v1/tickets/${ticket.id}`) return { ticket, tripSuggestions: [{ plannedTripId: 'trip-id', departureAt: '2026-12-03T01:00:00Z', status: 'Suggested', updatedAt: '2026-12-03T00:00:00Z', isReservation: false }] };
    if (config.url === '/api/v1/tickets') return page([ticket]);
    if (config.url === '/api/v1/orders') return page([order]);
    if (config.url === '/api/v1/payments') return page([payment]);
    throw new Error(`Unexpected request: ${config.method} ${config.url}`);
  };
  apiClient.defaults.adapter = async (config) => {
    requests.push(config);
    return { data: await respond(config), status: 200, statusText: 'OK', config, headers: {} };
  };
});

afterEach(() => {
  cleanup(); clients.splice(0).forEach((client) => client.clear());
  apiClient.defaults.adapter = defaultAdapter;
  useSessionStore.setState({ accessToken: null, user: null });
  vi.restoreAllMocks(); vi.unstubAllGlobals();
});

describe('FE-05 tickets connected to backend contracts', () => {
  it('renders BE code/productType and sends the bearer token', async () => {
    mount(<MyTicketsPage />);
    expect(await screen.findByRole('heading', { name: ticket.code })).toBeInTheDocument();
    expect(screen.getByText('Vé lượt', { exact: false })).toBeInTheDocument();
    expect(screen.queryByText(ticket.id)).not.toBeInTheDocument();
    expect(requests[0].headers.get('Authorization')).toBe('Bearer fe05-access-token');
    expect(requests[0].params).toMatchObject({ page: 1, pageSize: 20 });
    expect(requests.every((request) => request.method === 'get')).toBe(true);
  });

  it('loads page two from the server instead of paginating only the first 20 rows', async () => {
    respond = (config) => page([{ ...ticket, code: config.params.page === 2 ? 'TKT-PAGE-TWO' : ticket.code }], config.params.page, 21);
    mount(<MyTicketsPage />);
    await screen.findByText(ticket.code);
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(await screen.findByText('TKT-PAGE-TWO')).toBeInTheDocument();
    expect(screen.queryByText(ticket.code)).not.toBeInTheDocument();
    expect(requests.at(-1)?.params.page).toBe(2);
  });

  it('uses the detail envelope and displays the server trip suggestion', async () => {
    mount(<MyTicketsPage />);
    fireEvent.click(await screen.findByRole('button', { name: `Chi tiết vé ${ticket.code}` }));
    expect(await screen.findByText('Chuyến gợi ý')).toBeInTheDocument();
    expect(screen.getByText('Gợi ý từ hệ thống, không giữ chỗ hoặc sức chứa.')).toBeInTheDocument();
    expect(requests.some((request) => request.url === `/api/v1/tickets/${ticket.id}`)).toBe(true);
    expect(requests.some((request) => request.url?.endsWith('/qr'))).toBe(false);
  });

  it('downloads/prints the current PNG and revokes its object URL when closed', async () => {
    mount(<MyTicketsPage />);
    fireEvent.click(await screen.findByRole('button', { name: `Xem QR vé ${ticket.code}` }));
    expect(await screen.findByRole('img', { name: `QR của vé ${ticket.code}` })).toHaveAttribute('src', 'blob:fe05-private-qr');
    expect(screen.getByRole('link', { name: 'Tải PNG' })).toHaveAttribute('download', `${ticket.code}.png`);
    fireEvent.click(screen.getByRole('button', { name: 'In QR' }));
    expect(window.print).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(revokeUrl).toHaveBeenCalledWith('blob:fe05-private-qr'));
    expect(requests.every((request) => request.method === 'get')).toBe(true);
  });

  it('does not expose a future/pending QR based on the client clock', async () => {
    respond = () => page([{ ...ticket, qrAvailable: false, issuanceStatus: 'PENDING', effectiveFrom: '2020-01-01T00:00:00Z' }]);
    mount(<MyTicketsPage />);
    expect(await screen.findByRole('button', { name: `Xem QR vé ${ticket.code}` })).toBeDisabled();
    expect(requests.some((request) => request.url?.endsWith('/qr'))).toBe(false);
  });

  it('rechecks qrAvailable on the detail before requesting an image', async () => {
    const handler = respond;
    respond = (config) => config.url === `/api/v1/tickets/${ticket.id}`
      ? { ticket: { ...ticket, qrAvailable: false }, tripSuggestions: [] } : handler(config);
    mount(<MyTicketsPage />);
    fireEvent.click(await screen.findByRole('button', { name: `Xem QR vé ${ticket.code}` }));
    expect(await screen.findByText(/QR chưa khả dụng theo trạng thái hiện tại/)).toBeInTheDocument();
    expect(requests.some((request) => request.url?.endsWith('/qr'))).toBe(false);
  });

  it('handles QR 409 and allows another read without issuing or charging again', async () => {
    const handler = respond; let qrAttempts = 0;
    respond = (config) => {
      if (config.url?.endsWith('/qr') && ++qrAttempts === 1) return reject(config, 409);
      return handler(config);
    };
    mount(<MyTicketsPage />);
    fireEvent.click(await screen.findByRole('button', { name: `Xem QR vé ${ticket.code}` }));
    expect(await screen.findByText(/QR hiện chưa khả dụng/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử tải QR lại' }));
    expect(await screen.findByRole('img', { name: `QR của vé ${ticket.code}` })).toBeInTheDocument();
    expect(qrAttempts).toBe(2);
    expect(requests.every((request) => request.method === 'get')).toBe(true);
  });

  it('shows the empty wallet and expires private data after an unauthorized refresh', async () => {
    respond = () => page<TicketItem>([]);
    mount(<MyTicketsPage />);
    expect(await screen.findByText('Chưa có vé')).toBeInTheDocument();
    respond = (config) => reject(config, 401);
    fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }));
    expect(await screen.findByRole('link', { name: 'Đăng nhập lại' })).toHaveAttribute('href', '/login');
    expect(screen.queryByText('Chưa có vé')).not.toBeInTheDocument();
  });

  it('does not retain the previous passenger wallet when the account changes', async () => {
    mount(<MyTicketsPage />);
    await screen.findByText(ticket.code);
    respond = () => page<TicketItem>([]);
    act(() => useSessionStore.setState({ user: { userId: 'passenger-two', email: 'two@example.invalid', fullName: 'Two', roles: ['Passenger'], profileStatus: 'ACTIVE' } }));
    expect(await screen.findByText('Chưa có vé')).toBeInTheDocument();
    expect(screen.queryByText(ticket.code)).not.toBeInTheDocument();
  });
});

describe('FE-05 order and payment histories', () => {
  it('only offers cancellation when the backend allows it and refreshes after a confirmed cancellation', async () => {
    const draft = { ...order, status: 'DRAFT', paidAt: null, freeConfirmedAt: null, issuedAt: null, canCancel: true };
    let cancelled = false;
    respond = (config) => {
      if (config.method === 'post') {
        expect(config.url).toBe(`/api/v1/orders/${draft.id}/cancel`);
        expect(JSON.parse(config.data)).toEqual({ orderVersion: draft.version });
        expect(config.headers.get('Idempotency-Key')).toBeTruthy();
        cancelled = true;
        return { id: draft.id, status: 'CANCELLED', orderVersion: draft.version };
      }
      return page([
        { ...draft, status: cancelled ? 'CANCELLED' : 'DRAFT', canCancel: !cancelled },
        { ...draft, id: 'blocked', code: 'BLOCKED', canCancel: false },
        { ...order, id: 'paid', code: 'PAID', canCancel: false },
      ]);
    };
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    mount(<HistoryWorkspace mode="orders" />);
    const button = await screen.findByRole('button', { name: 'Hủy đơn' });
    expect(screen.getAllByRole('button', { name: 'Hủy đơn' })).toHaveLength(1);
    fireEvent.click(button);
    expect(requests.every((request) => request.method === 'get')).toBe(true);
    fireEvent.click(button);
    expect(confirm).toHaveBeenCalledWith(`Bạn muốn hủy đơn ${draft.code}?`);
    expect(await screen.findByRole('status')).toHaveTextContent('Đã hủy đơn hàng.');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Hủy đơn' })).not.toBeInTheDocument());
    expect(requests.filter((request) => request.method === 'post')).toHaveLength(1);
    expect(screen.getByRole('rowheader', { name: draft.code }).closest('tr')).toHaveTextContent('Đã hủy');
  });

  it('refreshes cancellation eligibility when the order changes before the cancel request completes', async () => {
    let allowed = true;
    respond = (config) => {
      if (config.method === 'post') { allowed = false; return reject(config, 409); }
      return page([{ ...order, status: 'DRAFT', canCancel: allowed }]);
    };
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    mount(<HistoryWorkspace mode="orders" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hủy đơn' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Đơn đã thay đổi hoặc không còn đủ điều kiện hủy');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Hủy đơn' })).not.toBeInTheDocument());
    expect(requests.filter((request) => request.method === 'post')).toHaveLength(1);
  });

  it('renders the order code, version history and free confirmation separately from paid time', async () => {
    mount(<HistoryWorkspace mode="orders" />);
    expect(await screen.findByRole('rowheader', { name: order.code })).toBeInTheDocument();
    fireEvent.click(screen.getByText(`Chi tiết đơn ${order.code}`));
    expect(screen.getByText('Phiên bản hiện tại').nextElementSibling).toHaveTextContent('2');
    expect(screen.getByText('Đã thanh toán lúc').nextElementSibling).toHaveTextContent('—');
    expect(screen.getByText('Xác nhận miễn phí lúc').nextElementSibling).not.toHaveTextContent('—');
    expect(screen.getByText('Đã thay thế')).toBeInTheDocument();
    expect(screen.queryByText(order.id)).not.toBeInTheDocument();
  });

  it('sends server date filters and resets pagination to the first page', async () => {
    respond = (config) => page([order], config.params.page, 21);
    mount(<HistoryWorkspace mode="orders" />);
    await screen.findByRole('rowheader', { name: order.code });
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() => expect(requests.at(-1)?.params.page).toBe(2));
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-11-01' } });
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-11-30' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Lọc lịch sử' }));
    await waitFor(() => expect(requests.at(-1)?.params).toMatchObject({ page: 1, pageSize: 20, fromDate: '2026-11-01', toDate: '2026-11-30' }));
    fireEvent.click(screen.getByRole('button', { name: '30 ngày gần nhất' }));
    await waitFor(() => expect(requests.at(-1)?.params).not.toHaveProperty('fromDate'));
  });

  it('rejects reversed dates locally without sending an invalid request', async () => {
    mount(<HistoryWorkspace mode="orders" />);
    await screen.findByRole('rowheader', { name: order.code });
    const before = requests.length;
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-12-20' } });
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-12-01' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Lọc lịch sử' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Ngày bắt đầu phải trước');
    expect(requests).toHaveLength(before);
  });

  it('uses PaymentHistoryItem.code and distinguishes pending from confirmed refunds', async () => {
    mount(<HistoryWorkspace mode="payments" />);
    expect(await screen.findByRole('rowheader', { name: payment.code })).toBeInTheDocument();
    expect(screen.queryByText(payment.id)).not.toBeInTheDocument();
    expect(screen.getByText('Đã hoàn một phần')).toBeInTheDocument();
    expect(screen.getByText('Khớp')).toBeInTheDocument();
    fireEvent.click(screen.getByText(`Chi tiết giao dịch ${payment.code}`));
    const refunds = screen.getByRole('list');
    expect(within(refunds).getByText('Đang chờ')).toBeInTheDocument();
    expect(within(refunds).getByText('Thành công')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử thanh toán lại' })).not.toBeInTheDocument();
    expect(requests.every((request) => request.method === 'get')).toBe(true);
  });

  it('paginates payment history on the server and handles an empty filtered result', async () => {
    respond = (config) => config.params.fromDate ? page<PaymentHistoryItem>([]) : page([{ ...payment, code: config.params.page === 2 ? 'PAY-PAGE-TWO' : payment.code }], config.params.page, 21);
    mount(<HistoryWorkspace mode="payments" />);
    await screen.findByRole('rowheader', { name: payment.code });
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(await screen.findByRole('rowheader', { name: 'PAY-PAGE-TWO' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2020-01-01' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Lọc lịch sử' }));
    expect(await screen.findByText('Chưa có thanh toán trong khoảng ngày đã chọn')).toBeInTheDocument();
    expect(requests.at(-1)?.params.page).toBe(1);
  });

  it('never retries an unknown or review-required payment while viewing history', async () => {
    respond = () => page([{ ...payment, status: 'ReviewRequired', succeededAt: null }]);
    mount(<HistoryWorkspace mode="payments" />);
    await screen.findByRole('rowheader', { name: payment.code });
    expect(screen.getByText('Cần kiểm tra')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử thanh toán lại' })).not.toBeInTheDocument();
    expect(requests.every((request) => request.method === 'get')).toBe(true);
  });
});
