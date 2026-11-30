import { useState, useEffect, useMemo } from 'react';
import { Steps, Card, Typography, message, theme } from 'antd';
import {
  CompassOutlined,
  FileProtectOutlined,
  CreditCardOutlined,
  CheckCircleOutlined,
} from '@ant-design/icons';
import {
  fetchCatalogLines,
  fetchTicketProducts,
  createOrder,
  confirmOrder,
  createPayment,
  retryPayment,
  cancelOrder,
} from './api';
import type {
  CatalogLine,
  TicketProduct,
  BookingSelection,
  BookingResponse,
  PaymentResponse,
} from './types';
import { BookingSelectionStep } from './BookingSelectionStep';
import { OrderConfirmStep } from './OrderConfirmStep';
import { PaymentProcessingStep } from './PaymentProcessingStep';
import { BookingResultStep } from './BookingResultStep';

const { Title, Text } = Typography;

export function BookingWizard() {
  const { token } = theme.useToken();

  const [currentStep, setCurrentStep] = useState<number>(0);
  const [lines, setLines] = useState<CatalogLine[]>([]);
  const [products, setProducts] = useState<TicketProduct[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(true);

  const [currentSelection, setCurrentSelection] = useState<BookingSelection | null>(null);
  const [currentOrder, setCurrentOrder] = useState<BookingResponse | null>(null);
  const [currentPayment, setCurrentPayment] = useState<PaymentResponse | null>(null);

  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [retryLoading, setRetryLoading] = useState<boolean>(false);
  const [stepError, setStepError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState<boolean>(false);

  // Load catalog on mount
  useEffect(() => {
    let active = true;
    async function loadData() {
      setLoadingCatalog(true);
      try {
        const [linesData, productsData] = await Promise.all([
          fetchCatalogLines(),
          fetchTicketProducts(),
        ]);
        if (active) {
          setLines(linesData);
          setProducts(productsData);
        }
      } catch {
        if (active) {
          message.error('Không thể tải danh mục tuyến và sản phẩm vé.');
        }
      } finally {
        if (active) setLoadingCatalog(false);
      }
    }

    void loadData();
    return () => {
      active = false;
    };
  }, []);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === currentOrder?.ticketProductId || p.id === currentSelection?.ticketProductId),
    [products, currentOrder, currentSelection]
  );

  const allStations = useMemo(() => lines.flatMap((l) => l.stations), [lines]);

  const originStation = useMemo(
    () => allStations.find((s) => s.id === (currentOrder?.originStationId ?? currentSelection?.originStationId)),
    [allStations, currentOrder, currentSelection]
  );

  const destinationStation = useMemo(
    () => allStations.find((s) => s.id === (currentOrder?.destinationStationId ?? currentSelection?.destinationStationId)),
    [allStations, currentOrder, currentSelection]
  );

  // 1. Step 0 -> Step 1: Create Draft Order
  const handleProceedSelection = async (selection: BookingSelection) => {
    setActionLoading(true);
    setStepError(null);
    setCurrentSelection(selection);

    try {
      const order = await createOrder(selection);
      setCurrentOrder(order);
      setCurrentStep(1);
    } catch (err: unknown) {
      const errorMsg =
        (err as { response?: { data?: { detail?: string; title?: string } } })?.response?.data?.detail ??
        (err as { response?: { data?: { title?: string } } })?.response?.data?.title ??
        'Không thể tạo đơn hàng. Vui lòng kiểm tra lại thông tin và thử lại.';
      setStepError(errorMsg);
      message.error(errorMsg);
    } finally {
      setActionLoading(false);
    }
  };

  // 2. Step 1 -> Step 2: Confirm Order & Open Payment
  const handleConfirmOrder = async () => {
    if (!currentOrder) return;
    setActionLoading(true);
    setStepError(null);

    try {
      // Step A: Confirm order version and expected total
      const confirmedOrder = await confirmOrder(
        currentOrder.id,
        currentOrder.orderVersion,
        currentOrder.totalMinor
      );
      setCurrentOrder(confirmedOrder);

      // Free child: skip payment and directly issue
      if (confirmedOrder.isFreeChild || confirmedOrder.totalMinor === 0) {
        setIsSuccess(true);
        setCurrentStep(3);
        message.success('Xác nhận vé miễn phí thành công!');
        return;
      }

      // Step B: Create payment attempt (Attempt #1)
      const payment = await createPayment(confirmedOrder.id, confirmedOrder.orderVersion);
      setCurrentPayment(payment);
      setCurrentStep(2);
    } catch (err: unknown) {
      const errorMsg =
        (err as { response?: { data?: { detail?: string; title?: string } } })?.response?.data?.detail ??
        (err as { response?: { data?: { title?: string } } })?.response?.data?.title ??
        'Xác nhận đơn hàng hoặc mở cổng thanh toán thất bại. Vui lòng thử lại.';
      setStepError(errorMsg);
      message.error(errorMsg);
    } finally {
      setActionLoading(false);
    }
  };

  // Cancel unpaid order (DoD rule: cancel_unpaid_order)
  const handleCancelOrder = async () => {
    if (!currentOrder) return;
    setActionLoading(true);

    try {
      await cancelOrder(currentOrder.id, currentOrder.orderVersion, 'BUYER_CANCELLED');
      message.info('Đơn hàng đã được hủy thành công.');
      handleReset();
    } catch (err: unknown) {
      const errorMsg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
        'Không thể hủy đơn hàng vào lúc này.';
      message.error(errorMsg);
    } finally {
      setActionLoading(false);
    }
  };

  // 3. Step 2 -> Step 3: Payment Finished
  const handlePaymentSuccess = (payment: PaymentResponse) => {
    setCurrentPayment(payment);
    setIsSuccess(true);
    setCurrentStep(3);
    message.success('Thanh toán đơn hàng thành công!');
  };

  const handlePaymentFailed = (payment: PaymentResponse, reason?: string) => {
    setCurrentPayment(payment);
    setIsSuccess(false);
    setStepError(reason ?? 'Thanh toán không thành công hoặc đã hết thời gian.');
    setCurrentStep(3);
  };

  // 4. Step 3 Retry: Call retry payment (DoD rule: Idempotent retry, NO duplicate order)
  const handleRetryPayment = async () => {
    if (!currentPayment) return;
    setRetryLoading(true);
    setStepError(null);

    try {
      const result = await retryPayment(currentPayment.id);
      setCurrentPayment(result.payment);
      // Go back to Step 2 (payment processing) with the same orderId and incremented attemptNumber
      setCurrentStep(2);
      message.info(`Đã mở lại lượt thanh toán #${result.payment.attemptNumber ?? 2}.`);
    } catch (err: unknown) {
      const errorMsg =
        (err as { response?: { data?: { detail?: string; title?: string } } })?.response?.data?.detail ??
        (err as { response?: { data?: { title?: string } } })?.response?.data?.title ??
        'Không thể mở lại thanh toán cho đơn hàng này.';
      setStepError(errorMsg);
      message.error(errorMsg);
    } finally {
      setRetryLoading(false);
    }
  };

  // Reset to initial state
  const handleReset = () => {
    setCurrentStep(0);
    setCurrentSelection(null);
    setCurrentOrder(null);
    setCurrentPayment(null);
    setStepError(null);
    setIsSuccess(false);
  };

  const stepItems = [
    { title: 'Chọn vé & Ga', icon: <CompassOutlined /> },
    { title: 'Xác nhận đơn', icon: <FileProtectOutlined /> },
    { title: 'Thanh toán MoMo', icon: <CreditCardOutlined /> },
    { title: 'Kết quả vé', icon: <CheckCircleOutlined /> },
  ];

  return (
    <div style={{ maxWidth: 1000, margin: '0 auto', padding: '24px 16px' }}>
      {/* Top Banner / Navigation */}
      <Card
        variant="borderless"
        style={{
          borderRadius: token.borderRadiusLG,
          marginBottom: token.marginLG,
          background: token.colorBgContainer,
          boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
        }}
      >
        <div style={{ marginBottom: token.marginMD, textAlign: 'center' }}>
          <Title level={2} style={{ margin: '0 0 4px', color: token.colorPrimary }}>
            Vietnam Metro Platform
          </Title>
          <Text type="secondary" style={{ fontSize: 14 }}>
            Cổng bán vé điện tử & Thanh toán trực tuyến tự động
          </Text>
        </div>

        <Steps
          current={currentStep}
          items={stepItems}
          responsive
          style={{ maxWidth: 760, margin: '0 auto', padding: '8px 0' }}
        />
      </Card>

      {/* Main Step Content */}
      <div style={{ minHeight: 460 }}>
        {currentStep === 0 && (
          <BookingSelectionStep
            lines={lines}
            products={products}
            loading={loadingCatalog}
            onProceed={handleProceedSelection}
          />
        )}

        {currentStep === 1 && currentOrder && (
          <OrderConfirmStep
            order={currentOrder}
            product={selectedProduct}
            originStation={originStation}
            destinationStation={destinationStation}
            loading={actionLoading}
            error={stepError}
            onConfirm={handleConfirmOrder}
            onCancelOrder={handleCancelOrder}
            onBack={() => setCurrentStep(0)}
          />
        )}

        {currentStep === 2 && currentOrder && currentPayment && (
          <PaymentProcessingStep
            order={currentOrder}
            payment={currentPayment}
            onPaymentSuccess={handlePaymentSuccess}
            onPaymentFailed={handlePaymentFailed}
          />
        )}

        {currentStep === 3 && currentOrder && (
          <BookingResultStep
            success={isSuccess}
            order={currentOrder}
            payment={currentPayment ?? undefined}
            product={selectedProduct}
            originStation={originStation}
            destinationStation={destinationStation}
            errorMessage={stepError ?? undefined}
            retryLoading={retryLoading}
            onRetry={handleRetryPayment}
            onCancelOrder={handleCancelOrder}
            onReset={handleReset}
          />
        )}
      </div>
    </div>
  );
}
