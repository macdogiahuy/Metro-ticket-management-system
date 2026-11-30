import { useState, useEffect, useRef } from 'react';
import { Card, Typography, Button, Space, Tag, QRCode, Spin, Divider, Row, theme } from 'antd';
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
  const [currentPayment, setCurrentPayment] = useState<PaymentResponse>(payment);
  const [timeLeft, setTimeLeft] = useState<string>('05:00');
  const [polling, setPolling] = useState<boolean>(true);
  const [simulating, setSimulating] = useState<boolean>(false);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Sync internal state if prop payment updates
  useEffect(() => {
    setCurrentPayment(payment);
  }, [payment]);

  // Countdown timer for waitExpiresAt (TTL 5 mins)
  useEffect(() => {
    const expiresAt = currentPayment.waitExpiresAt
      ? dayjs(currentPayment.waitExpiresAt)
      : dayjs().add(5, 'minute');

    const updateCountdown = () => {
      const now = dayjs();
      const diffSec = expiresAt.diff(now, 'second');
      if (diffSec <= 0) {
        setTimeLeft('00:00');
        onPaymentFailed({ ...currentPayment, status: 'EXPIRED' }, 'Hết thời gian chờ thanh toán (TTL 5 phút).');
      } else {
        const mins = Math.floor(diffSec / 60);
        const secs = diffSec % 60;
        setTimeLeft(`${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`);
      }
    };

    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [currentPayment.waitExpiresAt, currentPayment, onPaymentFailed]);

  // Polling payment status every 2.5s
  useEffect(() => {
    if (!polling) return;

    const checkStatus = async () => {
      try {
        const updated = await getPayment(currentPayment.id);
        setCurrentPayment(updated);

        if (updated.status === 'SUCCEEDED') {
          setPolling(false);
          onPaymentSuccess(updated);
        } else if (updated.status === 'FAILED' || updated.status === 'EXPIRED' || updated.status === 'CANCELLED') {
          setPolling(false);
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
    if (!onSimulateWebhook) return;
    setSimulating(true);
    try {
      await onSimulateWebhook(success);
      // Immediately check payment status
      const updated = await getPayment(currentPayment.id);
      setCurrentPayment(updated);
      if (success) {
        onPaymentSuccess(updated);
      } else {
        onPaymentFailed({ ...updated, status: 'FAILED' }, 'Thanh toán bị hủy hoặc từ chối tại cổng MoMo.');
      }
    } finally {
      setSimulating(false);
    }
  };

  const qrValue = currentPayment.checkoutUrl ?? `https://payment.momo.vn/pay/${currentPayment.paymentCode}`;

  return (
    <div style={{ maxWidth: 720, margin: '0 auto' }}>
      <div style={{ marginBottom: token.marginLG }}>
        <Title level={3} style={{ margin: 0 }}>
          Thanh toán MoMo Sandbox
        </Title>
        <Text type="secondary">
          Quét mã QR bằng ứng dụng MoMo để hoàn tất thanh toán vé Metro
        </Text>
      </div>

      <Card style={{ borderRadius: token.borderRadiusLG, marginBottom: token.marginLG }}>
        {/* Header với PaymentCode, Attempt và TTL */}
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

        {/* Khung QR Code MoMo */}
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
          <div
            style={{
              padding: 12,
              backgroundColor: '#ffffff',
              borderRadius: token.borderRadiusLG,
              boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
              marginBottom: 16,
            }}
          >
            <QRCode
              value={qrValue}
              size={200}
              bordered={false}
              icon="https://developers.momo.vn/v3/assets/images/square-8c08034a742888cf3650058b73de7a5a.png"
            />
          </div>

          <Title level={4} style={{ margin: '0 0 4px', color: '#a50064' }}>
            {currentPayment.amountMinor.toLocaleString('vi-VN')} {currentPayment.currency}
          </Title>
          <Text type="secondary" style={{ fontSize: 13, marginBottom: 12 }}>
            Đơn hàng: {order.orderCode} (Phiên bản #{order.orderVersion})
          </Text>

          {currentPayment.checkoutUrl && (
            <Button
              type="link"
              href={currentPayment.checkoutUrl}
              target="_blank"
              icon={<LinkOutlined />}
              style={{ padding: 0 }}
            >
              Mở liên kết cổng thanh toán MoMo Sandbox
            </Button>
          )}
        </div>

        {/* Trạng thái chờ */}
        <div style={{ textAlign: 'center', padding: '8px 0' }}>
          <Space>
            <Spin indicator={<SyncOutlined spin />} />
            <Text type="secondary">
              Đang chờ xác nhận thanh toán từ MoMo Gateway... Vui lòng không tắt trình duyệt.
            </Text>
          </Space>
        </div>

        {/* Trợ năng Sandbox Testing */}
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
              🛠️ Chế độ Sandbox / Thao tác mô phỏng (Dành cho kiểm thử):
            </Text>
            <Space orientation="horizontal" size="middle">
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
                Mô phỏng Thanh toán Thất bại (Để thử Retry)
              </Button>
            </Space>
          </div>
        )}
      </Card>
    </div>
  );
}
