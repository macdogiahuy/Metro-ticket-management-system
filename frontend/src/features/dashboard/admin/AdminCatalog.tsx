import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Descriptions, Space, Table } from 'antd';
import { admin } from '../../../api/admin';
import type { Fare, FareEntryInput, FareInput, PolicyInput, Product, ProductInput } from '../../../api/admin-types';
import { QueryError, VersionActions, displayTime, effectiveFields, entityOptions, number, reasonField, select, statusTag, text, useAdminData, useAdminEditor, type Field } from './AdminCommon';

export function AdminCatalogWorkspace({ tab }: { tab: 'products' | 'fares' | 'eligibility' }) {
  const editor = useAdminEditor();
  const products = useQuery({ queryKey: ['admin', 'products'], queryFn: admin.products });
  const fares = useQuery({ queryKey: ['admin', 'fares'], queryFn: admin.fares, enabled: tab === 'fares' });
  const policies = useQuery({ queryKey: ['admin', 'policies'], queryFn: admin.policies, enabled: tab === 'eligibility' });
  const { lines, stations } = useAdminData(tab === 'fares');
  const [selectedFare, setSelectedFare] = useState<string>();
  const fare = fares.data?.find(v => v.id === selectedFare);
  function editProduct(product?: Product) {
    type ProductForm = { code: string; name: string; productType: string; expiryRule: string; latestActivationDays: number | null; requiresNamedHolder: boolean; status: string; reason: string };
    const activation = product?.latestActivationInterval;
    const days = activation ? (activation.includes('.') ? Number(activation.split('.')[0]) : 0) : null;
    const initial: ProductForm = { code: product?.code ?? '', name: product?.name ?? '', productType: product?.productType ?? 'SINGLE_TRIP', expiryRule: product?.expiryRule ?? 'SINGLE_JOURNEY', latestActivationDays: days,
      requiresNamedHolder: product?.requiresNamedHolder ?? true, status: product?.status ?? 'ACTIVE', reason: '' };
    editor.open(product ? `Sửa loại vé · ${product.code}` : 'Thêm loại vé', [
      { ...text('code', 'Mã loại vé', true, 50), disabled: !!product }, text('name', 'Tên loại vé'),
      { ...select('productType', 'Loại', ['SINGLE_TRIP', 'DAY', 'WEEK', 'MONTH']), disabled: !!product },
      { ...select('expiryRule', 'Quy tắc hết hạn', ['SINGLE_JOURNEY', 'NEXT_LOCAL_MIDNIGHT', 'ELAPSED_DURATION']), hint: 'Vé lượt dùng SINGLE_JOURNEY. Vé định kỳ dùng NEXT_LOCAL_MIDNIGHT hoặc ELAPSED_DURATION.' },
      { ...number('latestActivationDays', 'Hạn kích hoạt (ngày)', 1, 365), required: false },
      { name: 'requiresNamedHolder', label: 'Yêu cầu người sở hữu định danh', kind: 'switch' }, select('status', 'Trạng thái', ['DRAFT', 'ACTIVE', 'SUSPENDED', 'RETIRED']), reasonField,
    ], initial, (v, key) => {
      const spec = v.productType === 'SINGLE_TRIP' ? { durationValue: null, durationUnit: null } : v.productType === 'MONTH' && product?.durationUnit === 'MONTH'
        ? { durationValue: 1, durationUnit: 'MONTH' } : { durationValue: v.productType === 'DAY' ? 1 : v.productType === 'WEEK' ? 7 : 30, durationUnit: 'DAY' };
      const body: ProductInput = { ...v, ...spec, latestActivationDays: v.latestActivationDays ?? null, capacityControlled: false };
      return admin.saveProduct(product?.id, body, key);
    }, { validate: v => {
      if ((v.productType === 'SINGLE_TRIP') !== (v.expiryRule === 'SINGLE_JOURNEY')) throw new Error('Quy tắc hết hạn không phù hợp với loại vé.');
    } });
  }
  function createFare() {
    const initial: FareInput = { code: '', scopeKey: 'DEFAULT', effectiveFrom: new Date().toISOString(), effectiveTo: null, reason: '' };
    editor.open('Tạo phiên bản giá', [text('code', 'Mã phiên bản', true, 60), text('scopeKey', 'Phạm vi giá', true, 100), ...effectiveFields, reasonField], initial, admin.createFare, { description: 'Phiên bản được tạo ở trạng thái DRAFT. Thêm dòng giá trước khi gửi quản trị viên khác duyệt.' });
  }
  function addEntry(version: Fare) {
    const fields: Field[] = [
      { name: 'ticketProductId', label: 'Loại vé', kind: 'select', required: true, options: entityOptions(products.data) },
      { name: 'lineId', label: 'Tuyến (để trống áp dụng chung)', kind: 'select', options: entityOptions(lines.data) },
      { name: 'originStationId', label: 'Ga đi', kind: 'select', options: entityOptions(stations.data) },
      { name: 'destinationStationId', label: 'Ga đến', kind: 'select', options: entityOptions(stations.data) },
      select('paymentChannel', 'Kênh thanh toán', ['ANY', 'NON_CASH', 'CASH']), select('eligibilityGroup', 'Nhóm hành khách', ['ORDINARY', 'STUDENT', 'ELDERLY', 'CHILD_UNDER_6']),
      number('amountMinor', 'Giá (VND)', 0, Number.MAX_SAFE_INTEGER), { name: 'sellable', label: 'Cho phép bán', kind: 'switch' }, reasonField,
    ];
    const initial: FareEntryInput = { ticketProductId: '', lineId: null, originStationId: null, destinationStationId: null, paymentChannel: 'ANY', eligibilityGroup: 'ORDINARY', amountMinor: 0, sellable: true, reason: '' };
    editor.open(`Thêm dòng giá · ${version.code}`, fields, initial, (v, key) => admin.addFareEntry(version.id, { ...v, lineId: v.lineId || null, originStationId: v.originStationId || null, destinationStationId: v.destinationStationId || null }, key), { validate: v => {
      if (!!v.originStationId !== !!v.destinationStationId) throw new Error('Cần chọn cả ga đi và ga đến, hoặc để trống cả hai.');
      if (v.originStationId && v.originStationId === v.destinationStationId) throw new Error('Ga đi và ga đến phải khác nhau.');
      if (products.data?.find(p => p.id === v.ticketProductId)?.productType !== 'SINGLE_TRIP' && (v.lineId || v.originStationId)) throw new Error('Vé định kỳ áp dụng chung, không gắn tuyến hoặc cặp ga.');
      if (!(v.eligibilityGroup === 'CHILD_UNDER_6' && v.amountMinor === 0) && (v.amountMinor < 1000 || v.amountMinor > 50000000)) throw new Error('Giá vé trả tiền cần trong khoảng 1.000–50.000.000 VND.');
    } });
  }
  function createPolicy() {
    const initial: PolicyInput = { code: '', beneficiaryGroup: 'STUDENT', discountType: 'PERCENT', discountValue: 10, eligibleProductCodes: [], requiredEvidenceTypes: [], effectiveFrom: new Date().toISOString(), effectiveTo: null, reason: '' };
    editor.open('Tạo chính sách ưu tiên', [text('code', 'Mã chính sách', true, 50), select('beneficiaryGroup', 'Nhóm ưu tiên', ['STUDENT', 'ELDERLY', 'CHILD_UNDER_6']),
      select('discountType', 'Cách giảm', ['PERCENT', 'FREE', 'FIXED_AMOUNT']), number('discountValue', 'Mức giảm'),
      { name: 'eligibleProductCodes', label: 'Loại vé áp dụng (để trống áp dụng chung)', kind: 'multi', options: (products.data ?? []).map(p => ({ value: p.code, label: `${p.code} — ${p.name}` })) },
      { name: 'requiredEvidenceTypes', label: 'Loại minh chứng yêu cầu', kind: 'tags', options: [] }, ...effectiveFields, reasonField,
    ], initial, (v, key) => admin.createPolicy({ ...v, eligibleProductCodes: v.eligibleProductCodes ?? [], requiredEvidenceTypes: v.requiredEvidenceTypes ?? [] }, key), { validate: v => {
      if (v.discountType === 'PERCENT' && v.discountValue > 100) throw new Error('Mức giảm phần trăm không vượt quá 100.');
      if (v.beneficiaryGroup === 'CHILD_UNDER_6' && (v.discountType !== 'FREE' || (v.eligibleProductCodes ?? []).some(code => products.data?.find(p => p.code === code)?.productType !== 'SINGLE_TRIP'))) throw new Error('Trẻ dưới 6 tuổi chỉ áp dụng vé lượt miễn phí.');
    } });
  }
  return <section className="page-wrap workspace-page admin-page"><div className="eyebrow">QUẢN TRỊ · DANH MỤC VÉ</div><h1>{tab === 'products' ? 'Loại vé' : tab === 'fares' ? 'Phiên bản giá' : 'Chính sách ưu tiên'}</h1>
    <QueryError query={products} />
    {tab === 'products' && <Card extra={<Button type="primary" onClick={() => editProduct()}>Thêm loại vé</Button>}><Table rowKey="id" loading={products.isFetching} scroll={{ x: 850 }} dataSource={products.data ?? []} columns={[
      { title: 'Mã', dataIndex: 'code' }, { title: 'Tên', dataIndex: 'name' }, { title: 'Loại', dataIndex: 'productType' },
      { title: 'Thời hạn', render: (_, p) => p.durationValue ? `${p.durationValue} ${p.durationUnit}` : 'Một lượt' }, { title: 'Hết hạn', dataIndex: 'expiryRule' },
      { title: 'Trạng thái', dataIndex: 'status', render: statusTag }, { title: 'Thao tác', render: (_, p) => <Button size="small" onClick={() => editProduct(p)}>Sửa loại vé</Button> },
    ]} /></Card>}
    {tab === 'fares' && <><QueryError query={fares} /><QueryError query={lines} /><QueryError query={stations} />
      <Card extra={<Button type="primary" onClick={createFare}>Tạo phiên bản giá</Button>}><Table rowKey="id" loading={fares.isFetching} scroll={{ x: 950 }} dataSource={fares.data ?? []} columns={[
        { title: 'Phiên bản', render: (_, v) => `${v.code} · v${v.version}` }, { title: 'Phạm vi', dataIndex: 'scopeKey' }, { title: 'Trạng thái', dataIndex: 'status', render: statusTag },
        { title: 'Hiệu lực từ (UTC+7)', dataIndex: 'effectiveFrom', render: displayTime }, { title: 'Hiệu lực đến (UTC+7)', dataIndex: 'effectiveTo', render: displayTime },
        { title: 'Thao tác', render: (_, v) => <Space wrap><Button size="small" onClick={() => setSelectedFare(v.id)}>Chi tiết giá</Button><VersionActions item={v} path="fares" editor={editor} publishRequiresChecker /></Space> },
      ]} /></Card>
      {fare && <Card title={`Chi tiết ${fare.code} · v${fare.version}`} style={{ marginTop: 20 }} extra={<Button disabled={fare.status !== 'DRAFT' || !products.data || !stations.data || !lines.data} onClick={() => addEntry(fare)}>Thêm dòng giá</Button>}>
        <Descriptions items={[{ key: 'maker', label: 'Người tạo', children: fare.createdByUserId }, { key: 'checker', label: 'Người duyệt', children: fare.approvedByUserId ?? '—' }, { key: 'published', label: 'Công bố (UTC+7)', children: displayTime(fare.publishedAt) }]} />
        <Table rowKey="id" scroll={{ x: 950 }} dataSource={fare.entries} columns={[
          { title: 'Vé', render: (_, e) => products.data?.find(p => p.id === e.ticketProductId)?.name ?? e.ticketProductId },
          { title: 'Tuyến / ga', render: (_, e) => `${lines.data?.find(l => l.id === e.lineId)?.code ?? 'Chung'} / ${stations.data?.find(s => s.id === e.originStationId)?.name ?? 'Tất cả'} → ${stations.data?.find(s => s.id === e.destinationStationId)?.name ?? 'Tất cả'}` },
          { title: 'Kênh', dataIndex: 'paymentChannel' }, { title: 'Nhóm', dataIndex: 'eligibilityGroup' }, { title: 'Giá VND', dataIndex: 'amountMinor', render: (n: number) => n.toLocaleString('vi-VN') },
          { title: 'Cho bán', dataIndex: 'sellable', render: (v: boolean) => v ? 'Có' : 'Không' },
          { title: 'Thao tác', render: (_, e) => <Button size="small" danger disabled={fare.status !== 'DRAFT'} onClick={() => editor.open('Xóa dòng giá', [reasonField], { reason: '' }, (v, key) => admin.deleteFareEntry(fare.id, e.id, v.reason, key))}>Xóa dòng</Button> },
        ]} />
      </Card>}
    </>}
    {tab === 'eligibility' && <><QueryError query={policies} /><Card extra={<Button type="primary" disabled={!products.data} onClick={createPolicy}>Tạo chính sách ưu tiên</Button>}><Table rowKey="id" loading={policies.isFetching} dataSource={policies.data ?? []} scroll={{ x: 950 }} columns={[
      { title: 'Phiên bản', render: (_, p) => `${p.code} · v${p.version}` }, { title: 'Nhóm ưu tiên', dataIndex: 'beneficiaryGroup' },
      { title: 'Giảm', render: (_, p) => `${p.discountValue} ${p.discountType === 'PERCENT' ? '%' : p.discountType === 'FREE' ? '(miễn phí)' : 'VND'}` },
      { title: 'Trạng thái', dataIndex: 'status', render: statusTag }, { title: 'Hiệu lực từ (UTC+7)', dataIndex: 'effectiveFrom', render: displayTime },
      { title: 'Hiệu lực đến (UTC+7)', dataIndex: 'effectiveTo', render: displayTime },
      { title: 'Duyệt / công bố', render: (_, p) => <VersionActions item={p} path="eligibility-policies" editor={editor} /> },
    ]} expandable={{ expandedRowRender: p => <Descriptions items={[
      { key: 'products', label: 'Vé áp dụng', children: p.eligibleProductCodes.join(', ') || 'Tất cả' }, { key: 'evidence', label: 'Minh chứng', children: p.requiredEvidenceTypes.join(', ') || '—' },
      { key: 'creator', label: 'Người tạo', children: p.createdByUserId }, { key: 'approver', label: 'Người duyệt', children: p.approvedByUserId ?? '—' },
    ]} /> }} /></Card></>}{editor.dialog}
  </section>;
}
