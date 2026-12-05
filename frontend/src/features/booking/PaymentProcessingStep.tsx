import { useState, useEffect, useRef } from 'react';
import { Card, Typography, Button, Space, Tag, QRCode, Spin, Divider, Row, Alert, theme } from 'antd';
import { ClockCircleOutlined, SyncOutlined, CheckCircleOutlined, CloseCircleOutlined, LinkOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { PaymentResponse, BookingResponse } from './types';
import { getPayment } from './api';

const { Title, Text } = Typography;

interface Props {
  order: BookingResponse;
  payment: PaymentResponse;
  onPaymentSuccess: (payment: PaymentResponse) => void;
  onPaymentFailed: (payment: PaymentResponse, reason?: string) => void;
  onSimulateWebhook?: (success: boolean) => Promise<void>;
}

export function PaymentProcessingStep({
  order,
  payment,
  onPaymentSuccess,
  onPaymentFailed,
  onSimulateWebhook,
}: Props) {
  const { token } = theme.useToken();
  const [polledPayment, setPolledPayment] = useState<PaymentResponse | null>(null);
  const currentPayment = polledPayment?.id === payment.id ? polledPayment : payment;
  const [timeLeft, setTimeLeft] = useState<string>('05:00');
  const [simulating, setSimulating] = useState<boolean>(false);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const endedRef = useRef<boolean>(false);
  const polling = currentPayment.status === 'PENDING';

  // Handle terminal payment state immediately on mount or when payment prop updates
  useEffect(() => {
    if (payment.status === 'PENDING') {
      endedRef.current = false;
      return;
    }

    if (endedRef.current) return;
    if (payment.status === 'SUCCEEDED') {
      endedRef.current = true;
      onPaymentSuccess(payment);
    } else if (
      payment.status === 'FAILED' ||
      payment.status === 'EXPIRED' ||
      payment.status === 'CANCELLED'
    ) {
      endedRef.current = true;
      onPaymentFailed(payment, `Thanh toán đang ở trạng thái ${payment.status}.`);
    }
  }, [payment, onPaymentSuccess, onPaymentFailed]);

  // Countdown timer for waitExpiresAt (TTL 5 mins)
  useEffect(() => {
    if (endedRef.current || currentPayment.status !== 'PENDING') return;

    const expiresAt = currentPayment.waitExpiresAt
      ? dayjs(currentPayment.waitExpiresAt)
      : dayjs().add(5, 'minute');

    const updateCountdown = () => {
      if (endedRef.current) return;
      const now = dayjs();
      const diffSec = expiresAt.diff(now, 'second');
      if (diffSec <= 0) {
        if (!endedRef.current) {
          endedRef.current = true;
          onPaymentFailed({ ...currentPayment, status: 'EXPIRED' }, 'Hết thời gian chờ thanh toán (TTL 5 phút).');
        }
      } else {
        const mins = Math.floor(diffSec / 60);
        const secs = diffSec % 60;
        setTimeLeft(`${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`);
      }
    };

    const initTimer = setTimeout(updateCountdown, 0);
    const timer = setInterval(updateCountdown, 1000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(timer);
    };
  }, [currentPayment, onPaymentFailed]);

  // Polling payment status every 2.5s
  useEffect(() => {
    if (!polling) return;

    const checkStatus = async () => {
      try {
        const updated = await getPayment(currentPayment.id);
        setPolledPayment(updated);

        if (updated.status === 'SUCCEEDED' && !endedRef.current) {
          endedRef.current = true;
          onPaymentSuccess(updated);
        } else if (
          (updated.status === 'FAILED' || updated.status === 'EXPIRED' || updated.status === 'CANCELLED') &&
          !endedRef.current
        ) {
          endedRef.current = true;
          onPaymentFailed(updated, `Thanh toán chuyển sang trạng thái ${updated.status}.`);
        }
      } catch {
        // Continue polling silently
      }
    };

    pollTimerRef.current = setInterval(checkStatus, 2500);
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [currentPayment.id, polling, onPaymentSuccess, onPaymentFailed]);

  const handleSimulate = async (success: boolean) => {
    if (!onSimulateWebhook || endedRef.current) return;
    setSimulating(true);
    try {
      await onSimulateWebhook(success);
      const updated = await getPayment(currentPayment.id);
      setPolledPayment(updated);
      endedRef.current = true;
      if (success) {
        onPaymentSuccess(updated);
      } else {
        onPaymentFailed({ ...updated, status: 'FAILED' }, 'Thanh toán bị hủy hoặc từ chối tại cổng MoMo.');
      }
    } finally {
      setSimulating(false);
    }
  };

  const checkoutUrl = currentPayment.checkoutUrl?.trim() || null;

  return (
    <div style={{ maxWidth: 740, margin: '0 auto' }}>
      <div style={{ marginBottom: token.marginLG }}>
        <Text
          strong
          style={{
            fontSize: 11,
            letterSpacing: '0.16em',
            color: token.colorPrimary,
            textTransform: 'uppercase',
            display: 'block',
            marginBottom: 4,
          }}
        >
          BƯỚC 3/4
        </Text>
        <Title level={3} style={{ margin: 0 }}>
          Thanh toán MoMo Sandbox
        </Title>
        <Text type="secondary">
          Quét mã QR hoặc mở cổng thanh toán MoMo để hoàn tất giao dịch vé Metro
        </Text>
      </div>

      <Card
        style={{
          borderRadius: token.borderRadiusLG,
          marginBottom: token.marginLG,
          borderColor: token.colorBorderSecondary,
        }}
      >
        <Row justify="space-between" align="middle" style={{ marginBottom: token.marginMD }}>
          <div>
            <Text type="secondary" style={{ fontSize: 13 }}>
              Mã thanh toán:
            </Text>
            <Text strong style={{ fontSize: 16, display: 'block', color: token.colorPrimary }}>
              {currentPayment.paymentCode}
            </Text>
          </div>

          <Space>
            <Tag color="blue">
              Lần thử: <strong>#{currentPayment.attemptNumber ?? 1} / 3</strong>
            </Tag>
            <Tag color="warning" icon={<ClockCircleOutlined />}>
              Hết hạn sau: <strong>{timeLeft}</strong>
            </Tag>
          </Space>
        </Row>

        <Divider style={{ margin: '8px 0 16px' }} />

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            padding: token.paddingLG,
            backgroundColor: token.colorFillAlter,
            borderRadius: token.borderRadiusLG,
            marginBottom: token.marginLG,
          }}
        >
          {checkoutUrl ? (
            <>
              <div
                style={{
                  padding: 12,
                  backgroundColor: token.colorBgContainer,
                  borderRadius: token.borderRadiusLG,
                  border: `1px solid ${token.colorBorderSecondary}`,
                  marginBottom: 16,
                }}
              >
                <QRCode value={checkoutUrl} size={200} style={{ border: 'none' }} />
              </div>

              <Title level={4} style={{ margin: '0 0 4px', color: token.colorPrimary }}>
                {currentPayment.amountMinor.toLocaleString('vi-VN')} {currentPayment.currency}
              </Title>
              <Text type="secondary" style={{ fontSize: 13, marginBottom: 12 }}>
                Đơn hàng: {order.orderCode} (Phiên bản #{order.orderVersion})
              </Text>

              <Button
                type="primary"
                className="metro-cta-gradient"
                shape="round"
                href={checkoutUrl}
                target="_blank"
                rel="noreferrer"
                icon={<LinkOutlined />}
              >
                Mở cổng thanh toán MoMo Sandbox
              </Button>
            </>
          ) : (
            <>
              <Title level={4} style={{ margin: '0 0 4px', color: token.colorPrimary }}>
                {currentPayment.amountMinor.toLocaleString('vi-VN')} {currentPayment.currency}
              </Title>
              <Text type="secondary" style={{ fontSize: 13, marginBottom: 12 }}>
                Đơn hàng: {order.orderCode} (Phiên bản #{order.orderVersion})
              </Text>
              <Alert
                type="warning"
                showIcon
                title="Chưa có liên kết thanh toán từ MoMo"
                description="Cổng thanh toán chưa trả về Checkout URL hợp lệ cho giao dịch này. Hệ thống vẫn đang kiểm tra trạng thái giao dịch."
              />
            </>
          )}
        </div>

        <div style={{ textAlign: 'center', padding: '8px 0' }}>
          <Space>
            <Spin indicator={<SyncOutlined spin />} />
            <Text type="secondary">
              Đang chờ xác nhận thanh toán từ MoMo Gateway... Vui lòng không tắt trình duyệt.
            </Text>
          </Space>
        </div>

        {onSimulateWebhook && (
          <div
            style={{
              marginTop: token.marginLG,
              padding: token.paddingMD,
              border: `1px dashed ${token.colorBorderSecondary}`,
              borderRadius: token.borderRadiusLG,
              backgroundColor: token.colorBgContainer,
            }}
          >
            <Text strong style={{ fontSize: 13, display: 'block', marginBottom: 8 }}>
              Chế độ Sandbox / Thao tác mô phỏng (Kiểm thử):
            </Text>
            <Space orientation="horizontal" size="middle" wrap>
              <Button
                type="primary"
                icon={<CheckCircleOutlined />}
                loading={simulating}
                onClick={() => handleSimulate(true)}
                style={{ backgroundColor: token.colorSuccess, borderColor: token.colorSuccess }}
              >
                Mô phỏng Thanh toán Thành công
              </Button>

              <Button
                danger
                icon={<CloseCircleOutlined />}
                loading={simulating}
                onClick={() => handleSimulate(false)}
              >
                Mô phỏng Thanh toán Thất bại (Thử Retry)
              </Button>
            </Space>
          </div>
        )}
      </Card>
    </div>
  );
}
