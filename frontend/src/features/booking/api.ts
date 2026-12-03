import apiClient from '../../lib/axios';
import { useSessionStore, type MetroRole } from '../../app/session-store';
import type {
  AuthUser,
  BookingResponse,
  BookingSelection,
  CatalogLine,
  CatalogStation,
  FareQuoteResponse,
  FreeIssueResult,
  IssuedTicketSummary,
  PaymentResponse,
  RetryPaymentResult,
  TicketProduct,
  TripSuggestionResponse,
} from './types';

export const DEFAULT_OPERATOR_CODE: string | undefined =
  import.meta.env.VITE_OPERATOR_CODE || undefined;

interface BackendLineResponse {
  operatorCode: string;
  lines: Array<{
    id: string;
    code: string;
    name: string;
    status: string;
    stops: Array<{
      stationId: string;
      stationCode: string;
      stationName: string;
      stationStatus: string;
      direction: number;
      sequenceNo: number;
    }>;
  }>;
}

interface BackendStationResponse {
  operatorCode: string;
  stations: Array<{
    id: string;
    code: string;
    name: string;
    stationType: string;
    status: string;
  }>;
}

export function generateIdempotencyKey(prefix: string = 'key'): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replaceAll('-', '').slice(0, 12)
      : Math.random().toString(36).substring(2, 12);
  const timestamp = Date.now().toString(36);
  return `${prefix}-${timestamp}-${random}`.slice(0, 120);
}

export async function registerAccount(
  email: string,
  password: string,
  fullName: string,
  birthDate: string
): Promise<{ userId: string; devVerificationCode?: string }> {
  const { data } = await apiClient.post<{ userId: string; devVerificationCode?: string }>(
    '/api/v1/auth/register',
    { email, password, fullName, birthDate }
  );
  if (data.devVerificationCode) {
    await apiClient.post('/api/v1/auth/verify-email', {
      email,
      code: data.devVerificationCode,
    });
  }
  return data;
}

export async function loginWithPassword(
  email: string,
  password: string
): Promise<AuthUser> {
  const { data } = await apiClient.post<{
    accessToken: string;
    refreshToken: string;
    expiresAt: string;
  }>('/api/v1/auth/login', { email, password });

  const { data: me } = await apiClient.get<AuthUser>('/api/v1/auth/me', {
    headers: { Authorization: `Bearer ${data.accessToken}` },
  });

  useSessionStore.getState().establishSession(
    { accessToken: data.accessToken, refreshToken: data.refreshToken },
    { ...me, roles: me.roles as MetroRole[] }
  );

  return me;
}

export async function getCurrentUser(): Promise<AuthUser> {
  const { data } = await apiClient.get<AuthUser>('/api/v1/auth/me');
  return data;
}

export async function logoutSession(): Promise<void> {
  const refreshToken = useSessionStore.getState().refreshToken;
  try {
    if (refreshToken) {
      await apiClient.post('/api/v1/auth/logout', { refreshToken });
    }
  } finally {
    useSessionStore.getState().clearSession();
  }
}

export async function fetchCatalogLines(
  operatorCode: string | undefined = DEFAULT_OPERATOR_CODE
): Promise<{ lines: CatalogLine[]; operatorCode: string }> {
  const { data } = await apiClient.get<BackendLineResponse>('/api/v1/lines', {
    params: operatorCode ? { status: 'ACTIVE', operatorCode } : { status: 'ACTIVE' },
  });

  const mapped: CatalogLine[] = (data.lines ?? []).map((line) => {
    const stationMap = new Map<string, CatalogStation>();
    for (const stop of line.stops ?? []) {
      if (!stationMap.has(stop.stationId)) {
        stationMap.set(stop.stationId, {
          id: stop.stationId,
          code: stop.stationCode,
          name: stop.stationName,
          sequenceOrder: stop.sequenceNo,
          status: stop.stationStatus,
        });
      }
    }
    const stations = Array.from(stationMap.values()).sort(
      (a, b) => a.sequenceOrder - b.sequenceOrder
    );
    return {
      id: line.id,
      code: line.code,
      name: line.name,
      status: line.status,
      stations,
    };
  });

  return { lines: mapped, operatorCode: data.operatorCode || operatorCode || '' };
}

export async function fetchCatalogStations(
  lineId?: string,
  operatorCode: string | undefined = DEFAULT_OPERATOR_CODE
): Promise<CatalogStation[]> {
  const { data } = await apiClient.get<BackendStationResponse>('/api/v1/stations', {
    params: operatorCode ? { lineId, status: 'ACTIVE', operatorCode } : { lineId, status: 'ACTIVE' },
  });
  return (data.stations ?? []).map((st, idx) => ({
    id: st.id,
    code: st.code,
    name: st.name,
    stationType: st.stationType,
    status: st.status,
    sequenceOrder: idx + 1,
  }));
}

export async function fetchTicketProducts(
  operatorCode: string | undefined = DEFAULT_OPERATOR_CODE
): Promise<TicketProduct[]> {
  const singleCode = import.meta.env.VITE_PRODUCT_CODE_SINGLE?.trim();
  const passCodes = [
    import.meta.env.VITE_PRODUCT_CODE_DAY?.trim(),
    import.meta.env.VITE_PRODUCT_CODE_MONTHLY?.trim(),
  ].filter((code): code is string => Boolean(code));

  const products: TicketProduct[] = [];

  // SINGLE_TRIP requires originStationId + destinationStationId in GET /api/v1/fares/quote,
  // so provide product metadata up front and resolve its id/price after the user selects stations.
  if (singleCode) {
    products.push({
      id: '',
      productCode: singleCode,
      name: 'Vé lượt (Single Trip)',
      subtitle: 'Linh hoạt theo hành trình',
      type: 'SINGLE_TRIP',
    });
  }

  if (passCodes.length === 0) {
    return products;
  }

  const passResults = await Promise.all<TicketProduct | null>(
    passCodes.map(async (productCode) => {
      try {
        const quote = await fetchFareQuote({ productCode, operatorCode });
        if (!quote.product?.id) return null;
        const productType = quote.product.productType as TicketProduct['type'];
        const product: TicketProduct = {
          id: quote.product.id,
          productCode: quote.product.code,
          name: quote.product.name,
          type: productType,
          basePriceMinor: quote.baseAmountMinor,
        };
        return product;
      } catch {
        return null;
      }
    })
  );

  return [...products, ...passResults.filter((item): item is TicketProduct => item !== null)];
}

export async function fetchFareQuote(params: {
  ticketProductId?: string;
  productCode?: string;
  originStationId?: string;
  destinationStationId?: string;
  travelDate?: string;
  eligibilityGroup?: string;
  operatorCode?: string;
}): Promise<FareQuoteResponse> {
  const { data } = await apiClient.get<FareQuoteResponse>('/api/v1/fares/quote', {
    params: {
      ...params,
      operatorCode: params.operatorCode ?? DEFAULT_OPERATOR_CODE,
    },
  });
  return data;
}

export async function createOrder(
  selection: BookingSelection,
  operatorCode: string | undefined = DEFAULT_OPERATOR_CODE,
  idempotencyKey?: string
): Promise<BookingResponse> {
  const key = idempotencyKey ?? generateIdempotencyKey('order');
  const query = operatorCode ? `?operatorCode=${encodeURIComponent(operatorCode)}` : '';
  const { data } = await apiClient.post<BookingResponse>(
    `/api/v1/orders${query}`,
    selection,
    {
      headers: {
        'Idempotency-Key': key,
      },
    }
  );
  return data;
}

export async function confirmOrder(
  orderId: string,
  orderVersion: number,
  expectedTotalMinor: number,
  idempotencyKey?: string
): Promise<BookingResponse> {
  const key = idempotencyKey ?? generateIdempotencyKey('confirm');
  const { data } = await apiClient.post<BookingResponse>(
    `/api/v1/orders/${orderId}/confirm`,
    {
      orderVersion,
      expectedTotalMinor,
    },
    {
      headers: {
        'Idempotency-Key': key,
      },
    }
  );
  return data;
}

export async function createPayment(
  orderId: string,
  orderVersion: number = 1,
  idempotencyKey?: string
): Promise<PaymentResponse> {
  const key = idempotencyKey ?? generateIdempotencyKey('payment');
  const { data } = await apiClient.post<PaymentResponse>(
    '/api/v1/payments',
    {
      orderId,
      orderVersion,
      idempotencyKey: key,
    },
    {
      headers: {
        'Idempotency-Key': key,
      },
    }
  );
  return data;
}

export async function getPayment(paymentId: string): Promise<PaymentResponse> {
  const { data } = await apiClient.get<PaymentResponse>(`/api/v1/payments/${paymentId}`);
  return data;
}

export async function getOrder(orderId: string): Promise<BookingResponse> {
  const { data } = await apiClient.get<BookingResponse>(`/api/v1/orders/${orderId}`);
  return data;
}

export async function retryPayment(
  paymentId: string,
  idempotencyKey?: string
): Promise<RetryPaymentResult> {
  const key = idempotencyKey ?? generateIdempotencyKey('retry');
  const { data } = await apiClient.post<RetryPaymentResult>(
    `/api/v1/payments/${paymentId}/retry`,
    {},
    {
      headers: {
        'Idempotency-Key': key,
      },
    }
  );
  return data;
}

export async function cancelOrder(
  orderId: string,
  orderVersion: number = 1,
  reason: string = 'BUYER_CANCELLED',
  idempotencyKey?: string
): Promise<BookingResponse> {
  const key = idempotencyKey ?? generateIdempotencyKey('cancel');
  const { data } = await apiClient.post<BookingResponse>(
    `/api/v1/orders/${orderId}/cancel`,
    {
      orderVersion,
      reason,
    },
    {
      headers: {
        'Idempotency-Key': key,
      },
    }
  );
  return data;
}

export async function fetchMyTickets(
  operatorCode: string | undefined = DEFAULT_OPERATOR_CODE
): Promise<IssuedTicketSummary[]> {
  const { data } = await apiClient.get<{ items: IssuedTicketSummary[] }>('/api/v1/tickets', {
    params: operatorCode ? { operatorCode, page: 1, pageSize: 20 } : { page: 1, pageSize: 20 },
  });
  return data.items ?? [];
}

export async function fetchTicketById(
  ticketId: string,
  operatorCode: string | undefined = DEFAULT_OPERATOR_CODE
): Promise<IssuedTicketSummary> {
  const { data } = await apiClient.get<{ ticket: IssuedTicketSummary }>(
    `/api/v1/tickets/${ticketId}`,
    { params: operatorCode ? { operatorCode } : undefined }
  );
  return data.ticket;
}

export async function issueFreeOrder(
  orderId: string,
  orderVersion: number,
  operatorCode: string | undefined = DEFAULT_OPERATOR_CODE,
  idempotencyKey?: string
): Promise<FreeIssueResult> {
  const key = idempotencyKey ?? generateIdempotencyKey('issue-free');
  const { data } = await apiClient.post<FreeIssueResult>(
    `/api/v1/orders/${orderId}/issue-free`,
    { orderVersion },
    {
      params: operatorCode ? { operatorCode } : undefined,
      headers: {
        'Idempotency-Key': key,
      },
    }
  );
  return data;
}

export async function fetchTicketQrBlobUrl(
  ticketId: string,
  operatorCode: string | undefined = DEFAULT_OPERATOR_CODE
): Promise<string> {
  const { data } = await apiClient.get<Blob>(`/api/v1/tickets/${ticketId}/qr`, {
    params: operatorCode ? { operatorCode } : undefined,
    responseType: 'blob',
  });
  return URL.createObjectURL(data);
}

export async function fetchOrderSuggestion(
  orderId: string
): Promise<TripSuggestionResponse> {
  const { data } = await apiClient.get<TripSuggestionResponse>(
    `/api/v1/orders/${orderId}/suggestion`
  );
  return data;
}
