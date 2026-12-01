import { Result, Button, Typography, Card, Space, QRCode, Row, Col, Tag, Divider, Alert, theme } from 'antd';
import { RedoOutlined, HomeOutlined, CompassOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type {
  BookingResponse,
  PaymentResponse,
  TicketProduct,
  CatalogStation,
  IssuedTicketSummary,
  TripSuggestionResponse,
} from './types';

const { Title, Text, Paragraph } = Typography;

interface Props {
  success: boolean;
  order: BookingResponse;
  payment?: PaymentResponse;
  product?: TicketProduct;
  originStation?: CatalogStation;
  destinationStation?: CatalogStation;
  issuedTicket?: IssuedTicketSummary | null;
  qrImageUrl?: string | null;
  suggestion?: TripSuggestionResponse | null;
  errorMessage?: string;
  retryLoading: boolean;
  onRetry: () => void;
  onCancelOrder: () => void;
  onReset: () => void;
}

export function BookingResultStep({
  success,
  order,
  payment,
  product,
  originStation,
  destinationStation,
  issuedTicket,
  qrImageUrl,
  suggestion,
  errorMessage,
  retryLoading,
  onRetry,
  onCancelOrder,
  onReset,
}: Props) {
  const { token } = theme.useToken();
  const attemptCount = payment?.attemptNumber ?? 1;
  const canRetry = !success && attemptCount < 3;

  if (success) {
    const qrPayload = issuedTicket?.code
      ? `METRO-TICKET:${issuedTicket.code}:${order.orderCode}`
      : `METRO-TICKET:${order.orderCode}:${order.id}`;

    return (
      <div style={{ maxWidth: 740, margin: '0 auto' }}>
        <Result
          status="success"
          title="Đặt vé & Thanh toán thành công!"
          subTitle={`Mã đơn hàng: ${order.orderCode} • Vé điện tử đã sẵn sàng để sử dụng`}
          extra={[
            <Button
              type="primary"
              className="metro-cta-gradient"
              shape="round"
              key="new"
              size="large"
              onClick={onReset}
              icon={<HomeOutlined />}
            >
              Mua thêm vé khác
            </Button>,
          ]}
        />

        <Card
          style={{
            borderRadius: token.borderRadiusLG,
            marginBottom: token.marginLG,
            borderColor: token.colorBorderSecondary,
          }}
        >
          <Title level={4} style={{ marginTop: 0 }}>
            Thông tin vé điện tử
          </Title>

          <Row gutter={[24, 24]} align="middle">
            <Col xs={24} sm={10} style={{ textAlign: 'center' }}>
              <div
                style={{
                  display: 'inline-block',
                  padding: 12,
                  backgroundColor: token.colorBgContainer,
                  borderRadius: token.borderRadiusLG,
                  border: `1px solid ${token.colorBorderSecondary}`,
                }}
              >
                {qrImageUrl ? (
                  <img
                    src={qrImageUrl}
                    alt={`Mã QR vé ${issuedTicket?.code ?? order.orderCode}`}
                    style={{ width: 180, height: 180, objectFit: 'contain', display: 'block' }}
                  />
                ) : (
                  <QRCode value={qrPayload} size={180} style={{ border: 'none' }} />
                )}
              </div>
              <Text type="secondary" style={{ display: 'block', fontSize: 12, marginTop: 8 }}>
                Quét mã này tại cổng soát vé tự động (AFC)
              </Text>
              {issuedTicket && (
                <Tag color="green" style={{ marginTop: 6 }}>
                  {issuedTicket.code} ({issuedTicket.status})
                </Tag>
              )}
            </Col>

            <Col xs={24} sm={14}>
              <Space orientation="vertical" size="small" style={{ width: '100%' }}>
                <div>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    Loại vé:
                  </Text>
                  <Text strong style={{ display: 'block', fontSize: 16 }}>
                    {product?.name ?? order.ticketProductId}
                  </Text>
                </div>

                {originStation && destinationStation && (
                  <div>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      Lộ trình:
                    </Text>
                    <Text strong style={{ display: 'block' }}>
                      {originStation.name} → {destinationStation.name}
                    </Text>
                  </div>
                )}

                {order.serviceDate && (
                  <div>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      Ngày sử dụng:
                    </Text>
                    <Text strong style={{ display: 'block' }}>
                      {dayjs(order.serviceDate).format('DD/MM/YYYY')}
                    </Text>
                  </div>
                )}

                <div>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    Số tiền đã thanh toán:
                  </Text>
                  <Text strong style={{ display: 'block', color: token.colorSuccess, fontSize: 16 }}>
                    {order.totalMinor.toLocaleString('vi-VN')} {order.currency}
                  </Text>
                </div>

                {payment && (
                  <div>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      Mã giao dịch MoMo:
                    </Text>
                    <Text code>{payment.paymentCode}</Text>
                  </div>
                )}
              </Space>
            </Col>
          </Row>

          {suggestion && (
            <>
              <Divider style={{ margin: '16px 0' }} />
              <Alert
                type="info"
                showIcon
                icon={<CompassOutlined />}
                title={suggestion.notice || 'Gợi ý chuyến — không giữ chỗ'}
                description={
                  suggestion.departureAt
                    ? `Chuyến gợi ý khởi hành lúc ${dayjs(suggestion.departureAt).format('HH:mm DD/MM/YYYY')} (${suggestion.status})`
                    : `Trạng thái gợi ý: ${suggestion.status}${suggestion.reason ? ` — ${suggestion.reason}` : ''}`
                }
              />
            </>
          )}
        </Card>
      </div>
    );
  }

  // Failure / Expired state
  return (
    <div style={{ maxWidth: 740, margin: '0 auto' }}>
      <Result
        status="error"
        title="Thanh toán chưa hoàn tất"
        subTitle={
          errorMessage ??
          'Giao dịch thanh toán không thành công hoặc đã hết thời gian chờ tại cổng thanh toán.'
        }
      />

      <Card
        style={{
          borderRadius: token.borderRadiusLG,
          marginBottom: token.marginLG,
          borderColor: token.colorBorderSecondary,
        }}
      >
        <Title level={4} style={{ marginTop: 0 }}>
          Chi tiết đơn hàng đang chờ
        </Title>

        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Row justify="space-between">
            <Col><Text type="secondary">Mã đơn hàng:</Text></Col>
            <Col><Text strong>{order.orderCode}</Text></Col>
          </Row>

          <Row justify="space-between">
            <Col><Text type="secondary">Số tiền cần thanh toán:</Text></Col>
            <Col>
              <Text strong style={{ color: token.colorPrimary }}>
                {order.totalMinor.toLocaleString('vi-VN')} {order.currency}
              </Text>
            </Col>
          </Row>

          <Row justify="space-between">
            <Col><Text type="secondary">Số lần đã thử thanh toán:</Text></Col>
            <Col>
              <Tag color={attemptCount >= 3 ? 'error' : 'warning'}>
                {attemptCount} / 3 lần tối đa
              </Tag>
            </Col>
          </Row>
        </Space>

        <Divider />

        <div style={{ textAlign: 'center' }}>
          <Paragraph type="secondary" style={{ marginBottom: token.marginMD }}>
            {canRetry
              ? 'Tài khoản của bạn chưa bị trừ tiền. Bạn có thể nhấn nút "Thử lại thanh toán" bên dưới để tiếp tục thanh toán cho đơn hàng này mà không cần đặt lại từ đầu.'
              : 'Đã đạt giới hạn 3 lần thử thanh toán cho đơn hàng này. Vui lòng hủy đơn hoặc tạo đơn hàng mới.'}
          </Paragraph>

          <Space size="middle" wrap>
            {canRetry && (
              <Button
                type="primary"
                className="metro-cta-gradient"
                shape="round"
                size="large"
                icon={<RedoOutlined />}
                loading={retryLoading}
                onClick={onRetry}
                style={{
                  paddingLeft: 24,
                  paddingRight: 24,
                  fontWeight: 600,
                }}
              >
                Thử lại thanh toán (Lần #{attemptCount + 1})
              </Button>
            )}

            <Button danger shape="round" size="large" onClick={onCancelOrder}>
              Hủy đơn hàng
            </Button>

            <Button shape="round" size="large" onClick={onReset}>
              Đặt vé mới
            </Button>
          </Space>
        </div>
      </Card>
    </div>
  );
}
