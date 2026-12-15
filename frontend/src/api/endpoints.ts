import apiClient, { createIdempotencyKey, toApiProblem } from '../lib/axios';
import type {
  FareQuoteResponse, GateBoardingTripList, GateDeviceList, JourneySearchResponse, LineCatalogResponse, MeResult, MetroMapGeometry, MetroMapLine, MetroMapResponse,
  MetroStationReferenceResponse, MetroStationSearchResponse, ProblemDetails, RegisterResult, ServiceStatusResponse,
  StationCatalogResponse, TicketDetail, TicketPage, TokenResult, UpsertLineGeometryRequest,
} from './types';

const operatorCode = import.meta.env.VITE_OPERATOR_CODE?.trim() || undefined;

function withOperator(params: Record<string, string | number | undefined> = {}, explicitOperatorCode?: string) {
  const result: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') result[key] = value;
  const selectedOperator = explicitOperatorCode || operatorCode;
  if (selectedOperator) result.operatorCode = selectedOperator;
  return { params: result };
}

export type ApiError = Error & {
  status: number;
  code?: string;
  problem?: ProblemDetails;
};

// Normalise every backend failure into one shape for the UI (400/401/403/404/409/422/429/500).
export async function unwrap<T>(promise: Promise<{ data: T }>): Promise<T> {
  try {
    return (await promise).data;
  } catch (error) {
    const problem: ProblemDetails = toApiProblem(error);
    const wrapped = new Error(problem.detail || problem.title || 'Không thể kết nối đến hệ thống Metro.') as ApiError;
    wrapped.status = problem.status ?? 0;
    wrapped.code = problem.code;
    wrapped.problem = problem;
    throw wrapped;
  }
}

export const metroApi = {
  lines: (filters: { status?: string } = {}) =>
    unwrap<LineCatalogResponse>(apiClient.get('/api/v1/lines', withOperator(filters))),
  stations: (filters: { lineId?: string; status?: string; search?: string } = {}) =>
    unwrap<StationCatalogResponse>(apiClient.get('/api/v1/stations', withOperator(filters))),
  map: () => unwrap<MetroMapResponse>(apiClient.get('/api/v1/metro/map', withOperator())),
  searchStations: (q: string, lineId?: string) =>
    unwrap<MetroStationSearchResponse>(apiClient.get('/api/v1/metro/stations/search', withOperator({ q, lineId }))),
  stationReference: (stationId: string) =>
    unwrap<MetroStationReferenceResponse>(apiClient.get(`/api/v1/metro/stations/${stationId}/reference`, withOperator())),
  journeys: (originStationId: string, destinationStationId: string) =>
    unwrap<JourneySearchResponse>(apiClient.get('/api/v1/journeys', withOperator({ originStationId, destinationStationId }))),
  fareQuote: (input: Record<string, string | undefined>) =>
    unwrap<FareQuoteResponse>(apiClient.get('/api/v1/fares/quote', withOperator(input))),
  serviceStatus: (filters: { lineId?: string; stationId?: string } = {}) =>
    unwrap<ServiceStatusResponse>(apiClient.get('/api/v1/service-status', withOperator(filters))),
  tickets: (page = 1, signal?: AbortSignal) =>
    unwrap<TicketPage>(apiClient.get('/api/v1/tickets', { ...withOperator({ page, pageSize: 20 }), signal })),
  ticketDetail: (id: string, signal?: AbortSignal) =>
    unwrap<TicketDetail>(apiClient.get(`/api/v1/tickets/${id}`, { ...withOperator(), signal })),
  // The FE-05 viewer owns and releases its private QR object URL.
  ticketQrBlob: (id: string, signal?: AbortSignal) =>
    unwrap<Blob>(apiClient.get(`/api/v1/tickets/${id}/qr`, { ...withOperator(), responseType: 'blob', signal })),
  ticketQr: async (id: string) => {
    const response = await apiClient.get(`/api/v1/tickets/${id}/qr`, { ...withOperator(), responseType: 'blob' });
    return URL.createObjectURL(response.data as Blob);
  },
};

export const authApi = {
  register: (body: { email: string; password: string; fullName: string; birthDate: string }) =>
    unwrap<RegisterResult>(apiClient.post('/api/v1/auth/register', body)),
  verifyEmail: (body: { email: string; code: string }) => unwrap<void>(apiClient.post('/api/v1/auth/verify-email', body)),
  login: (body: { email: string; password: string }) => unwrap<TokenResult>(apiClient.post('/api/v1/auth/login', body)),
  refresh: (refreshToken: string) => unwrap<TokenResult>(apiClient.post('/api/v1/auth/refresh', { refreshToken })),
  me: (accessToken?: string) => unwrap<MeResult>(apiClient.get('/api/v1/auth/me',
    accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {})),
  logout: (refreshToken: string) => unwrap<void>(apiClient.post('/api/v1/auth/logout', { refreshToken })),
};

// Writes that follow the backend's idempotency convention.
export const idempotent = {
  key: (prefix: string) => `${prefix}-${createIdempotencyKey()}`.slice(0, 128),
};

import type {
  BookingResponse, EligibilityEvidenceItem,
  GateEscalationItem, GateQrAccessRequest, GateQrChallengeRequest, GateQrReceipt, GateScanResult, GateTicketLookup,
  HistoryFilters, OrderHistoryItem, PagedResult, PaymentHistoryItem,
  PaymentResponse, ProfileResponse, RefundResponse, RevenueReportResponse,
  TicketChangeResponse, TicketReportResponse, TripSuggestionResponse,
} from './types';

function idemHeaders(prefix: string, explicitKey?: string) {
  return { headers: { 'Idempotency-Key': explicitKey || idempotent.key(prefix) } };
}

export const bookingApi = {
  createOrder: (body: Record<string, unknown>, explicitOperatorCode?: string) =>
    unwrap<BookingResponse>(apiClient.post('/api/v1/orders', body, {
      params: { operatorCode: explicitOperatorCode || operatorCode },
      ...idemHeaders('order-create'),
    })),
  getOrder: (id: string) => unwrap<BookingResponse>(apiClient.get(`/api/v1/orders/${id}`, withOperator())),
  confirmOrder: (id: string, orderVersion: number, expectedTotalMinor: number) =>
    unwrap<BookingResponse>(apiClient.post(`/api/v1/orders/${id}/confirm`, { orderVersion, expectedTotalMinor }, { ...withOperator(), ...idemHeaders('order-confirm') })),
  cancelOrder: (id: string, orderVersion?: number) =>
    unwrap<BookingResponse>(apiClient.post(`/api/v1/orders/${id}/cancel`, { orderVersion }, { ...withOperator(), ...idemHeaders('order-cancel') })),
  issueFreeChild: (id: string, orderVersion: number) =>
    unwrap<{ orderId: string; orderVersion: number; status: string; ticketIds: string[] }>(
      apiClient.post(`/api/v1/orders/${id}/issue-free`, { orderVersion }, { ...withOperator(), ...idemHeaders('order-free') }),
    ),
  getSuggestion: (id: string) =>
    unwrap<TripSuggestionResponse>(apiClient.get(`/api/v1/orders/${id}/suggestion`, withOperator())),
  listConsents: async (page = 1) => {
    const raw = await unwrap<string[] | PagedResult<string | BookingResponse>>(apiClient.get('/api/v1/orders/consents', withOperator({ page, pageSize: 20 })));
    const entries = Array.isArray(raw) ? raw : raw.items ?? [];
    const hydrated = await Promise.all(
      entries.map((entry) => (typeof entry === 'string' ? bookingApi.getOrder(entry) : Promise.resolve(entry))),
    );
    return { items: hydrated };
  },
  respondConsent: (orderId: string, orderVersion: number, consentId: string, decision: 'ACCEPT' | 'DECLINE' | 'WITHDRAW') =>
    unwrap<BookingResponse>(apiClient.post(`/api/v1/orders/${orderId}/consent`, { orderVersion, consentId, decision }, { ...withOperator(), ...idemHeaders('consent') })),
  listOrders: (page = 1, filters: HistoryFilters = {}, signal?: AbortSignal) =>
    unwrap<TicketPage<OrderHistoryItem>>(apiClient.get('/api/v1/orders', { ...withOperator({ page, pageSize: 20, ...filters }), signal })),
};

export const paymentApi = {
  createPayment: (orderId: string, orderVersion?: number) => {
    const key = idempotent.key('pay-create');
    return unwrap<PaymentResponse>(apiClient.post('/api/v1/payments', { orderId, idempotencyKey: key, orderVersion }, { ...withOperator(), ...idemHeaders('pay-create', key) }));
  },
  getPayment: (id: string) => unwrap<PaymentResponse>(apiClient.get(`/api/v1/payments/${id}`, withOperator())),
  retryPayment: async (id: string) => {
    const res = await unwrap<{ payment: PaymentResponse; retried: boolean }>(
      apiClient.post(`/api/v1/payments/${id}/retry`, {}, { ...withOperator(), ...idemHeaders('pay-retry') }),
    );
    return res.payment;
  },
  listPayments: (page = 1, filters: HistoryFilters = {}, signal?: AbortSignal) =>
    unwrap<TicketPage<PaymentHistoryItem>>(apiClient.get('/api/v1/payments', { ...withOperator({ page, pageSize: 20, ...filters }), signal })),
  createRefund: (body: { paymentId: string; ticketId: string; reasonType: string; requestedAmountMinor: number; reason?: string }) =>
    unwrap<RefundResponse>(apiClient.post('/api/v1/refunds', body, { ...withOperator(), ...idemHeaders('refund') })),
  getRefund: (id: string) => unwrap<RefundResponse>(apiClient.get(`/api/v1/refunds/${id}`, withOperator())),
  approveRefund: (id: string, approvedAmountMinor: number, decisionReason: string) =>
    unwrap<RefundResponse>(apiClient.post(`/api/v1/refunds/${id}/approve`, { approvedAmountMinor, decisionReason }, { ...withOperator(), ...idemHeaders('refund-approve') })),
};

export const ticketChangeApi = {
  create: (ticketId: string, body: { requestedServiceDate: string; reasonType: string; newOriginStationId?: string; newDestinationStationId?: string; decisionReason?: string }) =>
    unwrap<TicketChangeResponse>(apiClient.post(`/api/v1/tickets/${ticketId}/change-requests`, body, { ...withOperator(), ...idemHeaders('change-create') })),
  get: (id: string) => unwrap<TicketChangeResponse>(apiClient.get(`/api/v1/ticket-change-requests/${id}`, withOperator())),
  approve: (id: string, decisionReason: string) =>
    unwrap<TicketChangeResponse>(apiClient.post(`/api/v1/ticket-change-requests/${id}/approve`, { decisionReason }, { ...withOperator(), ...idemHeaders('change-approve') })),
};

export const profileApi = {
  getMe: () => unwrap<ProfileResponse>(apiClient.get('/api/v1/me')),
  updateMe: (body: { fullName: string; birthDate?: string; locale?: string; phoneNumber?: string; emailNotifications?: boolean; citizenId?: string }) =>
    unwrap<ProfileResponse>(apiClient.put('/api/v1/me', body)),
  listMyEligibility: () => unwrap<EligibilityEvidenceItem[] | PagedResult<EligibilityEvidenceItem>>(apiClient.get('/api/v1/me/eligibility')),
  getEligibility: (id: string) => unwrap<EligibilityEvidenceItem>(apiClient.get(`/api/v1/me/eligibility/${id}`)),
  createEligibility: (body: { category: 'STUDENT' | 'ELDERLY' | 'CHILD_UNDER_6'; validFrom: string; validTo?: string; citizenId?: string }, files: File[] = []) => {
    const form = new FormData();
    Object.entries(body).forEach(([key, value]) => { if (value !== undefined) form.append(key, value); });
    files.forEach(file => form.append('files', file));
    return unwrap<EligibilityEvidenceItem>(apiClient.post('/api/v1/me/eligibility', form));
  },
  deleteEligibility: (id: string) => unwrap<void>(apiClient.delete(`/api/v1/me/eligibility/${id}`)),
  uploadEvidence: (id: string, files: File | File[], replaceEvidenceId?: string) => {
    const form = new FormData();
    const list = Array.isArray(files) ? files : [files];
    list.forEach((f) => form.append('files', f));
    return unwrap<EligibilityEvidenceItem>(
      apiClient.post(`/api/v1/me/eligibility/${id}/evidence`, form, {
        params: replaceEvidenceId ? { replaceEvidenceId } : undefined,
      }),
    );
  },
  downloadEvidence: (id: string, evidenceId?: string) =>
    unwrap<Blob>(
      apiClient.get(`/api/v1/me/eligibility/${id}/evidence`, {
        params: evidenceId ? { evidenceId } : undefined,
        responseType: 'blob',
      }),
    ),
};

export const gateApi = {
  boardingTrips: (stationId: string, explicitOperatorCode?: string) =>
    unwrap<GateBoardingTripList>(apiClient.get('/api/v1/gate/trips', withOperator({ stationId }, explicitOperatorCode))),
  devices: (stationId: string, action: 'ENTRY' | 'EXIT', explicitOperatorCode?: string) =>
    unwrap<GateDeviceList>(apiClient.get('/api/v1/gate/devices', withOperator({ stationId, action }, explicitOperatorCode))),
  scan: (requestId: string, body: Record<string, unknown>, explicitOperatorCode?: string) =>
    unwrap<GateScanResult>(apiClient.post('/api/v1/gate/scans', { requestId, ...body }, { ...withOperator({}, explicitOperatorCode), ...idemHeaders('gate-scan', requestId) })),
  getScan: (requestId: string, explicitOperatorCode?: string) => unwrap<GateScanResult>(apiClient.get(`/api/v1/gate/scans/${requestId}`, withOperator({}, explicitOperatorCode))),
  resolve: (requestId: string, body: Record<string, unknown>, explicitOperatorCode?: string) =>
    unwrap<GateScanResult>(apiClient.post('/api/v1/gate/resolutions', { requestId, ...body }, { ...withOperator({}, explicitOperatorCode), ...idemHeaders('gate-res', requestId) })),
  lookup: (body: { ticketCode?: string; phone?: string; qrToken?: string; reason: string }, explicitOperatorCode?: string) =>
    unwrap<GateTicketLookup>(apiClient.post('/api/v1/gate/lookup', body, withOperator({}, explicitOperatorCode))),
  escalations: (page = 1) =>
    unwrap<PagedResult<GateEscalationItem>>(apiClient.get('/api/v1/gate/escalations', withOperator({ page, pageSize: 20 }))),
  createQrChallenge: (ticketId: string, body: GateQrChallengeRequest) =>
    unwrap<GateQrReceipt>(apiClient.post(`/api/v1/gate/tickets/${ticketId}/qr-challenges`, body, { ...withOperator(), ...idemHeaders('qr-chal', body.requestId) })),
  requestQrSupport: (ticketId: string, body: GateQrAccessRequest) =>
    unwrap<GateQrReceipt>(apiClient.post(`/api/v1/gate/tickets/${ticketId}/qr-support`, body, { ...withOperator(), ...idemHeaders('qr-sup', body.requestId) })),
  getQrReceipt: (requestId: string) =>
    unwrap<GateQrReceipt>(apiClient.get(`/api/v1/gate/qr-requests/${requestId}`, withOperator())),
  getQrImage: (requestId: string, signal: AbortSignal) =>
    unwrap<Blob>(apiClient.get(`/api/v1/gate/qr-requests/${requestId}/image`, { ...withOperator(), responseType: 'blob', signal })),
};

export const adminApi = {
  downloadEligibilityEvidence: (id: string, evidenceId: string) =>
    unwrap<Blob>(apiClient.get(`/api/v1/eligibility/${id}/evidence`, { params: { evidenceId }, responseType: 'blob' })),
  eligibilityQueue: (status?: string, page = 1) =>
    unwrap<PagedResult<EligibilityEvidenceItem>>(apiClient.get('/api/v1/eligibility', { params: { status: status || undefined, page, pageSize: 20 } })),
  decideEligibility: (id: string, body: { decision: string; reason: string; validFrom?: string; validTo?: string; documentBirthDate?: string }) =>
    unwrap<EligibilityEvidenceItem>(apiClient.post(`/api/v1/eligibility/${id}/decision`, body)),
  holdEligibility: (id: string, evidenceHold: boolean, reason: string) =>
    unwrap<EligibilityEvidenceItem>(apiClient.put(`/api/v1/eligibility/${id}/hold`, { evidenceHold, reason })),
  updateLineColor: (lineId: string, color: string, reason: string, explicitKey?: string) =>
    unwrap<MetroMapLine>(apiClient.put(`/api/v1/admin/metro/lines/${lineId}/color`, { color, reason }, { ...withOperator(), ...idemHeaders('line-color', explicitKey) })),
  updateLineGeometry: (lineId: string, body: UpsertLineGeometryRequest, explicitKey?: string) =>
    unwrap<MetroMapGeometry>(apiClient.put(`/api/v1/admin/metro/lines/${lineId}/geometry`, body, { ...withOperator(), ...idemHeaders('line-geometry', explicitKey) })),
  revenueReport: (from: string, to: string, filters: { lineId?: string; ticketProductId?: string; paymentStatus?: string } = {}) =>
    unwrap<RevenueReportResponse>(apiClient.get('/api/v1/reports/revenue', withOperator({ from, to, ...filters }))),
  ticketsReport: (from: string, to: string, filters: { lineId?: string; ticketProductId?: string; ticketStatus?: string; issuanceStatus?: string; page?: number; pageSize?: number } = {}) =>
    unwrap<TicketReportResponse>(apiClient.get('/api/v1/reports/tickets', withOperator({ from, to, ...filters }))),
  exportRevenueCsv: async (from: string, to: string, purpose: string, filters: { lineId?: string; ticketProductId?: string; paymentStatus?: string } = {}) => {
    const res = await apiClient.get('/api/v1/reports/revenue/export', { ...withOperator({ from, to, purpose, ...filters }), responseType: 'blob' });
    return URL.createObjectURL(res.data as Blob);
  },
};
