import { useState, useEffect, useMemo, useCallback } from 'react';
import { Steps, Card, Alert, Button, message, theme } from 'antd';
import {
  CompassOutlined,
  FileProtectOutlined,
  CreditCardOutlined,
  CheckCircleOutlined,
} from '@ant-design/icons';
import {
  DEFAULT_OPERATOR_CODE,
  fetchCatalogLines,
  fetchTicketProducts,
  createOrder,
  confirmOrder,
  createPayment,
  retryPayment,
  cancelOrder,
  fetchMyTickets,
  fetchTicketQrBlobUrl,
  fetchOrderSuggestion,
} from './api';
import type {
  CatalogLine,
  TicketProduct,
  BookingSelection,
  BookingResponse,
  PaymentResponse,
  IssuedTicketSummary,
  TripSuggestionResponse,
} from './types';
import { BookingSelectionStep } from './BookingSelectionStep';
import { OrderConfirmStep } from './OrderConfirmStep';
import { PaymentProcessingStep } from './PaymentProcessingStep';
import { BookingResultStep } from './BookingResultStep';

interface Props {
  onRequireAuth?: () => void;
}

function extractApiError(err: unknown, fallback: string): { status?: number; message: string } {
  const axiosErr = err as {
    response?: { status?: number; data?: { detail?: string; title?: string; code?: string } };
  };
  const status = axiosErr?.response?.status;
  const detail = axiosErr?.response?.data?.detail ?? axiosErr?.response?.data?.title;
  if (status === 401) {
    return {
      status,
      message: 'Phiên đăng nhập chưa có hoặc đã hết hạn. Vui lòng đăng nhập để tiếp tục đặt vé.',
    };
  }
  return { status, message: detail ?? fallback };
}

export function BookingWizard({ onRequireAuth }: Props) {
  const { token } = theme.useToken();

  const [currentStep, setCurrentStep] = useState<number>(0);
  const [lines, setLines] = useState<CatalogLine[]>([]);
  const [operatorCode, setOperatorCode] = useState<string | undefined>(DEFAULT_OPERATOR_CODE);
  const [products, setProducts] = useState<TicketProduct[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [currentSelection, setCurrentSelection] = useState<BookingSelection | null>(null);
  const [currentOrder, setCurrentOrder] = useState<BookingResponse | null>(null);
  const [currentPayment, setCurrentPayment] = useState<PaymentResponse | null>(null);

  const [issuedTicket, setIssuedTicket] = useState<IssuedTicketSummary | null>(null);
  const [qrImageUrl, setQrImageUrl] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<TripSuggestionResponse | null>(null);

  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [retryLoading, setRetryLoading] = useState<boolean>(false);
  const [stepError, setStepError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState<boolean>(false);

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const [catalogData, productsData] = await Promise.all([
        fetchCatalogLines(DEFAULT_OPERATOR_CODE),
        fetchTicketProducts(),
      ]);
      setLines(catalogData.lines);
      setOperatorCode(catalogData.operatorCode || undefined);
      setProducts(productsData);
    } catch (err: unknown) {
      const parsed = extractApiError(
        err,
        'Không thể tải danh mục tuyến và ga từ máy chủ Metro. Vui lòng kiểm tra kết nối.'
      );
      setCatalogError(parsed.message);
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([fetchCatalogLines(DEFAULT_OPERATOR_CODE), fetchTicketProducts()])
      .then(([catalogData, productsData]) => {
        if (!active) return;
        setLines(catalogData.lines);
        setOperatorCode(catalogData.operatorCode || undefined);
        setProducts(productsData);
        setCatalogError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const parsed = extractApiError(
          err,
          'Không thể tải danh mục tuyến và ga từ máy chủ Metro. Vui lòng kiểm tra kết nối.'
        );
        setCatalogError(parsed.message);
      })
      .finally(() => {
        if (active) setLoadingCatalog(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (qrImageUrl) URL.revokeObjectURL(qrImageUrl);
    };
  }, [qrImageUrl]);

  const selectedProduct = useMemo(
    () =>
      products.find(
        (p) => p.id === currentOrder?.ticketProductId || p.id === currentSelection?.ticketProductId
      ),
    [products, currentOrder, currentSelection]
  );

  const allStations = useMemo(() => lines.flatMap((l) => l.stations), [lines]);

  const originStation = useMemo(
    () =>
      allStations.find(
        (s) => s.id === (currentOrder?.originStationId ?? currentSelection?.originStationId)
      ),
    [allStations, currentOrder, currentSelection]
  );

  const destinationStation = useMemo(
    () =>
      allStations.find(
        (s) =>
          s.id === (currentOrder?.destinationStationId ?? currentSelection?.destinationStationId)
      ),
    [allStations, currentOrder, currentSelection]
  );

  const loadIssuedTicketAndSuggestion = useCallback(
    async (orderId: string) => {
      try {
        const [tickets, sug] = await Promise.all([
          fetchMyTickets(operatorCode).catch(() => []),
          fetchOrderSuggestion(orderId).catch(() => null),
        ]);
        if (sug) setSuggestion(sug);
        if (tickets.length > 0) {
          const ticket = tickets[0];
          setIssuedTicket(ticket);
          if (ticket.qrAvailable) {
            try {
              const url = await fetchTicketQrBlobUrl(ticket.id, operatorCode);
              setQrImageUrl((prev) => {
                if (prev) URL.revokeObjectURL(prev);
                return url;
              });
            } catch {
              // Fallback to client QRCode in result step if PNG not ready yet
            }
          }
        }
      } catch {
        // Non-blocking enrichment
      }
    },
    [operatorCode]
  );

  // 1. Step 0 -> Step 1: Create Draft Order
  const handleProceedSelection = async (selection: BookingSelection) => {
    setActionLoading(true);
    setStepError(null);
    setCurrentSelection(selection);

    try {
      const order = await createOrder(selection, operatorCode);
      setCurrentOrder(order);
      setCurrentStep(1);
    } catch (err: unknown) {
      const parsed = extractApiError(
        err,
        'Không thể tạo đơn hàng. Vui lòng kiểm tra lại thông tin và thử lại.'
      );
      setStepError(parsed.message);
      message.error(parsed.message);
      if (parsed.status === 401 && onRequireAuth) {
        onRequireAuth();
      }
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
        void loadIssuedTicketAndSuggestion(confirmedOrder.id);
        return;
      }

      // Create payment attempt (Attempt #1)
      const payment = await createPayment(confirmedOrder.id, confirmedOrder.orderVersion);
      setCurrentPayment(payment);
      setCurrentStep(2);
    } catch (err: unknown) {
      const parsed = extractApiError(
        err,
        'Xác nhận đơn hàng hoặc mở cổng thanh toán thất bại. Vui lòng thử lại.'
      );
      setStepError(parsed.message);
      message.error(parsed.message);
      if (parsed.status === 401 && onRequireAuth) {
        onRequireAuth();
      }
    } finally {
      setActionLoading(false);
    }
  };

  // Cancel unpaid order (cancel_unpaid_order)
  const handleCancelOrder = async () => {
    if (!currentOrder) return;
    setActionLoading(true);

    try {
      await cancelOrder(currentOrder.id, currentOrder.orderVersion, 'BUYER_CANCELLED');
      message.info('Đơn hàng đã được hủy thành công.');
      handleReset();
    } catch (err: unknown) {
      const parsed = extractApiError(err, 'Không thể hủy đơn hàng vào lúc này.');
      message.error(parsed.message);
      if (parsed.status === 401 && onRequireAuth) {
        onRequireAuth();
      }
    } finally {
      setActionLoading(false);
    }
  };

  // 3. Step 2 -> Step 3: Payment Finished
  const handlePaymentSuccess = useCallback(
    (payment: PaymentResponse) => {
      setCurrentPayment(payment);
      setIsSuccess(true);
      setCurrentStep(3);
      message.success('Thanh toán đơn hàng thành công!');
      if (currentOrder) {
        void loadIssuedTicketAndSuggestion(currentOrder.id);
      }
    },
    [currentOrder, loadIssuedTicketAndSuggestion]
  );

  const handlePaymentFailed = useCallback((payment: PaymentResponse, reason?: string) => {
    setCurrentPayment(payment);
    setIsSuccess(false);
    setStepError(reason ?? 'Thanh toán không thành công hoặc đã hết thời gian.');
    setCurrentStep(3);
  }, []);

  // 4. Step 3 Retry: Call retry payment (Idempotent retry, NO duplicate order)
  const handleRetryPayment = async () => {
    if (!currentPayment) return;
    setRetryLoading(true);
    setStepError(null);

    try {
      const result = await retryPayment(currentPayment.id);
      setCurrentPayment(result.payment);
      setCurrentStep(2);
      message.info(`Đã mở lại lượt thanh toán #${result.payment.attemptNumber ?? 2}.`);
    } catch (err: unknown) {
      const parsed = extractApiError(err, 'Không thể mở lại thanh toán cho đơn hàng này.');
      setStepError(parsed.message);
      message.error(parsed.message);
      if (parsed.status === 401 && onRequireAuth) {
        onRequireAuth();
      }
    } finally {
      setRetryLoading(false);
    }
  };

  const handleReset = () => {
    setCurrentStep(0);
    setCurrentSelection(null);
    setCurrentOrder(null);
    setCurrentPayment(null);
    setIssuedTicket(null);
    setSuggestion(null);
    setQrImageUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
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
      <Card
        variant="borderless"
        style={{
          borderRadius: token.borderRadiusLG,
          marginBottom: token.marginLG,
          background: token.colorBgContainer,
          border: `1px solid ${token.colorBorderSecondary}`,
        }}
      >
        <Steps
          current={currentStep}
          items={stepItems}
          responsive
          style={{ maxWidth: 780, margin: '0 auto', padding: '4px 0' }}
        />
      </Card>

      {stepError && currentStep === 0 && (
        <Alert
          type="error"
          showIcon
          title="Không thể tạo đơn đặt vé"
          description={stepError}
          action={
            onRequireAuth && (
              <Button size="small" type="primary" onClick={onRequireAuth}>
                Đăng nhập ngay
              </Button>
            )
          }
          style={{ marginBottom: token.marginLG }}
        />
      )}

      <div style={{ minHeight: 460 }}>
        {currentStep === 0 && (
          <BookingSelectionStep
            lines={lines}
            products={products}
            loading={loadingCatalog || actionLoading}
            catalogError={catalogError}
            operatorCode={operatorCode}
            onRetryCatalog={loadCatalog}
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
            key={currentPayment.id}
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
            issuedTicket={issuedTicket}
            qrImageUrl={qrImageUrl}
            suggestion={suggestion}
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
