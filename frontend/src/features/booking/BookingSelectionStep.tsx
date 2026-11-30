import { useState, useMemo } from 'react';
import { Card, Form, Select, DatePicker, Radio, Button, Typography, Space, Row, Col, Alert, Skeleton, Empty, theme } from 'antd';
import { SwapOutlined, CheckCircleOutlined, CalendarOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { CatalogLine, TicketProduct, BookingSelection, EligibilityGroup } from './types';

const { Title, Text, Paragraph } = Typography;

interface Props {
  lines: CatalogLine[];
  products: TicketProduct[];
  loading: boolean;
  onProceed: (selection: BookingSelection, estimatedPriceMinor: number) => void;
}

export function BookingSelectionStep({ lines, products, loading, onProceed }: Props) {
  const { token } = theme.useToken();
  const [form] = Form.useForm();

  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id ?? '');
  const [selectedLineId, setSelectedLineId] = useState<string>(lines[0]?.id ?? '');
  const [originStationId, setOriginStationId] = useState<string | undefined>();
  const [destinationStationId, setDestinationStationId] = useState<string | undefined>();
  const [serviceDate, setServiceDate] = useState<dayjs.Dayjs>(dayjs());
  const [eligibilityGroup, setEligibilityGroup] = useState<EligibilityGroup>('ORDINARY');

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) ?? products[0],
    [products, selectedProductId]
  );

  const selectedLine = useMemo(
    () => lines.find((l) => l.id === selectedLineId) ?? lines[0],
    [lines, selectedLineId]
  );

  const stations = selectedLine?.stations ?? [];

  const isSingleTrip = selectedProduct?.type === 'SINGLE_TRIP';

  // Calculate estimated price based on eligibility
  const estimatedPriceMinor = useMemo(() => {
    if (!selectedProduct) return 0;
    const base = selectedProduct.basePriceMinor;
    if (eligibilityGroup === 'CHILD_UNDER_6') return 0;
    if (eligibilityGroup === 'STUDENT') return Math.round(base * 0.9);
    if (eligibilityGroup === 'ELDERLY') return Math.round(base * 0.8);
    return base;
  }, [selectedProduct, eligibilityGroup]);

  const handleSwapStations = () => {
    const temp = originStationId;
    setOriginStationId(destinationStationId);
    setDestinationStationId(temp);
    form.setFieldsValue({
      originStationId: destinationStationId,
      destinationStationId: temp,
    });
  };

  const handleSubmit = () => {
    if (isSingleTrip && (!originStationId || !destinationStationId)) {
      form.validateFields();
      return;
    }
    if (isSingleTrip && originStationId === destinationStationId) {
      return;
    }

    const selection: BookingSelection = {
      ticketProductId: selectedProduct.id,
      eligibilityGroup,
      serviceDate: serviceDate ? serviceDate.format('YYYY-MM-DD') : undefined,
      originStationId: isSingleTrip ? originStationId : undefined,
      destinationStationId: isSingleTrip ? destinationStationId : undefined,
    };

    onProceed(selection, estimatedPriceMinor);
  };

  if (loading) {
    return (
      <Card variant="borderless" style={{ background: token.colorBgContainer }}>
        <Skeleton active paragraph={{ rows: 8 }} />
      </Card>
    );
  }

  if (products.length === 0) {
    return (
      <Card variant="borderless" style={{ background: token.colorBgContainer, textAlign: 'center', padding: token.paddingLG }}>
        <Empty description="Không tìm thấy sản phẩm vé nào trong hệ thống." />
      </Card>
    );
  }

  const isSameStation = isSingleTrip && originStationId && destinationStationId && originStationId === destinationStationId;

  return (
    <div style={{ maxWidth: 840, margin: '0 auto' }}>
      <div style={{ marginBottom: token.marginLG }}>
        <Title level={3} style={{ margin: 0 }}>
          Chọn loại vé & Lịch trình
        </Title>
        <Text type="secondary">Hệ thống bán vé tự động tuyến Metro — Tiện lợi, an toàn và nhanh chóng</Text>
      </div>

      <Form form={form} layout="vertical" onFinish={handleSubmit}>
        {/* 1. Chọn loại vé */}
        <Card
          title={<Text strong>1. Chọn loại vé</Text>}
          style={{ marginBottom: token.marginLG, borderRadius: token.borderRadiusLG }}
        >
          <Row gutter={[16, 16]}>
            {products.map((product) => {
              const isSelected = product.id === (selectedProduct?.id ?? '');
              return (
                <Col xs={24} sm={12} key={product.id}>
                  <div
                    onClick={() => {
                      setSelectedProductId(product.id);
                    }}
                    style={{
                      border: `2px solid ${isSelected ? token.colorPrimary : token.colorBorderSecondary}`,
                      backgroundColor: isSelected ? token.colorPrimaryBg : token.colorBgContainer,
                      borderRadius: token.borderRadiusLG,
                      padding: token.padding,
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      position: 'relative',
                    }}
                  >
                    {isSelected && (
                      <CheckCircleOutlined
                        style={{
                          position: 'absolute',
                          top: 12,
                          right: 12,
                          color: token.colorPrimary,
                          fontSize: 18,
                        }}
                      />
                    )}
                    <Text strong style={{ fontSize: 16, display: 'block', marginBottom: 4 }}>
                      {product.name}
                    </Text>
                    <Paragraph type="secondary" style={{ fontSize: 13, marginBottom: 8 }}>
                      {product.description ?? 'Vé tiêu chuẩn Metro'}
                    </Paragraph>
                    <Text strong style={{ fontSize: 16, color: token.colorPrimary }}>
                      {product.basePriceMinor.toLocaleString('vi-VN')} VND
                    </Text>
                  </div>
                </Col>
              );
            })}
          </Row>
        </Card>

        {/* 2. Chọn Ga & Ngày đi (nếu vé lượt) */}
        {isSingleTrip && (
          <Card
            title={<Text strong>2. Tuyến & Ga (Vé lượt)</Text>}
            style={{ marginBottom: token.marginLG, borderRadius: token.borderRadiusLG }}
          >
            {lines.length > 1 && (
              <Form.Item label="Tuyến Metro" style={{ marginBottom: token.marginMD }}>
                <Select
                  size="large"
                  value={selectedLineId}
                  onChange={(val) => {
                    setSelectedLineId(val);
                    setOriginStationId(undefined);
                    setDestinationStationId(undefined);
                  }}
                  options={lines.map((l) => ({ label: l.name, value: l.id }))}
                />
              </Form.Item>
            )}

            {isSameStation && (
              <Alert
                message="Ga đi và Ga đến không được trùng nhau"
                type="error"
                showIcon
                style={{ marginBottom: token.marginMD }}
              />
            )}

            <Row gutter={16} align="middle">
              <Col xs={24} md={10}>
                <Form.Item
                  label="Ga đi (Khởi hành)"
                  name="originStationId"
                  rules={[{ required: true, message: 'Vui lòng chọn ga đi' }]}
                >
                  <Select
                    placeholder="Chọn ga khởi hành"
                    size="large"
                    value={originStationId}
                    onChange={(val) => setOriginStationId(val)}
                    options={stations.map((s) => ({
                      label: `${s.sequenceOrder}. ${s.name}`,
                      value: s.id,
                      disabled: s.id === destinationStationId,
                    }))}
                  />
                </Form.Item>
              </Col>

              <Col xs={24} md={4} style={{ textAlign: 'center', marginBottom: 24 }}>
                <Button
                  icon={<SwapOutlined />}
                  onClick={handleSwapStations}
                  shape="circle"
                  size="middle"
                  title="Đổi chiều ga"
                />
              </Col>

              <Col xs={24} md={10}>
                <Form.Item
                  label="Ga đến (Điểm đến)"
                  name="destinationStationId"
                  rules={[{ required: true, message: 'Vui lòng chọn ga đến' }]}
                >
                  <Select
                    placeholder="Chọn ga đến"
                    size="large"
                    value={destinationStationId}
                    onChange={(val) => setDestinationStationId(val)}
                    options={stations.map((s) => ({
                      label: `${s.sequenceOrder}. ${s.name}`,
                      value: s.id,
                      disabled: s.id === originStationId,
                    }))}
                  />
                </Form.Item>
              </Col>
            </Row>

            <Form.Item label="Ngày đi (Hôm nay đến 7 ngày tới)">
              <DatePicker
                size="large"
                style={{ width: '100%' }}
                value={serviceDate}
                onChange={(date) => date && setServiceDate(date)}
                disabledDate={(current) => {
                  const today = dayjs().startOf('day');
                  const maxDay = today.add(7, 'day');
                  return current && (current.isBefore(today) || current.isAfter(maxDay));
                }}
                prefix={<CalendarOutlined />}
                format="DD/MM/YYYY"
              />
            </Form.Item>
          </Card>
        )}

        {/* 3. Đối tượng hành khách */}
        <Card
          title={<Text strong>3. Đối tượng hành khách & Ưu đãi</Text>}
          style={{ marginBottom: token.marginLG, borderRadius: token.borderRadiusLG }}
        >
          <Radio.Group
            value={eligibilityGroup}
            onChange={(e) => setEligibilityGroup(e.target.value)}
            style={{ width: '100%' }}
          >
            <Space direction="vertical" style={{ width: '100%' }}>
              <Radio value="ORDINARY">
                <Space direction="vertical" size={2}>
                  <Text strong>Người lớn / Tiêu chuẩn (100% giá vé)</Text>
                  <Text type="secondary">
                    Áp dụng cho tất cả hành khách thông thường
                  </Text>
                </Space>
              </Radio>
              <Radio value="STUDENT">
                <Space direction="vertical" size={2}>
                  <Text strong>Học sinh, Sinh viên (Giảm 10%)</Text>
                  <Text type="secondary">
                    Xuất trình thẻ HSSV hợp lệ khi kiểm soát vé
                  </Text>
                </Space>
              </Radio>
              <Radio value="ELDERLY">
                <Space direction="vertical" size={2}>
                  <Text strong>Người cao tuổi $\ge$ 60 tuổi (Giảm 20%)</Text>
                  <Text type="secondary">
                    Căn cứ ngày sinh trên CCCD
                  </Text>
                </Space>
              </Radio>
              <Radio value="CHILD_UNDER_6">
                <Space direction="vertical" size={2}>
                  <Text strong>Trẻ em dưới 6 tuổi (Miễn phí 100%)</Text>
                  <Text type="secondary">
                    Đi kèm người lớn có vé hợp lệ
                  </Text>
                </Space>
              </Radio>
            </Space>
          </Radio.Group>
        </Card>

        {/* 4. Tổng tiền tạm tính & Nút Đặt vé */}
        <Card style={{ borderRadius: token.borderRadiusLG, background: token.colorFillAlter }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
            <div>
              <Text type="secondary" style={{ display: 'block', fontSize: 13 }}>
                Tổng tiền tạm tính:
              </Text>
              <Title level={2} style={{ margin: 0, color: token.colorPrimary }}>
                {estimatedPriceMinor.toLocaleString('vi-VN')} VND
              </Title>
              {eligibilityGroup !== 'ORDINARY' && (
                <Text type="success" style={{ fontSize: 13, display: 'block' }}>
                  Đã áp dụng mức ưu đãi đối tượng {eligibilityGroup}
                </Text>
              )}
            </div>

            <Button
              type="primary"
              size="large"
              htmlType="submit"
              disabled={Boolean(isSameStation)}
              style={{
                height: 48,
                paddingLeft: 32,
                paddingRight: 32,
                fontSize: 16,
                fontWeight: 600,
                borderRadius: token.borderRadiusLG,
              }}
            >
              Tiến hành đặt vé
            </Button>
          </div>
        </Card>
      </Form>
    </div>
  );
}
