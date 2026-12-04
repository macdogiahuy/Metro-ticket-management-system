import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { apiClient } from '../src/lib/axios';
import { fetchTicketProducts, generateIdempotencyKey } from '../src/features/booking/api';
import { BookingSelectionStep } from '../src/features/booking/BookingSelectionStep';
import { OrderConfirmStep } from '../src/features/booking/OrderConfirmStep';
import { BookingResultStep } from '../src/features/booking/BookingResultStep';
import { PaymentProcessingStep } from '../src/features/booking/PaymentProcessingStep';
import type { CatalogLine, TicketProduct, BookingResponse, PaymentResponse } from '../src/features/booking/types';

describe('FE-04 Booking & Payment Flow Tests', () => {
  describe('Idempotency Key Utility', () => {
    it('generates an idempotency key within 8-120 ASCII chars without spaces', () => {
      const key = generateIdempotencyKey('booking');
      expect(key.length).toBeGreaterThanOrEqual(8);
      expect(key.length).toBeLessThanOrEqual(120);
      expect(key).not.toMatch(/\s/);
      // Only printable ASCII
      expect(key).toMatch(/^[\x20-\x7E]+$/);
    });

    it('generates unique keys across consecutive calls', () => {
      const key1 = generateIdempotencyKey('order');
      const key2 = generateIdempotencyKey('order');
      expect(key1).not.toBe(key2);
    });
  });

  describe('BookingSelectionStep', () => {
    const mockLines: CatalogLine[] = [
      {
        id: 'line-1',
        name: 'Tuyến 1',
        code: 'L1',
        stations: [
          { id: 'st-1', name: 'Ga Bến Thành', code: 'BT', sequenceOrder: 1 },
          { id: 'st-2', name: 'Ga Suối Tiên', code: 'ST', sequenceOrder: 2 },
        ],
      },
    ];

    const mockProducts: TicketProduct[] = [
      {
        id: 'prod-1',
        productCode: 'SINGLE_TRIP',
        name: 'Vé lượt (Single Trip)',
        type: 'SINGLE_TRIP',
        basePriceMinor: 15000,
      },
      {
        id: 'prod-2',
        productCode: 'PASS_1D',
        name: 'Vé 1 ngày',
        type: 'DAY',
        basePriceMinor: 40000,
      },
    ];

    it('renders products and default price correctly', () => {
      render(
        <BookingSelectionStep
          lines={mockLines}
          products={mockProducts}
          loading={false}
          onProceed={vi.fn()}
        />
      );

      expect(screen.getByText('Vé lượt (Single Trip)')).toBeInTheDocument();
      expect(screen.getByText('Vé 1 ngày')).toBeInTheDocument();
      expect(screen.getAllByText(/15\.000 VND/).length).toBeGreaterThan(0);
    });

    it('renders loading skeleton when loading is true', () => {
      const { container } = render(
        <BookingSelectionStep
          lines={mockLines}
          products={mockProducts}
          loading={true}
          onProceed={vi.fn()}
        />
      );

      expect(container.querySelector('.ant-skeleton')).toBeInTheDocument();
    });

    it('renders empty state when no products exist', () => {
      render(
        <BookingSelectionStep
          lines={mockLines}
          products={[]}
          loading={false}
          onProceed={vi.fn()}
        />
      );

      expect(screen.getByText('Không tìm thấy sản phẩm vé nào trong hệ thống.')).toBeInTheDocument();
    });

    it('renders error alert when catalogError is set', () => {
      const onRetryCatalog = vi.fn();
      render(
        <BookingSelectionStep
          lines={[]}
          products={[]}
          loading={false}
          catalogError="Không thể kết nối máy chủ Metro"
          onRetryCatalog={onRetryCatalog}
          onProceed={vi.fn()}
        />
      );

      expect(screen.getByText('Không thể tải dữ liệu tuyến & ga Metro')).toBeInTheDocument();
      fireEvent.click(screen.getByText('Thử lại'));
      expect(onRetryCatalog).toHaveBeenCalledTimes(1);
    });
  });

  describe('fetchTicketProducts', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    });

    it('returns SINGLE_TRIP metadata without calling /api/v1/fares/quote before stations are chosen', async () => {
      vi.stubEnv('VITE_PRODUCT_CODE_SINGLE', 'SINGLE_TRIP');
      vi.stubEnv('VITE_PRODUCT_CODE_DAY', '');
      vi.stubEnv('VITE_PRODUCT_CODE_MONTHLY', '');
      const getSpy = vi.spyOn(apiClient, 'get');

      const products = await fetchTicketProducts();

      expect(getSpy).not.toHaveBeenCalled();
      expect(products).toHaveLength(1);
      expect(products[0]).toMatchObject({
        id: '',
        productCode: 'SINGLE_TRIP',
        type: 'SINGLE_TRIP',
      });
    });
  });

  describe('OrderConfirmStep', () => {
    const mockOrder: BookingResponse = {
      id: 'order-123',
      orderCode: 'ORD-999888',
      orderVersion: 1,
      status: 'DRAFT',
      ticketProductId: 'prod-1',
      totalMinor: 15000,
      discountMinor: 0,
      currency: 'VND',
      farePolicyVersionId: 'fare-v1',
      paymentStartDeadline: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      requestedEligibilityGroup: 'ORDINARY',
      appliedEligibilityGroup: 'ORDINARY',
      purchaseForOther: false,
      isBuyer: true,
    };

    it('renders order details, code and total amount', () => {
      render(
        <OrderConfirmStep
          order={mockOrder}
          loading={false}
          onConfirm={vi.fn()}
          onCancelOrder={vi.fn()}
          onBack={vi.fn()}
        />
      );

      expect(screen.getByText('ORD-999888')).toBeInTheDocument();
      expect(screen.getAllByText(/15\.000 VND/).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Xác nhận & Mở thanh toán')).toBeInTheDocument();
    });

    it('calls onConfirm when confirm button is clicked', () => {
      const onConfirm = vi.fn();
      render(
        <OrderConfirmStep
          order={mockOrder}
          loading={false}
          onConfirm={onConfirm}
          onCancelOrder={vi.fn()}
          onBack={vi.fn()}
        />
      );

      fireEvent.click(screen.getByText('Xác nhận & Mở thanh toán'));
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    it('renders subtotalMinor without double-counting discountMinor for Giá gốc', () => {
      render(
        <OrderConfirmStep
          order={{
            ...mockOrder,
            subtotalMinor: 15000,
            discountMinor: 1500,
            totalMinor: 13500,
          }}
          loading={false}
          onConfirm={vi.fn()}
          onCancelOrder={vi.fn()}
          onBack={vi.fn()}
        />
      );

      expect(screen.getByText('15.000 VND')).toBeInTheDocument();
      expect(screen.queryByText('16.500 VND')).not.toBeInTheDocument();
      expect(screen.getByText('-1.500 VND')).toBeInTheDocument();
      expect(screen.getByText('13.500 VND')).toBeInTheDocument();
    });
  });

  describe('BookingResultStep (UC11 & UC12 Retry)', () => {
    const mockOrder: BookingResponse = {
      id: 'order-123',
      orderCode: 'ORD-999888',
      orderVersion: 1,
      status: 'PAID',
      ticketProductId: 'prod-1',
      totalMinor: 15000,
      discountMinor: 0,
      currency: 'VND',
      farePolicyVersionId: 'fare-v1',
      paymentStartDeadline: new Date().toISOString(),
      requestedEligibilityGroup: 'ORDINARY',
      appliedEligibilityGroup: 'ORDINARY',
      purchaseForOther: false,
      isBuyer: true,
    };

    const mockPayment: PaymentResponse = {
      id: 'pay-001',
      orderId: 'order-123',
      paymentCode: 'MOMO-PAY-01',
      provider: 'MOMO',
      status: 'FAILED',
      amountMinor: 15000,
      currency: 'VND',
      idempotencyKey: 'idem-1',
      initiatedAt: new Date().toISOString(),
      attemptNumber: 1,
    };

    it('renders pending QR state instead of a fake QR when ticket QR is not yet issued', () => {
      render(
        <BookingResultStep
          success={true}
          order={mockOrder}
          payment={{ ...mockPayment, status: 'SUCCEEDED' }}
          issuancePending={true}
          retryLoading={false}
          onRetry={vi.fn()}
          onCancelOrder={vi.fn()}
          onReset={vi.fn()}
        />
      );

      expect(screen.getByText('Đã xác nhận đơn — Đang phát hành vé điện tử')).toBeInTheDocument();
      expect(screen.getByText('Đang chờ cấp mã QR từ hệ thống')).toBeInTheDocument();
      expect(screen.queryByRole('img', { name: /Mã QR vé/ })).not.toBeInTheDocument();
    });

    it('renders success result screen with signed backend QR image when issued', () => {
      render(
        <BookingResultStep
          success={true}
          order={mockOrder}
          payment={{ ...mockPayment, status: 'SUCCEEDED' }}
          issuedTicket={{
            id: 'ticket-1',
            code: 'TKT-001',
            productType: 'SINGLE_TRIP',
            status: 'ACTIVE',
            issuanceStatus: 'READY',
            qrAvailable: true,
          }}
          qrImageUrl="blob:http://localhost:5173/qr-123"
          issuancePending={false}
          retryLoading={false}
          onRetry={vi.fn()}
          onCancelOrder={vi.fn()}
          onReset={vi.fn()}
        />
      );

      expect(screen.getByText('Đặt vé & Thanh toán thành công!')).toBeInTheDocument();
      expect(screen.getByText('Quét mã này tại cổng soát vé tự động (AFC)')).toBeInTheDocument();
      expect(screen.getByRole('img', { name: 'Mã QR vé TKT-001' })).toBeInTheDocument();
      expect(screen.getByText('Mua thêm vé khác')).toBeInTheDocument();
    });

    it('shows reconciliation notice and hides retry/cancel when payment is not reconciled', () => {
      render(
        <BookingResultStep
          success={false}
          order={mockOrder}
          payment={mockPayment}
          retryLoading={false}
          onRetry={vi.fn()}
          onCancelOrder={vi.fn()}
          onReset={vi.fn()}
        />
      );

      expect(screen.getByText('Thanh toán chưa hoàn tất')).toBeInTheDocument();
      expect(screen.getByText('Giao dịch đang được hệ thống đối soát')).toBeInTheDocument();
      expect(screen.queryByText(/Thử lại thanh toán/)).not.toBeInTheDocument();
      expect(screen.queryByText('Hủy đơn hàng')).not.toBeInTheDocument();
      expect(screen.getByText('Đặt vé mới')).toBeInTheDocument();
    });

    it('renders failure result with Retry button when reconciled and attempt < 3', () => {
      const onRetry = vi.fn();
      render(
        <BookingResultStep
          success={false}
          order={mockOrder}
          payment={{
            ...mockPayment,
            verifiedAt: new Date().toISOString(),
            reconciliationStatus: 'MATCHED',
          }}
          retryLoading={false}
          onRetry={onRetry}
          onCancelOrder={vi.fn()}
          onReset={vi.fn()}
        />
      );

      expect(screen.getByText('Thanh toán chưa hoàn tất')).toBeInTheDocument();
      expect(screen.getByText('1 / 3 lần tối đa')).toBeInTheDocument();
      const retryBtn = screen.getByText('Thử lại thanh toán (Lần #2)');
      expect(retryBtn).toBeInTheDocument();

      fireEvent.click(retryBtn);
      expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it('hides retry button when maximum 3 attempts are reached', () => {
      render(
        <BookingResultStep
          success={false}
          order={mockOrder}
          payment={{
            ...mockPayment,
            attemptNumber: 3,
            verifiedAt: new Date().toISOString(),
            reconciliationStatus: 'MATCHED',
          }}
          retryLoading={false}
          onRetry={vi.fn()}
          onCancelOrder={vi.fn()}
          onReset={vi.fn()}
        />
      );

      expect(screen.getByText('3 / 3 lần tối đa')).toBeInTheDocument();
      expect(screen.queryByText(/Thử lại thanh toán/)).not.toBeInTheDocument();
      expect(screen.getByText('Hủy đơn hàng')).toBeInTheDocument();
    });
  });

  describe('PaymentProcessingStep', () => {
    it('shows unavailable-checkout alert instead of inventing a MoMo URL when checkoutUrl is absent', () => {
      render(
        <PaymentProcessingStep
          order={{
            id: 'order-123',
            orderCode: 'ORD-999888',
            orderVersion: 1,
            status: 'PENDING_PAYMENT',
            ticketProductId: 'prod-1',
            totalMinor: 15000,
            discountMinor: 0,
            currency: 'VND',
            farePolicyVersionId: 'fare-v1',
            paymentStartDeadline: new Date(Date.now() + 600000).toISOString(),
            requestedEligibilityGroup: 'ORDINARY',
            appliedEligibilityGroup: 'ORDINARY',
            purchaseForOther: false,
            isBuyer: true,
          }}
          payment={{
            id: 'pay-001',
            orderId: 'order-123',
            paymentCode: 'PAY-001',
            provider: 'MOMO_TEST',
            status: 'PENDING',
            amountMinor: 15000,
            currency: 'VND',
            idempotencyKey: 'idem-1',
            initiatedAt: new Date().toISOString(),
            attemptNumber: 1,
            waitExpiresAt: new Date(Date.now() + 300000).toISOString(),
          }}
          onPaymentSuccess={vi.fn()}
          onPaymentFailed={vi.fn()}
        />
      );

      expect(screen.getByText('Chưa có liên kết thanh toán từ MoMo')).toBeInTheDocument();
      expect(screen.queryByText('Mở cổng thanh toán MoMo Sandbox')).not.toBeInTheDocument();
    });
  });
});
