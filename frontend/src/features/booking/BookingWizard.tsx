import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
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
  getOrder,
  issueFreeOrder,
  fetchMyTickets,
  fetchTicketById,
  fetchTicketQrBlobUrl,
  fetchOrderSuggestion,
  generateIdempotencyKey,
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

function extractApiError(err: unknown, fallback: string): { status?: number; code?: string; message: string } {
  const axiosErr = err as {
    response?: { status?: number; data?: { detail?: string; title?: string; code?: string } };
  };
  const status = axiosErr?.response?.status;
  const code = axiosErr?.response?.data?.code;
  const detail = axiosErr?.response?.data?.detail ?? axiosErr?.response?.data?.title;
  if (status === 401) {
    return {
      status,
      code,
      message: 'Phiên đăng nhập chưa có hoặc đã hết hạn. Vui lòng đăng nhập để tiếp tục đặt vé.',
    };
  }
  if (code === 'BOOKING_RETRY_REQUIRES_RECONCILIATION') {
    return {
      status,
      code,
      message: detail ?? 'Giao dịch trước đó đang chờ hệ thống đối soát xong trước khi có thể thử lại.',
    };
  }
  if (code === 'BOOKING_PAYMENT_UNRESOLVED') {
    return {
      status,
      code,
      message: detail ?? 'Đơn hàng đang có giao dịch chưa đối soát xong nên chưa thể hủy.',
    };
  }
  return { status, code, message: detail ?? fallback };
}

function matchTicketToOrder(
  tickets: IssuedTicketSummary[],
  order: BookingResponse,
  product?: TicketProduct
): IssuedTicketSummary | null {
  const matched = tickets.find((t) => {
    if (product && t.productType !== product.type) return false;
    if (order.serviceDate && t.serviceDate && t.serviceDate !== order.serviceDate) return false;
    if (order.appliedEligibilityGroup && t.eligibilityGroup && t.eligibilityGroup !== order.appliedEligibilityGroup) {
      return false;
    }
    return true;
  });
  return matched ?? null;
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
  const [selectedProductOverride, setSelectedProductOverride] = useState<TicketProduct | null>(null);
  const [currentOrder, setCurrentOrder] = useState<BookingResponse | null>(null);
  const [currentPayment, setCurrentPayment] = useState<PaymentResponse | null>(null);

  const [issuedTicket, setIssuedTicket] = useState<IssuedTicketSummary | null>(null);
  const [qrImageUrl, setQrImageUrl] = useState<string | null>(null);
  const [issuancePending, setIssuancePending] = useState<boolean>(false);
  const [refreshTicketLoading, setRefreshTicketLoading] = useState<boolean>(false);
  const [suggestion, setSuggestion] = useState<TripSuggestionResponse | null>(null);

  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [retryLoading, setRetryLoading] = useState<boolean>(false);
  const [paymentOutcomeUnknown, setPaymentOutcomeUnknown] = useState<boolean>(false);
  const [stepError, setStepError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState<boolean>(false);

  const pendingOrderKeyRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const pendingPaymentKeyRef = useRef<{ orderId: string; orderVersion: number; key: string } | null>(null);
  const knownTicketIdRef = useRef<string | null>(null);
  const preExistingTicketIdsRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const [catalogData, productsData] = await Promise.all([
        fetchCatalogLines(DEFAULT_OPERATOR_CODE),
        fetchTicketProducts(),
      ]);
      if (!mountedRef.current) return;
      setLines(catalogData.lines);
      setOperatorCode(catalogData.operatorCode || undefined);
      setProducts(productsData);
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      const parsed = extractApiError(
        err,
        'Không thể tải danh mục tuyến và ga từ máy chủ Metro. Vui lòng kiểm tra kết nối.'
      );
      setCatalogError(parsed.message);
    } finally {
      if (mountedRef.current) setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCatalog();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadCatalog]);

  useEffect(() => {
    return () => {
      if (qrImageUrl) URL.revokeObjectURL(qrImageUrl);
    };
  }, [qrImageUrl]);

  const selectedProduct = useMemo(() => {
    const targetId = currentOrder?.ticketProductId ?? currentSelection?.ticketProductId;
    if (selectedProductOverride && (!targetId || selectedProductOverride.id === targetId)) {
      return selectedProductOverride;
    }
    const exactMatch = products.find((p) => p.id === targetId);
    if (exactMatch) return exactMatch;
    if (currentOrder?.originStationId || currentSelection?.originStationId) {
      return products.find((p) => p.type === 'SINGLE_TRIP');
    }
    return undefined;
  }, [products, selectedProductOverride, currentOrder, currentSelection]);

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
    async (order: BookingResponse, explicitTicketId?: string) => {
      setRefreshTicketLoading(true);
      try {
        const [latestOrder, sug] = await Promise.all([
          getOrder(order.id).catch(() => order),
          fetchOrderSuggestion(order.id).catch(() => null),
        ]);
        setCurrentOrder(latestOrder);
        if (sug) setSuggestion(sug);

        const targetTicketId = explicitTicketId ?? knownTicketIdRef.current ?? undefined;
        let ticket: IssuedTicketSummary | null = null;

        if (targetTicketId) {
          knownTicketIdRef.current = targetTicketId;
          ticket = await fetchTicketById(targetTicketId, operatorCode).catch(() => null);
        } else if (latestOrder.status === 'ISSUED') {
          const tickets = await fetchMyTickets(operatorCode).catch(() => []);
          const newTickets = tickets.filter((t) => !preExistingTicketIdsRef.current.has(t.id));
          ticket = matchTicketToOrder(newTickets, latestOrder, selectedProduct);
          if (ticket) knownTicketIdRef.current = ticket.id;
        }

        if (!ticket) {
          setIssuancePending(true);
          return;
        }

        setIssuedTicket(ticket);
        if (ticket.qrAvailable) {
          try {
            const url = await fetchTicketQrBlobUrl(ticket.id, operatorCode);
            setQrImageUrl((prev) => {
              if (prev) URL.revokeObjectURL(prev);
              return url;
            });
            setIssuancePending(false);
          } catch {
            setIssuancePending(true);
          }
        } else {
          setIssuancePending(true);
        }
      } finally {
        setRefreshTicketLoading(false);
      }
    },
    [operatorCode, selectedProduct]
  );

  // 1. Step 0 -> Step 1: Create Draft Order
  const handleProceedSelection = async (
    selection: BookingSelection,
    _estimatedPriceMinor?: number,
    resolvedProduct?: TicketProduct
  ) => {
    setActionLoading(true);
    setStepError(null);
    setPaymentOutcomeUnknown(false);
    pendingPaymentKeyRef.current = null;
    knownTicketIdRef.current = null;
    setCurrentSelection(selection);
    if (resolvedProduct) {
      setSelectedProductOverride(resolvedProduct);
    }

    const fingerprint = JSON.stringify(selection);
    if (!pendingOrderKeyRef.current || pendingOrderKeyRef.current.fingerprint !== fingerprint) {
      pendingOrderKeyRef.current = {
        fingerprint,
        key: generateIdempotencyKey('order'),
      };
    }

    try {
      const order = await createOrder(selection, operatorCode, pendingOrderKeyRef.current.key);
      pendingOrderKeyRef.current = null;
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

  // 2. Step 1 -> Step 2: Confirm Order (if DRAFT) & Open/Recover Payment
  const handleConfirmOrder = async () => {
    if (!currentOrder || paymentOutcomeUnknown) return;
    setActionLoading(true);
    setStepError(null);

    try {
      const existingTickets = await fetchMyTickets(operatorCode).catch(() => []);
      preExistingTicketIdsRef.current = new Set(existingTickets.map((t) => t.id));

      let confirmedOrder = currentOrder;
      if (currentOrder.status === 'DRAFT') {
        confirmedOrder = await confirmOrder(
          currentOrder.id,
          currentOrder.orderVersion,
          currentOrder.totalMinor
        );
        setCurrentOrder(confirmedOrder);
      }

      // Free child: wait for issuance result instead of assuming immediate success
      if (confirmedOrder.isFreeChild || confirmedOrder.totalMinor === 0) {
        let explicitTicketId: string | undefined;
        let isIssued = confirmedOrder.status === 'ISSUED';
        if (!isIssued) {
          try {
            const freeResult = await issueFreeOrder(
              confirmedOrder.id,
              confirmedOrder.orderVersion,
              operatorCode
            );
            explicitTicketId = freeResult.ticketIds[0];
            isIssued = freeResult.status === 'ISSUED';
          } catch {
            // Fall through to pending issuance check
          }
        }
        setIssuancePending(!isIssued);
        setIsSuccess(true);
        setCurrentStep(3);
        void loadIssuedTicketAndSuggestion(confirmedOrder, explicitTicketId);
        return;
      }

      // Reuse the same idempotency key when recovering payment initiation for the same confirmed order version
      if (
        !pendingPaymentKeyRef.current ||
        pendingPaymentKeyRef.current.orderId !== confirmedOrder.id ||
        pendingPaymentKeyRef.current.orderVersion !== confirmedOrder.orderVersion
      ) {
        pendingPaymentKeyRef.current = {
          orderId: confirmedOrder.id,
          orderVersion: confirmedOrder.orderVersion,
          key: generateIdempotencyKey('payment'),
        };
      }

      const payment = await createPayment(
        confirmedOrder.id,
        confirmedOrder.orderVersion,
        pendingPaymentKeyRef.current.key
      );
      setCurrentPayment(payment);
      setCurrentStep(2);
    } catch (err: unknown) {
      const parsed = extractApiError(
        err,
        'Xác nhận đơn hàng hoặc mở cổng thanh toán thất bại. Vui lòng thử lại.'
      );
      if (parsed.code === 'PAYMENT_OUTCOME_UNKNOWN') {
        setPaymentOutcomeUnknown(true);
      }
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
      setIssuancePending(true);
      setIsSuccess(true);
      setCurrentStep(3);
      message.success('Thanh toán đơn hàng thành công!');
      if (currentOrder) {
        void loadIssuedTicketAndSuggestion(currentOrder);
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
    setSelectedProductOverride(null);
    setCurrentOrder(null);
    setCurrentPayment(null);
    setIssuedTicket(null);
    setIssuancePending(false);
    setPaymentOutcomeUnknown(false);
    pendingOrderKeyRef.current = null;
    pendingPaymentKeyRef.current = null;
    knownTicketIdRef.current = null;
    preExistingTicketIdsRef.current = new Set();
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
    <div className="booking-wizard" style={{ maxWidth: 1000, margin: '0 auto', padding: '24px 16px' }}>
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
            paymentOutcomeUnknown={paymentOutcomeUnknown}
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
            issuancePending={issuancePending}
            refreshTicketLoading={refreshTicketLoading}
            suggestion={suggestion}
            errorMessage={stepError ?? undefined}
            retryLoading={retryLoading}
            onRetry={handleRetryPayment}
            onRefreshTicket={() => {
              if (currentOrder) void loadIssuedTicketAndSuggestion(currentOrder);
            }}
            onCancelOrder={handleCancelOrder}
            onReset={handleReset}
          />
        )}
      </div>
    </div>
  );
}
