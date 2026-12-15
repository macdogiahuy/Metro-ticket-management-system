import type { ReactNode } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { bookingApi, metroApi, paymentApi, type ApiError } from '../src/api/endpoints';
import type {
  FareQuoteResponse, JourneySearchResponse, LineCatalogResponse,
  ServiceStatusResponse, StationCatalogResponse,
} from '../src/api/types';
import { useSessionStore } from '../src/app/session-store';
import {
  CATALOG_TICKET_TYPES, LINE_TOKEN_COLORS, evaluateEtaDisplay,
  formatCatalogError, formatVnd, getVietnamDateIso, orderedStopsForDirection,
} from '../src/features/metro/catalogHelpers';
import {
  FigmaNewsPage, FigmaPlannerPage, FigmaRoutesPage, FigmaStationsPage, FigmaTicketsPage,
} from '../src/features/metro/FigmaPublicPages';

beforeAll(() => {
  if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false, media: query, onchange: null,
        addListener: vi.fn(), removeListener: vi.fn(),
        addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
      })),
    });
  }
});

function makeApiError(status: number, code?: string, detail?: string): ApiError {
  const err = new Error(detail || 'Request failed') as ApiError;
  err.status = status;
  err.code = code;
  err.problem = { status, code, detail };
  return err;
}

function renderWithProviders(ui: ReactNode, initialEntries: string[] = ['/']) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

function LocationEcho() {
  const loc = useLocation();
  return <div data-testid="location-echo">{`${loc.pathname}${loc.search}`}</div>;
}

const sampleLines: LineCatalogResponse = {
  operatorCode: 'METRO_HN',
  dataAsOf: '2026-12-08T02:00:00Z',
  lines: [
    {
      id: 'line-1', code: 'L1', name: 'Cát Linh - Hà Đông', status: 'ACTIVE',
      openedOn: '2021-11-06', stationCount: 3, updatedAt: '2026-12-08T01:30:00Z',
      stops: [
        { stationId: 'st-b', stationCode: 'CL2', stationName: 'Ga La Thành', stationType: 'ELEVATED', stationStatus: 'ACTIVE', direction: 0, sequenceNo: 2, travelTimeSeconds: 240, distanceFromOriginM: 1200, isInterchange: true },
        { stationId: 'st-a', stationCode: 'CL1', stationName: 'Ga Cát Linh', stationType: 'ELEVATED', stationStatus: 'ACTIVE', direction: 0, sequenceNo: 1, travelTimeSeconds: 0, distanceFromOriginM: 0, isInterchange: false },
        { stationId: 'st-closed', stationCode: 'CL3', stationName: 'Ga Thái Hà', stationType: 'ELEVATED', stationStatus: 'CLOSED', direction: 0, sequenceNo: 3, travelTimeSeconds: 480, distanceFromOriginM: 2500, isInterchange: false },
        { stationId: 'st-b', stationCode: 'CL2', stationName: 'Ga La Thành', stationType: 'ELEVATED', stationStatus: 'ACTIVE', direction: 1, sequenceNo: 1, travelTimeSeconds: 0, distanceFromOriginM: 0, isInterchange: true },
        { stationId: 'st-a', stationCode: 'CL1', stationName: 'Ga Cát Linh', stationType: 'ELEVATED', stationStatus: 'ACTIVE', direction: 1, sequenceNo: 2, travelTimeSeconds: 240, distanceFromOriginM: 1200, isInterchange: false },
      ],
    },
  ],
};

const sampleStations: StationCatalogResponse = {
  operatorCode: 'METRO_HN',
  dataAsOf: '2026-12-08T02:00:00Z',
  stations: [
    {
      id: 'st-a', code: 'CL1', name: 'Ga Cát Linh', stationType: 'ELEVATED', status: 'ACTIVE',
      latitude: 21.0285, longitude: 105.828, minTransferSeconds: 180, isInterchange: false,
      lines: [{ lineId: 'line-1', lineCode: 'L1', lineName: 'Cát Linh - Hà Đông', lineStatus: 'ACTIVE', direction: 0, sequenceNo: 1, travelTimeSeconds: 0, distanceFromOriginM: 0 }],
    },
    {
      id: 'st-b', code: 'CL2', name: 'Ga La Thành', stationType: 'ELEVATED', status: 'ACTIVE',
      latitude: null, longitude: null, minTransferSeconds: 240, isInterchange: true,
      lines: [
        { lineId: 'line-1', lineCode: 'L1', lineName: 'Cát Linh - Hà Đông', lineStatus: 'ACTIVE', direction: 0, sequenceNo: 2, travelTimeSeconds: 240, distanceFromOriginM: 1200 },
        { lineId: 'line-2', lineCode: 'L2', lineName: 'Nhổn - Ga Hà Nội', lineStatus: 'ACTIVE', direction: 0, sequenceNo: 5, travelTimeSeconds: 600, distanceFromOriginM: 4200 },
      ],
    },
    {
      id: 'st-closed', code: 'CL3', name: 'Ga Thái Hà', stationType: 'UNDERGROUND', status: 'CLOSED',
      latitude: null, longitude: null, minTransferSeconds: 180, isInterchange: false,
      lines: [{ lineId: 'line-1', lineCode: 'L1', lineName: 'Cát Linh - Hà Đông', lineStatus: 'ACTIVE', direction: 0, sequenceNo: 3, travelTimeSeconds: 480, distanceFromOriginM: 2500 }],
    },
  ],
};

const sampleJourney: JourneySearchResponse = {
  operatorCode: 'METRO_HN',
  origin: { id: 'st-a', code: 'CL1', name: 'Ga Cát Linh', status: 'ACTIVE' },
  destination: { id: 'st-b', code: 'CL2', name: 'Ga La Thành', status: 'ACTIVE' },
  dataAsOf: '2026-12-08T02:00:00Z',
  options: [
    {
      optionIndex: 1, segmentCount: 4, transferCount: 1,
      estimatedDurationSeconds: 1020, estimatedDurationMinutes: 17, totalDistanceMeters: 5400,
      legs: [
        {
          lineId: 'line-1', lineCode: 'L1', lineName: 'Cát Linh - Hà Đông', direction: 0,
          fromStationId: 'st-a', fromStationCode: 'CL1', fromStationName: 'Ga Cát Linh',
          toStationId: 'st-c', toStationCode: 'IC1', toStationName: 'Ga Trung Chuyển C',
          segmentCount: 2, travelTimeSeconds: 420, distanceMeters: 2600,
          stations: [
            { stationId: 'st-a', code: 'CL1', name: 'Ga Cát Linh' },
            { stationId: 'st-c', code: 'IC1', name: 'Ga Trung Chuyển C' },
          ],
        },
        {
          lineId: 'line-2', lineCode: 'L2', lineName: 'Nhổn - Ga Hà Nội', direction: 0,
          fromStationId: 'st-c', fromStationCode: 'IC1', fromStationName: 'Ga Trung Chuyển C',
          toStationId: 'st-b', toStationCode: 'CL2', toStationName: 'Ga La Thành',
          segmentCount: 2, travelTimeSeconds: 420, distanceMeters: 2800,
          stations: [
            { stationId: 'st-c', code: 'IC1', name: 'Ga Trung Chuyển C' },
            { stationId: 'st-b', code: 'CL2', name: 'Ga La Thành' },
          ],
        },
      ],
      transfers: [
        { stationId: 'st-c', stationCode: 'IC1', stationName: 'Ga Trung Chuyển C', fromLineId: 'line-1', fromLineCode: 'L1', toLineId: 'line-2', toLineCode: 'L2', minTransferSeconds: 180 },
      ],
    },
  ],
};

const sampleQuote: FareQuoteResponse = {
  operatorCode: 'METRO_HN',
  quotedAtUtc: '2026-12-08T02:00:00Z',
  isReferenceQuote: true,
  farePolicy: { id: 'pol-1', code: 'HN-2026', version: 2, scopeKey: 'NETWORK', status: 'ACTIVE', effectiveFrom: '2026-01-01T00:00:00Z' },
  product: { id: 'prod-single', code: 'SINGLE_TRIP', name: 'Vé lượt', productType: 'SINGLE_TRIP', expiryRule: 'SINGLE_JOURNEY' },
  journey: {
    originStationId: 'st-a', originStationCode: 'CL1', originStationName: 'Ga Cát Linh',
    destinationStationId: 'st-b', destinationStationCode: 'CL2', destinationStationName: 'Ga La Thành',
    segmentCount: 4, transferCount: 1, estimatedDurationMinutes: 17,
  },
  baseAmountMinor: 12000, discountAmountMinor: 1200, totalAmountMinor: 10800, currency: 'VND',
  requestedEligibilityGroup: 'STUDENT', appliedEligibilityGroup: 'STUDENT',
  pricingSource: 'SEGMENT_FORMULA', ageReferenceDate: '2026-12-08',
  isFreeTicket: false, fallbackToOrdinary: false, verificationRequired: true,
  eligibilityNote: 'Giá tham khảo cho HSSV; khi mua thật cần hồ sơ ưu đãi đã xác thực.',
};

const sampleServiceStatus: ServiceStatusResponse = {
  operatorCode: 'METRO_HN',
  overallStatus: 'DEGRADED',
  dataAsOf: '2026-12-08T02:00:00Z',
  etaAvailable: true,
  lines: [
    { id: 'line-1', code: 'L1', name: 'Cát Linh - Hà Đông', status: 'ACTIVE', operationalState: 'DEGRADED', activeIncidentCount: 1, updatedAt: '2026-12-08T01:55:00Z' },
  ],
  stations: [
    { id: 'st-a', code: 'CL1', name: 'Ga Cát Linh', stationType: 'ELEVATED', status: 'ACTIVE', operationalState: 'NORMAL', activeIncidentCount: 0, updatedAt: '2026-12-08T01:55:00Z' },
  ],
  activeIncidents: [
    {
      id: 'inc-1', code: 'INC-2026-01', incidentType: 'SIGNAL_FAULT', severity: 'HIGH', status: 'IN_RESPONSE',
      lineId: 'line-1', stationId: 'st-a', occurredAt: '2026-12-08T01:40:00Z',
      summary: 'Gián đoạn tín hiệu khu gian Cát Linh', impactSummary: 'Tàu giãn cách thêm 5 phút', positionText: 'Km 1+200',
    },
  ],
  notices: [
    {
      id: 'not-1', code: 'NOT-01', audience: 'PASSENGER', title: 'Điều chỉnh tần suất giờ cao điểm',
      content: 'Hành khách vui lòng theo dõi bảng chỉ dẫn tại ga.', emergencyTemplate: true,
      validFrom: '2026-12-08T01:45:00Z', validTo: '2026-12-08T06:00:00Z',
    },
  ],
  etaUpdates: [
    {
      plannedTripId: 'trip-1', tripCode: 'T101', lineId: 'line-1', lineCode: 'L1', direction: 0,
      stationId: 'st-a', stationCode: 'CL1', stationName: 'Ga Cát Linh', etaStatus: 'UPDATED',
      expectedArrivalAt: '2026-12-08T02:05:00Z', recordedAt: '2026-12-08T01:59:00Z', source: 'MANUAL', note: 'Tàu đang tiến vào ga trước',
    },
    {
      plannedTripId: 'trip-2', tripCode: 'T102', lineId: 'line-1', lineCode: 'L1', direction: 1,
      stationId: 'st-b', stationCode: 'CL2', stationName: 'Ga La Thành', etaStatus: 'UPDATED',
      expectedArrivalAt: '2026-12-08T01:50:00Z', recordedAt: '2026-12-08T01:40:00Z', source: 'MANUAL',
    },
  ],
};

describe('FE-03 Catalog helpers (design tokens, UTC+7, BR-002, BR-052)', () => {
  it('uses only CSS design tokens, enforces 4 official ticket types and formats VND whole units', () => {
    expect(LINE_TOKEN_COLORS.every((c) => c.startsWith('var(--color-'))).toBe(true);
    expect(CATALOG_TICKET_TYPES.map((t) => t.productType)).toEqual(['SINGLE_TRIP', 'DAY', 'WEEK', 'MONTH']);
    expect(formatVnd(12000)).toContain('12.000');
    expect(formatVnd(12000)).not.toContain('120');
  });

  it('computes dates in Asia/Ho_Chi_Minh (UTC+7) rather than UTC', () => {
    const utcEvening = new Date('2026-12-07T18:30:00Z'); // 01:30 on Dec 8 in UTC+7
    expect(getVietnamDateIso(0, utcEvening)).toBe('2026-12-08');
    expect(getVietnamDateIso(7, utcEvening)).toBe('2026-12-15');
  });

  it('separates stops by direction and sorts by sequenceNo without interleaving', () => {
    const dir0 = orderedStopsForDirection(sampleLines.lines[0].stops, 0);
    expect(dir0.directions).toEqual([0, 1]);
    expect(dir0.stops.map((s) => s.stationCode)).toEqual(['CL1', 'CL2', 'CL3']);
    const dir1 = orderedStopsForDirection(sampleLines.lines[0].stops, 1);
    expect(dir1.stops.map((s) => s.stationCode)).toEqual(['CL2', 'CL1']);
  });

  it('enforces BR-052 for live, expired, and missing manual ETA', () => {
    const fresh = evaluateEtaDisplay(sampleServiceStatus.etaUpdates[0], '2026-12-08T02:00:00Z');
    expect(fresh.available).toBe(true);
    expect(fresh.label).toBe('Còn 5 phút');

    const expired = evaluateEtaDisplay(sampleServiceStatus.etaUpdates[1], '2026-12-08T02:00:00Z');
    expect(expired.available).toBe(false);
    expect(expired.label).toBe('Chưa có ETA cập nhật');

    const missing = evaluateEtaDisplay({ plannedTripId: 't3', stationId: 'st-a', etaStatus: 'NO_ETA_UPDATE' }, '2026-12-08T02:00:00Z');
    expect(missing.available).toBe(false);
    expect(missing.label).toBe('Chưa có ETA cập nhật');
  });

  it('maps BE-05 and BE-06 machine-readable error codes to Vietnamese messages', () => {
    expect(formatCatalogError(makeApiError(422, 'PATH_UNAVAILABLE'))).toContain('không có hành trình');
    expect(formatCatalogError(makeApiError(422, 'CHILD_SINGLE_TRIP_ONLY'))).toContain('BR-021');
    expect(formatCatalogError(makeApiError(422, 'CHILD_FREE_INELIGIBLE'))).toContain('không tự chuyển sang vé trả phí');
    expect(formatCatalogError(makeApiError(404, 'FARE_NOT_FOUND'))).toContain('Chưa có mức giá');
  });
});

describe('FE-03 UC07–UC10 screens', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    useSessionStore.getState().clearSession();
  });

  it('UC07 Lines: renders ordered stops, direction switcher, status filter, and blocks non-ACTIVE stop planning', async () => {
    const linesSpy = vi.spyOn(metroApi, 'lines').mockResolvedValue(sampleLines);
    renderWithProviders(<FigmaRoutesPage />, ['/routes']);

    expect(await screen.findByText('Cát Linh - Hà Đông')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Xem danh sách ga/i }));

    expect(screen.getByText(/#1 Ga Cát Linh \(CL1\)/)).toBeTruthy();
    expect(screen.getByText('Ga chuyển tuyến')).toBeTruthy();
    expect(screen.getByText('Không phục vụ mua mới')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Chiều về (1)' }));
    expect(screen.getByText(/#1 Ga La Thành \(CL2\)/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Kế hoạch' }));
    await waitFor(() => expect(linesSpy).toHaveBeenCalledWith({ status: 'PLANNED' }));
  });

  it('UC07 Lines: renders error + retry and empty states properly', async () => {
    const linesSpy = vi.spyOn(metroApi, 'lines')
      .mockRejectedValueOnce(makeApiError(500, undefined, 'Lỗi kết nối danh mục'))
      .mockResolvedValueOnce({ operatorCode: 'METRO_HN', dataAsOf: '2026-12-08T02:00:00Z', lines: [] });

    renderWithProviders(<FigmaRoutesPage />, ['/routes']);
    expect(await screen.findByText('Lỗi kết nối danh mục')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Chưa có dữ liệu')).toBeTruthy();
    expect(linesSpy).toHaveBeenCalledTimes(2);
  });

  it('UC07 Stations: sends server-side filters and warns on non-ACTIVE stations (TC-UC07-02)', async () => {
    vi.spyOn(metroApi, 'lines').mockResolvedValue(sampleLines);
    const stationsSpy = vi.spyOn(metroApi, 'stations').mockResolvedValue(sampleStations);

    renderWithProviders(<FigmaStationsPage />, ['/stations']);
    expect(await screen.findByRole('heading', { name: 'Ga Cát Linh' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Đi từ ga này' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Ga Thái Hà/i }));
    expect(screen.getByText(/không hỗ trợ chọn mua vé mới/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Đi từ ga này' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Lọc theo trạng thái'), { target: { value: 'ACTIVE' } });
    await waitFor(() => expect(stationsSpy).toHaveBeenCalledWith(expect.objectContaining({ status: 'ACTIVE' })));
  });

  it('UC08 Journeys: renders 1-based options, re-quotes on tied-option choice & links to /fare without creating orders', async () => {
    const tiedJourney: JourneySearchResponse = {
      ...sampleJourney,
      options: [
        sampleJourney.options[0],
        { ...sampleJourney.options[0], optionIndex: 2, estimatedDurationMinutes: 18 },
      ],
    };
    vi.spyOn(metroApi, 'stations').mockResolvedValue({ ...sampleStations, stations: sampleStations.stations.slice(0, 2) });
    vi.spyOn(metroApi, 'journeys').mockResolvedValue(tiedJourney);
    const quoteSpy = vi.spyOn(metroApi, 'fareQuote')
      .mockResolvedValueOnce(sampleQuote)
      .mockResolvedValueOnce({ ...sampleQuote, totalAmountMinor: 11500 });
    const createOrderSpy = vi.spyOn(bookingApi, 'createOrder');
    const createPaymentSpy = vi.spyOn(paymentApi, 'createPayment');

    renderWithProviders(
      <Routes>
        <Route path="/journeys" element={<FigmaPlannerPage />} />
        <Route path="/fare" element={<LocationEcho />} />
      </Routes>,
      ['/journeys'],
    );

    await screen.findByDisplayValue(/Ga Cát Linh/);
    fireEvent.click(screen.getByRole('button', { name: /Tìm hành trình/i }));

    expect(await screen.findByText('Phương án 1')).toBeTruthy();
    expect(screen.getByText('Phương án 2')).toBeTruthy();
    expect(screen.getByText(/KHÔNG GIỮ CHỖ · CHƯA TẠO ĐƠN/i)).toBeTruthy();
    expect(screen.getByText(/Giá tham khảo \(Phương án 1\)/)).toBeTruthy();
    expect(screen.getByText(/Chọn phương án này để tra cứu giá tham khảo/)).toBeTruthy();
    expect(screen.getAllByText(/Chuyển tuyến tại/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Qua ga: Ga Cát Linh → Ga Trung Chuyển C/i).length).toBeGreaterThan(0);
    expect(quoteSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Chọn phương án này' }));
    expect(await screen.findByText(/Giá tham khảo \(Phương án 2\)/)).toBeTruthy();
    expect(await screen.findByText(/11\.500/)).toBeTruthy();
    expect(quoteSpy).toHaveBeenCalledTimes(2);
    expect(quoteSpy).toHaveBeenLastCalledWith(expect.objectContaining({ originStationId: 'st-a', destinationStationId: 'st-b' }));
    expect(screen.getByRole('button', { name: 'Đã chọn phương án' }).getAttribute('aria-pressed')).toBe('true');

    expect(createOrderSpy).not.toHaveBeenCalled();
    expect(createPaymentSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole('button', { name: /Tiếp tục mua vé/i })[1]);
    expect(await screen.findByTestId('location-echo')).toHaveTextContent('/fare?origin=st-a&destination=st-b');
  });

  it('UC08 Journeys: blocks same station locally and handles 422 PATH_UNAVAILABLE', async () => {
    vi.spyOn(metroApi, 'stations').mockResolvedValue({ ...sampleStations, stations: sampleStations.stations.slice(0, 2) });
    const journeysSpy = vi.spyOn(metroApi, 'journeys').mockRejectedValue(makeApiError(422, 'PATH_UNAVAILABLE'));

    renderWithProviders(<FigmaPlannerPage />, ['/journeys']);
    await screen.findByDisplayValue(/Ga Cát Linh/);

    fireEvent.change(screen.getByLabelText('Ga đến'), { target: { value: 'st-a' } });
    fireEvent.click(screen.getByRole('button', { name: /Tìm hành trình/i }));
    expect(await screen.findByText(/Ga đi và ga đến phải khác nhau/i)).toBeTruthy();
    expect(journeysSpy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Ga đến'), { target: { value: 'st-b' } });
    fireEvent.click(screen.getByRole('button', { name: /Tìm hành trình/i }));
    expect(await screen.findByText(/Hiện không có hành trình phục vụ/i)).toBeTruthy();
  });

  it('UC09 Fare Quote: displays breakdown, policy version, fallback/verification notices, pass availability, and BR-021 child rules', async () => {
    vi.stubEnv('VITE_PRODUCT_CODE_SINGLE', 'SINGLE_TRIP');
    vi.stubEnv('VITE_PRODUCT_CODE_DAY', 'DAY');
    vi.stubEnv('VITE_PRODUCT_CODE_WEEK', '');
    vi.stubEnv('VITE_PRODUCT_CODE_WEEKLY', '');
    vi.stubEnv('VITE_PRODUCT_CODE_MONTHLY', '');
    vi.stubEnv('VITE_PRODUCT_CODE_MONTH', '');
    vi.spyOn(metroApi, 'stations').mockResolvedValue({ ...sampleStations, stations: sampleStations.stations.slice(0, 2) });
    const interactiveQuote = vi.fn<typeof metroApi.fareQuote>()
      .mockResolvedValueOnce(sampleQuote)
      .mockResolvedValueOnce({
        ...sampleQuote,
        requestedEligibilityGroup: 'ELDERLY',
        appliedEligibilityGroup: 'ORDINARY',
        baseAmountMinor: 12000,
        discountAmountMinor: 0,
        totalAmountMinor: 12000,
        verificationRequired: false,
        fallbackToOrdinary: true,
        eligibilityNote: 'Hồ sơ NCT chưa được xác thực; đang áp dụng giá phổ thông.',
      })
      .mockResolvedValueOnce({ ...sampleQuote, isFreeTicket: true, baseAmountMinor: 12000, discountAmountMinor: 12000, totalAmountMinor: 0, requestedEligibilityGroup: 'CHILD_UNDER_6', appliedEligibilityGroup: 'CHILD_UNDER_6', verificationRequired: false })
      .mockRejectedValueOnce(makeApiError(422, 'CHILD_SINGLE_TRIP_ONLY'))
      .mockRejectedValueOnce(makeApiError(422, 'CHILD_FREE_INELIGIBLE'));
    vi.spyOn(metroApi, 'fareQuote').mockImplementation((input) => {
      if (input.productCode === 'DAY' && input.eligibilityGroup === 'ORDINARY') {
        return Promise.resolve({ ...sampleQuote, totalAmountMinor: 30000 });
      }
      return interactiveQuote(input);
    });
    const createOrderSpy = vi.spyOn(bookingApi, 'createOrder');

    renderWithProviders(<FigmaTicketsPage />, ['/fare?origin=st-a&destination=st-b&product=SINGLE_TRIP&group=STUDENT']);
    await screen.findByDisplayValue('Ga Cát Linh');
    expect(screen.getAllByRole('button', { name: 'Tra cứu loại vé này' })).toHaveLength(4);

    fireEvent.click(screen.getByRole('button', { name: 'Tra cứu giá tham khảo' }));
    expect(await screen.findByText(/GIÁ THAM KHẢO — KHÔNG PHẢI GIÁ CHỐT/i)).toBeTruthy();
    expect(screen.getByText(/Phiên bản 2 · Áp dụng từ/i)).toBeTruthy();
    expect(screen.queryByText(/HN-2026/)).toBeNull();
    expect(screen.getByText(/Công thức theo số chặng/i)).toBeTruthy();
    expect(screen.getAllByText(/10\.800/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Giá tham khảo cho HSSV/i)).toBeTruthy();
    expect(createOrderSpy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Đối tượng ưu tiên'), { target: { value: 'ELDERLY' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tra cứu giá tham khảo' }));
    expect(await screen.findByText(/Hồ sơ NCT chưa được xác thực/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Đối tượng ưu tiên'), { target: { value: 'CHILD_UNDER_6' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tra cứu giá tham khảo' }));
    expect(await screen.findByText(/Miễn phí \(0 ₫\)/)).toBeTruthy();
    expect(screen.getByText(/Vé miễn phí cho trẻ dưới 6 tuổi \(BR-021\)/)).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: 'Tra cứu loại vé này' })[1]); // Vé ngày (configured) + CHILD_UNDER_6
    expect(await screen.findByText(/chỉ áp dụng miễn phí cho Vé lượt/i)).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: 'Tra cứu loại vé này' })[2]); // Vé tuần (unconfigured -> #125)
    expect(await screen.findByText(/chưa được công bố trong hệ thống hiện tại/i)).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: 'Tra cứu loại vé này' })[0]); // CHILD_FREE_INELIGIBLE
    expect(await screen.findByText(/không tự chuyển sang vé trả phí/i)).toBeTruthy();
    expect(interactiveQuote).toHaveBeenCalledTimes(5);
  });

  it('UC09 displays all periodic prices from the API on initial load and keeps each card price tied to its product', async () => {
    vi.stubEnv('VITE_PRODUCT_CODE_DAY', 'DAY');
    vi.stubEnv('VITE_PRODUCT_CODE_WEEK', 'WEEK');
    vi.stubEnv('VITE_PRODUCT_CODE_MONTHLY', 'MONTH');
    vi.spyOn(metroApi, 'stations').mockResolvedValue(sampleStations);
    const amounts: Record<string, number> = { DAY: 30000, WEEK: 150000, MONTH: 500000 };
    const quoteSpy = vi.spyOn(metroApi, 'fareQuote').mockImplementation(async (input) => ({
      ...sampleQuote,
      product: { ...sampleQuote.product, code: input.productCode!, productType: input.productCode! },
      journey: undefined,
      baseAmountMinor: amounts[input.productCode!],
      totalAmountMinor: amounts[input.productCode!],
      discountAmountMinor: 0,
      requestedEligibilityGroup: 'ORDINARY',
      appliedEligibilityGroup: 'ORDINARY',
      verificationRequired: false,
      eligibilityNote: undefined,
    }));
    const { container } = renderWithProviders(<FigmaTicketsPage />, ['/fare']);
    await screen.findByText(/500\.000/);
    const cardPrices = () => Array.from(container.querySelectorAll('.ticket-card .price b')).map((node) => node.textContent?.replace(/\s+/g, ' '));
    expect(cardPrices()).toEqual(['Tra cứu giá', '30.000 ₫', '150.000 ₫', '500.000 ₫']);
    expect(quoteSpy).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getAllByRole('button', { name: 'Tra cứu loại vé này' })[1]);
    await screen.findByText(/Chi tiết báo giá tham khảo/);
    await waitFor(() => expect(quoteSpy).toHaveBeenCalledTimes(4));
    fireEvent.click(container.querySelectorAll('.ticket-card')[2]);
    expect(cardPrices()).toEqual(['Tra cứu giá', '30.000 ₫', '150.000 ₫', '500.000 ₫']);
  });

  it('UC10 Service Status: renders real BE-05 incident/notice/ETA fields, BR-052 fallback, and never fakes NORMAL on empty/error', async () => {
    vi.spyOn(metroApi, 'lines').mockResolvedValue(sampleLines);
    vi.spyOn(metroApi, 'stations').mockResolvedValue(sampleStations);
    const statusSpy = vi.spyOn(metroApi, 'serviceStatus')
      .mockRejectedValueOnce(makeApiError(503, undefined, 'Dịch vụ tạm thời gián đoạn'))
      .mockResolvedValueOnce({ operatorCode: 'METRO_HN', overallStatus: 'NORMAL', dataAsOf: '2026-12-08T02:00:00Z', etaAvailable: false, lines: [], stations: [], activeIncidents: [], notices: [], etaUpdates: [] })
      .mockResolvedValue(sampleServiceStatus);

    renderWithProviders(<FigmaNewsPage />, ['/service-status']);
    expect(await screen.findByText('Dịch vụ tạm thời gián đoạn')).toBeTruthy();
    expect(screen.queryByText('Bình thường')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText(/không mặc định trạng thái Bình thường/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Làm mới dữ liệu' }));
    expect(await screen.findByText('Gián đoạn tín hiệu khu gian Cát Linh')).toBeTruthy();
    expect(screen.getByText(/Tàu giãn cách thêm 5 phút/)).toBeTruthy();
    expect(screen.getByText('KHẨN CẤP')).toBeTruthy();
    expect(screen.getByText('Còn 5 phút')).toBeTruthy();
    expect(screen.getByText('Chưa có ETA cập nhật')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Lọc theo tuyến'), { target: { value: 'line-1' } });
    await waitFor(() => expect(statusSpy).toHaveBeenCalledWith({ lineId: 'line-1', stationId: undefined }));
  });
});
