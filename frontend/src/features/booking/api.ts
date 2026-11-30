import apiClient from '../../lib/axios';
import type {
  BookingSelection,
  BookingResponse,
  PaymentResponse,
  RetryPaymentResult,
  CatalogLine,
  CatalogStation,
  TicketProduct,
} from './types';

export function generateIdempotencyKey(prefix: string = 'key'): string {
  const random = Math.random().toString(36).substring(2, 10);
  const timestamp = Date.now().toString(36);
  return `${prefix}-${timestamp}-${random}`;
}

export async function fetchCatalogLines(): Promise<CatalogLine[]> {
  try {
    const { data } = await apiClient.get<CatalogLine[]>('/api/v1/catalog/lines');
    return data;
  } catch {
    // Fallback sample lines if catalog API has not seeded or is offline
    return [
      {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Tuyến 1: Bến Thành – Suối Tiên',
        code: 'L1',
        color: '#0066cc',
        stations: [
          { id: '22222222-2222-2222-2222-222222222201', name: 'Ga Bến Thành', code: 'BT', sequenceOrder: 1 },
          { id: '22222222-2222-2222-2222-222222222202', name: 'Ga Nhà hát Thành phố', code: 'NHTP', sequenceOrder: 2 },
          { id: '22222222-2222-2222-2222-222222222203', name: 'Ga Ba Son', code: 'BS', sequenceOrder: 3 },
          { id: '22222222-2222-2222-2222-222222222204', name: 'Ga Công viên Văn Thánh', code: 'VT', sequenceOrder: 4 },
          { id: '22222222-2222-2222-2222-222222222205', name: 'Ga Tân Cảng', code: 'TC', sequenceOrder: 5 },
          { id: '22222222-2222-2222-2222-222222222206', name: 'Ga Thảo Điền', code: 'TD', sequenceOrder: 6 },
          { id: '22222222-2222-2222-2222-222222222207', name: 'Ga Suối Tiên', code: 'ST', sequenceOrder: 7 },
        ],
      },
    ];
  }
}

export async function fetchCatalogStations(lineId: string): Promise<CatalogStation[]> {
  try {
    const { data } = await apiClient.get<CatalogStation[]>(`/api/v1/catalog/lines/${lineId}/stations`);
    return data;
  } catch {
    return [];
  }
}

export async function fetchTicketProducts(): Promise<TicketProduct[]> {
  return [
    {
      id: '33333333-3333-3333-3333-333333333301',
      productCode: 'SINGLE_TRIP',
      name: 'Vé lượt (Single Trip)',
      type: 'SINGLE_TRIP',
      basePriceMinor: 15000,
      description: 'Vé đi một chặng giữa 2 ga lựa chọn trong ngày',
    },
    {
      id: '33333333-3333-3333-3333-333333333302',
      productCode: 'PASS_1D',
      name: 'Vé 1 ngày (Day Pass)',
      type: 'PASS_1D',
      basePriceMinor: 40000,
      description: 'Đi lại không giới hạn số lượt trong 24 giờ',
    },
    {
      id: '33333333-3333-3333-3333-333333333303',
      productCode: 'PASS_3D',
      name: 'Vé 3 ngày (3-Day Pass)',
      type: 'PASS_3D',
      basePriceMinor: 90000,
      description: 'Đi lại không giới hạn trong vòng 72 giờ',
    },
    {
      id: '33333333-3333-3333-3333-333333333304',
      productCode: 'PASS_30D',
      name: 'Vé tháng (30-Day Pass)',
      type: 'PASS_30D',
      basePriceMinor: 300000,
      description: 'Đi lại không giới hạn toàn tuyến trong 30 ngày',
    },
  ];
}

export async function createOrder(
  selection: BookingSelection,
  operatorCode: string = 'METRO_HCMC',
  idempotencyKey?: string
): Promise<BookingResponse> {
  const key = idempotencyKey ?? generateIdempotencyKey('order');
  const { data } = await apiClient.post<BookingResponse>(
    `/api/v1/orders?operatorCode=${encodeURIComponent(operatorCode)}`,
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
