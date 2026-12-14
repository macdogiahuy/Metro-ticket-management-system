import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { metroApi, type ApiError } from '../src/api/endpoints';
import type { MetroStationReferenceResponse } from '../src/api/types';
import { StationReferencePanel } from '../src/features/metro/StationReferencePanel';

const sample: MetroStationReferenceResponse = {
  operatorCode: 'DEMO-METRO',
  dataAsOf: '2026-12-14T12:00:00Z',
  stationId: 'st-a',
  stationCode: 'HN-2A-S01',
  stationName: 'Ga Cát Linh',
  amenities: [
    { code: 'elevator', name: 'Thang máy', isAvailable: true, note: null },
    { code: 'parking', name: 'Bãi đỗ xe', isAvailable: false, note: 'Đang bảo trì' },
  ],
  exits: [
    { exitCode: 'A', name: 'Giảng Võ' },
    { exitCode: 'B', name: 'Hào Nam' },
  ],
  images: [{ url: 'https://example.invalid/station.jpg', altText: 'Sảnh chính' }],
  busRoutes: [{ code: '90', name: 'Hào Nam - Nội Bài', directionNote: 'Đi Kim Mã' }],
  pois: [{
    slug: 'ho-hoang-cau', name: 'Hồ Hoàng Cầu', address: 'Đống Đa, Hà Nội',
    thumbnailUrl: null, categoryCode: 'park', categoryName: 'Công viên', categoryIconUrl: null,
    openingHours: ['06:00-22:00'],
  }],
};

function renderPanel(stationId = 'st-a') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <StationReferencePanel stationId={stationId} />
    </QueryClientProvider>,
  );
}

function apiError(detail: string): ApiError {
  const error = new Error(detail) as ApiError;
  error.status = 503;
  error.problem = { status: 503, detail };
  return error;
}

afterEach(() => vi.restoreAllMocks());

describe('StationReferencePanel', () => {
  it('renders only published content and hides unavailable amenities', async () => {
    const spy = vi.spyOn(metroApi, 'stationReference').mockResolvedValue(sample);
    const { container } = renderPanel();

    expect(await screen.findByRole('heading', { name: 'Ga Cát Linh' })).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith('st-a');

    expect(screen.getByText('Tiện ích đang phục vụ')).toBeInTheDocument();
    expect(screen.getByText('Thang máy')).toBeInTheDocument();
    expect(screen.queryByText('Bãi đỗ xe')).not.toBeInTheDocument();

    expect(screen.getByText('Lối ra')).toBeInTheDocument();
    expect(screen.getByText('Giảng Võ')).toBeInTheDocument();

    expect(screen.getByText('Tuyến buýt kết nối')).toBeInTheDocument();
    expect(screen.getByText('90')).toBeInTheDocument();
    expect(screen.getByText('Hào Nam - Nội Bài')).toBeInTheDocument();
    expect(screen.getByText('Đi Kim Mã')).toBeInTheDocument();

    expect(screen.getByText('Điểm gần ga')).toBeInTheDocument();
    expect(screen.getByText('Hồ Hoàng Cầu')).toBeInTheDocument();
    expect(screen.getByText('Giờ mở cửa: 06:00-22:00')).toBeInTheDocument();

    const image = container.querySelector('.station-ref-gallery img') as HTMLImageElement;
    expect(image).toHaveAttribute('src', 'https://example.invalid/station.jpg');
    expect(image).toHaveAttribute('alt', 'Sảnh chính');
    expect(container.querySelector('.station-ref-card h3')?.textContent).toBe('Hình ảnh nhà ga');
  });

  it('shows the no-data state when the operator published nothing for the station', async () => {
    vi.spyOn(metroApi, 'stationReference').mockResolvedValue({
      ...sample, amenities: [], exits: [], images: [], busRoutes: [], pois: [],
    });
    renderPanel();

    expect(await screen.findByText('Chưa có dữ liệu')).toBeInTheDocument();
    expect(screen.queryByText('Tiện ích đang phục vụ')).not.toBeInTheDocument();
  });

  it('shows the API error and retries on demand', async () => {
    const spy = vi.spyOn(metroApi, 'stationReference')
      .mockRejectedValueOnce(apiError('Mất kết nối tạm thời'))
      .mockResolvedValueOnce(sample);
    renderPanel();

    expect(await screen.findByText('Không thể tải dữ liệu')).toBeInTheDocument();
    expect(screen.getByText('Mất kết nối tạm thời')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByText('Tiện ích đang phục vụ')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('does not request reference content without a selected station', () => {
    const spy = vi.spyOn(metroApi, 'stationReference');
    const { container } = renderPanel('');
    expect(container).toBeEmptyDOMElement();
    expect(spy).not.toHaveBeenCalled();
  });
});
