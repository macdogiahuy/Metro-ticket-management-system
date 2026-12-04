import { useState, useMemo, useEffect } from 'react';
import {
  Card,
  Form,
  Select,
  DatePicker,
  Radio,
  Button,
  Typography,
  Space,
  Row,
  Col,
  Alert,
  Skeleton,
  Empty,
  Tag,
  theme,
} from 'antd';
import {
  SwapOutlined,
  CheckCircleOutlined,
  CalendarOutlined,
  CheckOutlined,
  ArrowRightOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type {
  CatalogLine,
  TicketProduct,
  BookingSelection,
  EligibilityGroup,
  FareQuoteResponse,
} from './types';
import { fetchFareQuote } from './api';

dayjs.extend(utc);

const getVietnamToday = () => dayjs().utcOffset(420).startOf('day');

const { Title, Text, Paragraph } = Typography;

interface Props {
  lines: CatalogLine[];
  products: TicketProduct[];
  loading: boolean;
  catalogError?: string | null;
  operatorCode?: string;
  onRetryCatalog?: () => void;
  onProceed: (selection: BookingSelection, estimatedPriceMinor: number, resolvedProduct?: TicketProduct) => void;
}

const getProductKey = (product: TicketProduct) => product.id || product.productCode;

export function BookingSelectionStep({
  lines,
  products,
  loading,
  catalogError,
  operatorCode,
  onRetryCatalog,
  onProceed,
}: Props) {
  const { token } = theme.useToken();
  const [form] = Form.useForm();

  const [selectedProductId, setSelectedProductId] = useState<string>(
    products[0] ? getProductKey(products[0]) : ''
  );
  const [selectedLineId, setSelectedLineId] = useState<string>(lines[0]?.id ?? '');
  const [originStationId, setOriginStationId] = useState<string | undefined>();
  const [destinationStationId, setDestinationStationId] = useState<string | undefined>();
  const [serviceDate, setServiceDate] = useState<dayjs.Dayjs>(() => getVietnamToday());
  const [eligibilityGroup, setEligibilityGroup] = useState<EligibilityGroup>('ORDINARY');
  const [quoteState, setQuoteState] = useState<{
    key: string;
    status: 'ready' | 'error';
    data?: FareQuoteResponse;
    error?: string;
  } | null>(null);

  const selectedProduct = useMemo(
    () => products.find((p) => getProductKey(p) === selectedProductId) ?? products[0],
    [products, selectedProductId]
  );

  const selectedLine = useMemo(
    () => lines.find((l) => l.id === selectedLineId) ?? lines[0],
    [lines, selectedLineId]
  );

  const stations = selectedLine?.stations ?? [];
  const isSingleTrip = selectedProduct?.type === 'SINGLE_TRIP';
  const canQuote = Boolean(
    selectedProduct &&
      (!isSingleTrip || (originStationId && destinationStationId && originStationId !== destinationStationId))
  );

  const travelDateStr = isSingleTrip ? serviceDate.format('YYYY-MM-DD') : '';
  const currentQuoteKey = selectedProduct
    ? `${getProductKey(selectedProduct)}|${originStationId ?? ''}|${destinationStationId ?? ''}|${travelDateStr}|${eligibilityGroup}|${operatorCode ?? ''}`
    : '';

  // Fetch live fare quote from GET /api/v1/fares/quote when route/product/eligibility are ready
  useEffect(() => {
    if (!selectedProduct || !canQuote) return;

    const tracker = { cancelled: false };
    const requestKey = currentQuoteKey;
    fetchFareQuote({
      ticketProductId: selectedProduct.id || undefined,
      productCode: selectedProduct.productCode,
      originStationId: isSingleTrip ? originStationId : undefined,
      destinationStationId: isSingleTrip ? destinationStationId : undefined,
      travelDate: isSingleTrip ? travelDateStr : undefined,
      eligibilityGroup,
      operatorCode,
    })
      .then((res) => {
        if (!tracker.cancelled) {
          setQuoteState({ key: requestKey, status: 'ready', data: res });
        }
      })
      .catch((err: unknown) => {
        if (!tracker.cancelled) {
          const axiosErr = err as { response?: { data?: { detail?: string; title?: string } } };
          const msg =
            axiosErr?.response?.data?.detail ??
            axiosErr?.response?.data?.title ??
            'Không thể tra cứu giá vé từ hệ thống. Vui lòng thử lại.';
          setQuoteState({ key: requestKey, status: 'error', error: msg });
        }
      });

    return () => {
      tracker.cancelled = true;
    };
  }, [
    selectedProduct,
    canQuote,
    currentQuoteKey,
    isSingleTrip,
    originStationId,
    destinationStationId,
    travelDateStr,
    eligibilityGroup,
    operatorCode,
  ]);

  const isQuoteForCurrent = Boolean(canQuote && quoteState?.key === currentQuoteKey);
  const isRepricing = Boolean(canQuote && !isQuoteForCurrent);
  const activeQuote = isQuoteForCurrent && quoteState?.status === 'ready' ? quoteState.data ?? null : null;
  const quoteError = isQuoteForCurrent && quoteState?.status === 'error' ? quoteState.error ?? null : null;

  // Never invent client-side discounts: use backend fare quote when ready, or base reference price before route selection.
  const estimatedPriceMinor = useMemo(() => {
    if (activeQuote) return activeQuote.totalAmountMinor;
    return selectedProduct?.basePriceMinor ?? null;
  }, [activeQuote, selectedProduct]);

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
    if (!selectedProduct || isRepricing || Boolean(quoteError)) return;
    if (canQuote && !activeQuote) return;
    if (isSingleTrip && (!originStationId || !destinationStationId)) {
      form.validateFields();
      return;
    }
    if (isSingleTrip && originStationId === destinationStationId) {
      return;
    }

    const resolvedProductId = activeQuote?.product?.id || selectedProduct.id;
    if (!resolvedProductId) return;

    const selection: BookingSelection = {
      ticketProductId: resolvedProductId,
      eligibilityGroup,
      serviceDate: isSingleTrip && serviceDate ? serviceDate.format('YYYY-MM-DD') : undefined,
      originStationId: isSingleTrip ? originStationId : undefined,
      destinationStationId: isSingleTrip ? destinationStationId : undefined,
    };

    const resolvedProduct: TicketProduct = {
      ...selectedProduct,
      id: resolvedProductId,
      productCode: activeQuote?.product?.code ?? selectedProduct.productCode,
      name: activeQuote?.product?.name ?? selectedProduct.name,
    };

    onProceed(selection, estimatedPriceMinor ?? 0, resolvedProduct);
  };

  if (loading) {
    return (
      <Card variant="borderless" style={{ background: token.colorBgContainer, borderRadius: token.borderRadiusLG }}>
        <Skeleton active paragraph={{ rows: 8 }} />
      </Card>
    );
  }

  if (catalogError) {
    return (
      <Card variant="borderless" style={{ background: token.colorBgContainer, borderRadius: token.borderRadiusLG }}>
        <Alert
          type="error"
          showIcon
          title="Không thể tải dữ liệu tuyến & ga Metro"
          description={catalogError}
          action={
            onRetryCatalog && (
              <Button size="small" icon={<ReloadOutlined />} onClick={onRetryCatalog}>
                Thử lại
              </Button>
            )
          }
        />
      </Card>
    );
  }

  if (products.length === 0) {
    return (
      <Card
        variant="borderless"
        style={{ background: token.colorBgContainer, textAlign: 'center', padding: token.paddingLG, borderRadius: token.borderRadiusLG }}
      >
        <Empty description="Không tìm thấy sản phẩm vé nào trong hệ thống." />
      </Card>
    );
  }

  const isSameStation = Boolean(isSingleTrip && originStationId && destinationStationId && originStationId === destinationStationId);

  return (
    <div style={{ maxWidth: 920, margin: '0 auto' }}>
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
          CÁC LOẠI VÉ
        </Text>
        <Title level={3} style={{ margin: 0 }}>
          Lựa chọn dành cho bạn
        </Title>
        <Text type="secondary">
          Chọn loại vé để hệ thống tra cứu giá và điều kiện áp dụng hiện hành.
        </Text>
      </div>

      <Form form={form} layout="vertical" onFinish={handleSubmit}>
        {/* 1. Chọn loại vé (Figma Make card grid) */}
        <Card
          title={<Text strong>1. Chọn loại vé</Text>}
          style={{
            marginBottom: token.marginLG,
            borderRadius: token.borderRadiusLG,
            borderColor: token.colorBorderSecondary,
          }}
        >
          <Row gutter={[16, 16]}>
            {products.map((product) => {
              const productKey = getProductKey(product);
              const isSelected = productKey === (selectedProduct ? getProductKey(selectedProduct) : '');
              return (
                <Col xs={24} md={8} key={productKey}>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedProductId(productKey)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedProductId(productKey);
                      }
                    }}
                    style={{
                      border: `2px solid ${isSelected ? token.colorPrimary : token.colorBorderSecondary}`,
                      backgroundColor: isSelected ? token.colorPrimaryBg : token.colorBgContainer,
                      borderRadius: token.borderRadiusLG,
                      padding: token.padding,
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      position: 'relative',
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div>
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
                      <Text strong style={{ fontSize: 16, display: 'block', marginBottom: 2 }}>
                        {product.name}
                      </Text>
                      {product.subtitle && (
                        <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 10 }}>
                          {product.subtitle}
                        </Text>
                      )}
                      <Text strong style={{ fontSize: 17, color: token.colorPrimary, display: 'block', marginBottom: 10 }}>
                        {typeof product.basePriceMinor === 'number'
                          ? `${product.basePriceMinor.toLocaleString('vi-VN')} VND`
                          : 'Tra cứu theo chính sách'}
                      </Text>
                      {product.features && product.features.length > 0 ? (
                        <Space orientation="vertical" size={4} style={{ width: '100%', marginBottom: 12 }}>
                          {product.features.map((feat) => (
                            <Text key={feat} type="secondary" style={{ fontSize: 12 }}>
                              <CheckOutlined style={{ color: token.colorPrimary, marginRight: 6 }} />
                              {feat}
                            </Text>
                          ))}
                        </Space>
                      ) : (
                        <Paragraph type="secondary" style={{ fontSize: 13, marginBottom: 12 }}>
                          {product.description ?? 'Vé tiêu chuẩn Metro'}
                        </Paragraph>
                      )}
                    </div>

                    <Button
                      type={isSelected ? 'primary' : 'default'}
                      className={isSelected ? 'metro-cta-gradient' : undefined}
                      block
                      shape="round"
                    >
                      {isSelected ? 'Đã chọn loại vé' : 'Chọn loại vé'}
                    </Button>
                  </div>
                </Col>
              );
            })}
          </Row>
        </Card>

        {/* 2. Chọn phạm vi sử dụng (Tuyến, Ga & Ngày đi nếu vé lượt) */}
        {isSingleTrip && (
          <Card
            title={<Text strong>2. Chọn phạm vi sử dụng (Vé lượt)</Text>}
            style={{
              marginBottom: token.marginLG,
              borderRadius: token.borderRadiusLG,
              borderColor: token.colorBorderSecondary,
            }}
          >
            <Paragraph type="secondary" style={{ marginBottom: token.marginMD }}>
              Vé lượt yêu cầu ngày đi trong 7 ngày tới và hai ga khác nhau.
            </Paragraph>

            {lines.length === 0 ? (
              <Empty description="Chưa có tuyến Metro nào đang hoạt động." />
            ) : (
              <>
                {lines.length > 1 && (
                  <Form.Item label="Tuyến Metro" style={{ marginBottom: token.marginMD }}>
                    <Select
                      size="large"
                      value={selectedLineId}
                      onChange={(val) => {
                        setSelectedLineId(val);
                        setOriginStationId(undefined);
                        setDestinationStationId(undefined);
                        form.setFieldsValue({ originStationId: undefined, destinationStationId: undefined });
                      }}
                      options={lines.map((l) => ({ label: l.name, value: l.id }))}
                    />
                  </Form.Item>
                )}

                {isSameStation && (
                  <Alert
                    title="Vui lòng chọn hai ga khác nhau."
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

                <Form.Item label="Ngày sử dụng (Hôm nay đến 7 ngày tới)">
                  <DatePicker
                    size="large"
                    style={{ width: '100%' }}
                    value={serviceDate}
                    onChange={(date) => date && setServiceDate(date)}
                    disabledDate={(current) => {
                      const today = getVietnamToday();
                      const maxDay = today.add(7, 'day');
                      return current && (current.isBefore(today, 'day') || current.isAfter(maxDay, 'day'));
                    }}
                    prefix={<CalendarOutlined />}
                    format="DD/MM/YYYY"
                  />
                </Form.Item>
              </>
            )}
          </Card>
        )}

        {/* 3. Đối tượng hành khách */}
        <Card
          title={<Text strong>3. Đối tượng hành khách & Ưu đãi</Text>}
          style={{
            marginBottom: token.marginLG,
            borderRadius: token.borderRadiusLG,
            borderColor: token.colorBorderSecondary,
          }}
        >
          <Radio.Group
            value={eligibilityGroup}
            onChange={(e) => setEligibilityGroup(e.target.value)}
            style={{ width: '100%' }}
          >
            <Space orientation="vertical" style={{ width: '100%' }}>
              <Radio value="ORDINARY">
                <Space orientation="vertical" size={2}>
                  <Text strong>Người lớn / Tiêu chuẩn (100% giá vé)</Text>
                  <Text type="secondary">Áp dụng cho tất cả hành khách thông thường</Text>
                </Space>
              </Radio>
              <Radio value="STUDENT">
                <Space orientation="vertical" size={2}>
                  <Text strong>Học sinh, Sinh viên (Giảm 10%)</Text>
                  <Text type="secondary">Cần hồ sơ ưu đãi đã duyệt trên hệ thống</Text>
                </Space>
              </Radio>
              <Radio value="ELDERLY">
                <Space orientation="vertical" size={2}>
                  <Text strong>Người cao tuổi ≥ 60 tuổi (Giảm 20%)</Text>
                  <Text type="secondary">Căn cứ ngày sinh trên hồ sơ đã xác minh</Text>
                </Space>
              </Radio>
            </Space>
          </Radio.Group>

          {activeQuote?.fallbackToOrdinary && (
            <Alert
              type="warning"
              showIcon
              style={{ marginTop: token.marginMD }}
              title="Áp dụng giá tiêu chuẩn (Fallback)"
              description={
                activeQuote.eligibilityNote ??
                'Hồ sơ ưu đãi chưa được duyệt hoặc chưa đăng nhập nên hệ thống tạm tính theo giá ORDINARY.'
              }
            />
          )}
        </Card>

        {/* 4. Tổng tiền tạm tính & Nút Tiếp tục */}
        {quoteError && (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: token.marginLG }}
            title="Không thể tra cứu giá vé"
            description={quoteError}
          />
        )}

        <Card
          style={{
            borderRadius: token.borderRadiusLG,
            background: token.colorFillAlter,
            borderColor: token.colorBorderSecondary,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
            <div>
              <Space size="small" align="center">
                <Text type="secondary" style={{ fontSize: 13 }}>
                  {activeQuote ? 'Giá tra cứu từ chính sách:' : 'Giá tham khảo cơ bản:'}
                </Text>
                {activeQuote && <Tag color="green">Fare Quote</Tag>}
              </Space>
              <Title level={2} style={{ margin: 0, color: token.colorPrimary }}>
                {isRepricing
                  ? 'Đang tính giá...'
                  : quoteError
                    ? 'Chưa thể báo giá'
                    : estimatedPriceMinor !== null
                      ? `${estimatedPriceMinor.toLocaleString('vi-VN')} VND`
                      : 'Chưa có giá'}
              </Title>
              {activeQuote && activeQuote.appliedEligibilityGroup !== 'ORDINARY' && !activeQuote.fallbackToOrdinary && (
                <Text type="success" style={{ fontSize: 13, display: 'block' }}>
                  Áp dụng ưu đãi {activeQuote.appliedEligibilityGroup}
                </Text>
              )}
            </div>

            <Button
              type="primary"
              className="metro-cta-gradient"
              size="large"
              shape="round"
              htmlType="submit"
              icon={<ArrowRightOutlined />}
              iconPlacement="end"
              disabled={isSameStation || isRepricing || Boolean(quoteError) || (canQuote && !activeQuote)}
              style={{
                height: 48,
                paddingLeft: 28,
                paddingRight: 28,
                fontSize: 15,
                fontWeight: 600,
              }}
            >
              Tiếp tục
            </Button>
          </div>
        </Card>
      </Form>
    </div>
  );
}
