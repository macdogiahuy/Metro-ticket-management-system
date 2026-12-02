import apiClient, { createIdempotencyKey, toApiProblem } from '../lib/axios';
import type {
  FareQuoteResponse, JourneySearchResponse, LineCatalogResponse, MeResult, MetroMapResponse,
  MetroStationSearchResponse, ProblemDetails, RegisterResult, ServiceStatusResponse,
  StationCatalogResponse, TicketPage, TokenResult,
} from './types';

const operatorCode = import.meta.env.VITE_OPERATOR_CODE?.trim() || undefined;

function withOperator(params: Record<string, string | number | undefined> = {}) {
  const result: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') result[key] = value;
  if (operatorCode) result.operatorCode = operatorCode;
  return { params: result };
}

// Normalise every backend failure into one shape for the UI (400/401/403/404/409/422/429/500).
export async function unwrap<T>(promise: Promise<{ data: T }>): Promise<T> {
  try {
    return (await promise).data;
  } catch (error) {
    const problem: ProblemDetails = toApiProblem(error);
    const wrapped = new Error(problem.detail || problem.title || 'Không thể kết nối đến hệ thống Metro.') as Error & {
      status: number; code?: string; problem?: ProblemDetails;
    };
    wrapped.status = problem.status ?? 0;
    wrapped.code = problem.code;
    wrapped.problem = problem;
    throw wrapped;
  }
}

export const metroApi = {
  lines: () => unwrap<LineCatalogResponse>(apiClient.get('/api/v1/lines', withOperator())),
  stations: (filters: { lineId?: string; status?: string; search?: string } = {}) =>
    unwrap<StationCatalogResponse>(apiClient.get('/api/v1/stations', withOperator(filters))),
  map: () => unwrap<MetroMapResponse>(apiClient.get('/api/v1/metro/map', withOperator())),
  searchStations: (q: string, lineId?: string) =>
    unwrap<MetroStationSearchResponse>(apiClient.get('/api/v1/metro/stations/search', withOperator({ q, lineId }))),
  journeys: (originStationId: string, destinationStationId: string) =>
    unwrap<JourneySearchResponse>(apiClient.get('/api/v1/journeys', withOperator({ originStationId, destinationStationId }))),
  fareQuote: (input: Record<string, string | undefined>) =>
    unwrap<FareQuoteResponse>(apiClient.get('/api/v1/fares/quote', withOperator(input))),
  serviceStatus: (filters: { lineId?: string; stationId?: string } = {}) =>
    unwrap<ServiceStatusResponse>(apiClient.get('/api/v1/service-status', withOperator(filters))),
  tickets: (page = 1) =>
    unwrap<TicketPage>(apiClient.get('/api/v1/tickets', withOperator({ page, pageSize: 20 }))),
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
  me: (accessToken?: string) => unwrap<MeResult>(apiClient.get('/api/v1/auth/me',
    accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {})),
  logout: (refreshToken: string) => unwrap<void>(apiClient.post('/api/v1/auth/logout', { refreshToken })),
};

// Writes that follow the backend's idempotency convention.
export const idempotent = {
  key: (prefix: string) => `${prefix}-${createIdempotencyKey()}`.slice(0, 128),
};
