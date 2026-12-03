import { useState, useEffect } from 'react';
import { Card, Typography, Button, Space, Row, Col, Divider, Alert, Tag, Modal, theme } from 'antd';
import { ClockCircleOutlined, ArrowLeftOutlined, CheckOutlined, CloseOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { BookingResponse, TicketProduct, CatalogStation } from './types';

const { Title, Text } = Typography;

interface Props {
  order: BookingResponse;
  product?: TicketProduct;
  originStation?: CatalogStation;
  destinationStation?: CatalogStation;
  loading: boolean;
  error?: string | null;
  paymentOutcomeUnknown?: boolean;
  onConfirm: () => void;
  onCancelOrder: () => void;
  onBack: () => void;
}

export function OrderConfirmStep({
  order,
  product,
  originStation,
  destinationStation,
  loading,
  error,
  paymentOutcomeUnknown = false,
  onConfirm,
  onCancelOrder,
  onBack,
}: Props) {
  const { token } = theme.useToken();
  const [timeLeft, setTimeLeft] = useState<string>('15:00');
  const [isExpired, setIsExpired] = useState(false);

  useEffect(() => {
    const deadline = order.paymentStartDeadline
      ? dayjs(order.paymentStartDeadline)
      : dayjs().add(15, 'minute');

    const updateCountdown = () => {
      const now = dayjs();
      const diffSec = deadline.diff(now, 'second');
      if (diffSec <= 0) {
        setTimeLeft('00:00');
        setIsExpired(true);
      } else {
        const mins = Math.floor(diffSec / 60);
        const secs = diffSec % 60;
        setTimeLeft(`${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`);
      }
    };

    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [order.paymentStartDeadline]);

  const confirmCancel = () => {
    Modal.confirm({
      title: 'Hủy đơn hàng chưa thanh toán?',
      content: 'Bạn có chắc chắn muốn hủy đơn hàng này không? Chỗ và giá vé tạm giữ sẽ được giải phóng ngay lập tức.',
      okText: 'Xác nhận hủy',
      cancelText: 'Quay lại',
      okType: 'danger',
      onOk: onCancelOrder,
    });
  };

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
          Xác nhận đơn hàng
        </Title>
        <Text type="secondary">Vui lòng kiểm tra lại thông tin vé trước khi chuyển sang cổng thanh toán</Text>
      </div>

      {error && (
        <Alert
          title="Lỗi xác nhận đơn hàng"
          description={error}
          type="error"
          showIcon
          style={{ marginBottom: token.marginLG }}
        />
      )}

      {order.fallbackToOrdinary && (
        <Alert
          title="Đã chuyển về mức giá tiêu chuẩn (ORDINARY)"
          description={`Nhóm yêu cầu (${order.requestedEligibilityGroup}) chưa đủ điều kiện hoặc hết hạn xác minh nên đơn hàng áp dụng mức giá thông thường.`}
          type="warning"
          showIcon
          style={{ marginBottom: token.marginLG }}
        />
      )}

      {paymentOutcomeUnknown && (
        <Alert
          title="Cần đối soát trạng thái thanh toán"
          description="Phiên khởi tạo thanh toán trước đó chưa rõ kết quả (PAYMENT_OUTCOME_UNKNOWN). Hệ thống đang giữ giao dịch để đối soát, vui lòng không xác nhận lại đơn."
          type="warning"
          showIcon
          style={{ marginBottom: token.marginLG }}
        />
      )}

      {isExpired && (
        <Alert
          title="Đơn hàng đã hết thời gian giữ chỗ"
          description="Thời gian giữ thanh toán cho đơn hàng này đã kết thúc. Vui lòng quay lại tạo đơn mới."
          type="warning"
          showIcon
          style={{ marginBottom: token.marginLG }}
        />
      )}

      <Card
        style={{
          borderRadius: token.borderRadiusLG,
          marginBottom: token.marginLG,
          borderColor: token.colorBorderSecondary,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: token.marginMD,
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <div>
            <Text type="secondary" style={{ fontSize: 13 }}>
              Mã đơn hàng (v{order.orderVersion}):
            </Text>
            <Text strong style={{ fontSize: 18, display: 'block', color: token.colorPrimary }}>
              {order.orderCode}
            </Text>
          </div>

          <Tag
            color={isExpired ? 'error' : 'warning'}
            icon={<ClockCircleOutlined />}
            style={{ fontSize: 14, padding: '4px 12px', borderRadius: 999 }}
          >
            Thời gian giữ đơn: <strong>{timeLeft}</strong>
          </Tag>
        </div>

        <Divider style={{ margin: '12px 0' }} />

        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Row justify="space-between">
            <Col><Text type="secondary">Loại vé:</Text></Col>
            <Col><Text strong>{product?.name ?? order.ticketProductId}</Text></Col>
          </Row>

          {originStation && destinationStation && (
            <Row justify="space-between">
              <Col><Text type="secondary">Lộ trình:</Text></Col>
              <Col>
                <Text strong>
                  {originStation.name} → {destinationStation.name}
                </Text>
              </Col>
            </Row>
          )}

          {order.serviceDate && (
            <Row justify="space-between">
              <Col><Text type="secondary">Ngày sử dụng:</Text></Col>
              <Col><Text strong>{dayjs(order.serviceDate).format('DD/MM/YYYY')}</Text></Col>
            </Row>
          )}

          <Row justify="space-between">
            <Col><Text type="secondary">Đối tượng áp dụng:</Text></Col>
            <Col>
              <Tag color="blue">{order.appliedEligibilityGroup}</Tag>
            </Col>
          </Row>

          <Divider style={{ margin: '8px 0' }} />

          <Row justify="space-between">
            <Col><Text type="secondary">Giá gốc:</Text></Col>
            <Col>
              <Text>
                {(order.subtotalMinor ?? order.totalMinor + (order.discountMinor ?? 0)).toLocaleString('vi-VN')} VND
              </Text>
            </Col>
          </Row>

          {order.discountMinor > 0 && (
            <Row justify="space-between">
              <Col><Text type="success">Ưu đãi giảm giá:</Text></Col>
              <Col>
                <Text type="success">-{order.discountMinor.toLocaleString('vi-VN')} VND</Text>
              </Col>
            </Row>
          )}

          <Row justify="space-between" align="middle" style={{ marginTop: 8 }}>
            <Col>
              <Text strong style={{ fontSize: 16 }}>
                Tổng thanh toán:
              </Text>
            </Col>
            <Col>
              <Title level={3} style={{ margin: 0, color: token.colorPrimary }}>
                {order.totalMinor.toLocaleString('vi-VN')} VND
              </Title>
            </Col>
          </Row>
        </Space>
      </Card>

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <Button
          icon={<ArrowLeftOutlined />}
          onClick={onBack}
          size="large"
          shape="round"
          disabled={loading || order.status === 'PENDING_PAYMENT'}
        >
          Chọn lại
        </Button>

        <Space>
          <Button
            danger
            icon={<CloseOutlined />}
            onClick={confirmCancel}
            size="large"
            shape="round"
            disabled={loading || paymentOutcomeUnknown}
          >
            Hủy đơn
          </Button>

          <Button
            type="primary"
            className="metro-cta-gradient"
            icon={<CheckOutlined />}
            onClick={onConfirm}
            loading={loading}
            disabled={isExpired || paymentOutcomeUnknown}
            size="large"
            shape="round"
            style={{
              paddingLeft: 28,
              paddingRight: 28,
              fontWeight: 600,
            }}
          >
            {order.totalMinor === 0
              ? 'Xác nhận cấp vé miễn phí'
              : order.status === 'PENDING_PAYMENT'
                ? 'Mở lại cổng thanh toán'
                : 'Xác nhận & Mở thanh toán'}
          </Button>
        </Space>
      </div>
    </div>
  );
}
