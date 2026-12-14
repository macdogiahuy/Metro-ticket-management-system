/* oxlint-disable react/only-export-components -- Shared field definitions and the editor hook are colocated with the admin form renderer. */
import { useRef, useState, type ReactNode } from 'react';
import { Alert, Button, Form, Input, InputNumber, Modal, Select, Space, Switch, Tag, message } from 'antd';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createIdempotencyKey } from '../../../lib/axios';
import { admin } from '../../../api/admin';
import type { Version } from '../../../api/admin-types';
import { useSessionStore } from '../../../app/session-store';

export const options = (values: readonly (string | number)[]) => values.map(value => ({ value, label: String(value) }));
export type Field = { name: string; label: string; kind?: 'text' | 'textarea' | 'number' | 'select' | 'multi' | 'tags' | 'date' | 'datetime' | 'switch' | 'list';
  required?: boolean; disabled?: boolean; min?: number; max?: number; precision?: number; maxLength?: number;
  options?: { value: string | number; label: string }[]; fields?: Field[]; hint?: string };
export const text = (name: string, label: string, required = true, maxLength = 200): Field => ({ name, label, required, maxLength });
export const select = (name: string, label: string, values: readonly string[], required = true): Field => ({ name, label, kind: 'select', options: options(values), required });
export const number = (name: string, label: string, min = 0, max?: number, precision = 0): Field => ({ name, label, kind: 'number', required: true, min, max, precision });
export const reasonField: Field = { ...text('reason', 'Lý do thay đổi', true, 1000), kind: 'textarea' };
export const effectiveFields: Field[] = [
  { name: 'effectiveFrom', label: 'Hiệu lực từ (UTC+7)', kind: 'datetime', required: true },
  { name: 'effectiveTo', label: 'Hiệu lực đến (UTC+7, không bao gồm mốc này)', kind: 'datetime' },
];
export const nowLocal = (timestamp = Date.now()) => new Date(timestamp + 7 * 3600000).toISOString().slice(0, 16);
export const todayLocal = (timestamp = Date.now()) => nowLocal(timestamp).slice(0, 10);
export const localTime = (value?: string | null) => value ? new Date(new Date(value).getTime() + 7 * 3600000).toISOString().slice(0, 23) : '';
export const displayTime = (value?: string | null) => value ? new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—';
export const statusTag = (value: string) => <Tag color={['ACTIVE', 'PUBLISHED', 'APPROVED', 'AVAILABLE'].includes(value) ? 'green' : ['CANCELLED', 'LOCKED', 'FULL', 'CLOSED'].includes(value) ? 'red' : 'default'}>{value}</Tag>;
export function errorText(error: unknown) {
  const e = error as Error & { code?: string; status?: number; problem?: { errors?: Record<string, string[]> } };
  const detail = Object.values(e.problem?.errors ?? {}).flat().join(' ');
  return `${e.status === 401 ? 'Phiên đăng nhập hết hạn. Vui lòng đăng nhập lại. ' : e.status === 403 ? 'Bạn không có quyền thực hiện thao tác này. ' : ''}${e.message || 'Không thể kết nối hệ thống.'}${e.code ? ` (${e.code})` : ''}${detail ? ` ${detail}` : ''}`;
}
export function QueryError({ query }: { query: { isError: boolean; error: unknown; refetch: () => unknown } }) {
  return query.isError ? <Alert role="alert" type="error" showIcon title="Không tải được dữ liệu" description={errorText(query.error)} action={<Button onClick={() => void query.refetch()}>Thử lại</Button>} /> : null;
}
export function useAdminData(enabled = true) {
  const lines = useQuery({ queryKey: ['admin', 'lines'], queryFn: admin.lines, enabled });
  const stations = useQuery({ queryKey: ['admin', 'stations'], queryFn: admin.stations, enabled });
  return { lines, stations };
}
export const entityOptions = (items?: { id: string; code: string; name?: string }[]) => (items ?? []).map(x => ({ value: x.id, label: `${x.code}${x.name ? ` — ${x.name}` : ''}` }));

function Fields({ fields, prefix = [] }: { fields: Field[]; prefix?: (string | number)[] }) {
  return fields.map(field => {
    const name = [...prefix, field.name];
    if (field.kind === 'list') return <Form.List key={field.name} name={name} rules={[{ validator: async (_, rows) => { if (field.required && !rows?.length) throw new Error('Cần ít nhất một dòng.'); } }]}>
      {(rows, { add, remove, move }, { errors }) => <div className="admin-form-list"><strong>{field.label}</strong>{field.hint && <p>{field.hint}</p>}{rows.map(row => <div className="admin-form-row" key={row.key}>
        <Fields fields={field.fields ?? []} prefix={[row.name]} /><Space wrap>
          <Button disabled={row.name === 0} onClick={() => move(row.name, row.name - 1)}>Lên</Button>
          <Button disabled={row.name === rows.length - 1} onClick={() => move(row.name, row.name + 1)}>Xuống</Button>
          <Button danger onClick={() => remove(row.name)}>Bỏ dòng {row.name + 1}</Button>
        </Space>
      </div>)}<Button onClick={() => add({})}>Thêm dòng</Button><Form.ErrorList errors={errors} /></div>}
    </Form.List>;
    const rules = [];
    if (field.required) rules.push({ required: true, message: `Vui lòng nhập ${field.label.toLowerCase()}.` });
    if (field.kind === 'number') rules.push({ validator: async (_: unknown, value: number | null | undefined) => {
      if (value == null) return;
      if (!Number.isFinite(value) || (field.min !== undefined && value < field.min) || (field.max !== undefined && value > field.max)
        || Math.abs(value * 10 ** (field.precision ?? 0) - Math.round(value * 10 ** (field.precision ?? 0))) > 1e-6) throw new Error('Giá trị hoặc số chữ số thập phân không hợp lệ.');
    } });
    const control = field.kind === 'select' || field.kind === 'multi' || field.kind === 'tags'
      ? <Select allowClear={!field.required} showSearch optionFilterProp="label" disabled={field.disabled} options={field.options} mode={field.kind === 'multi' ? 'multiple' : field.kind === 'tags' ? 'tags' : undefined} />
      : field.kind === 'number' ? <InputNumber min={field.min} max={field.max} step={field.precision === 1 ? 0.1 : 1} style={{ width: '100%' }} disabled={field.disabled} />
      : field.kind === 'switch' ? <Switch disabled={field.disabled} />
      : field.kind === 'textarea' ? <Input.TextArea rows={4} maxLength={field.maxLength} showCount />
      : <Input type={field.kind === 'datetime' ? 'datetime-local' : field.kind === 'date' ? 'date' : 'text'} step={field.kind === 'datetime' ? '0.001' : undefined} disabled={field.disabled} maxLength={field.maxLength} />;
    return <Form.Item key={field.name} name={name} label={field.label} rules={rules} extra={field.hint} valuePropName={field.kind === 'switch' ? 'checked' : 'value'}
      normalize={value => typeof value === 'string' && !['date', 'datetime'].includes(field.kind ?? '') ? value.trimStart() : value}>{control}</Form.Item>;
  });
}

type Values = Record<string, unknown>;
type EditorSpec = { title: string; fields: Field[]; initial: Values; submit: (values: Values, key: string) => Promise<unknown>;
  description?: ReactNode; validate?: (values: Values) => void; afterSuccess?: () => void };
function transform(fields: Field[], values: Values, toForm: boolean): Values {
  const result = { ...values };
  for (const f of fields) {
    const value = result[f.name];
    if (f.kind === 'datetime') result[f.name] = toForm ? localTime(value as string | null) : value ? new Date(`${value}${String(value).length === 16 ? ':00' : ''}+07:00`).toISOString() : null;
    else if (f.kind === 'list' && Array.isArray(value)) result[f.name] = value.map(row => transform(f.fields ?? [], row, toForm));
    else if (!toForm && typeof value === 'string') result[f.name] = value.trim() || null;
  }
  return result;
}
function EditorDialog({ spec, close, saved }: { spec: EditorSpec; close: () => void; saved: () => Promise<void> }) {
  const [form] = Form.useForm();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const last = useRef({ payload: '', key: '' });
  async function submit() {
    if (lock.current) return;
    const input = await form.validateFields().catch(() => null);
    if (!input || lock.current) return;
    lock.current = true;
    setPending(true); setError('');
    try {
      const values = transform(spec.fields, input, false);
      for (const [from, to] of [['effectiveFrom', 'effectiveTo'], ['validFrom', 'validTo'], ['plannedStartAt', 'plannedEndAt'], ['expectedArrivalAt', 'expectedDepartureAt'], ['actualArrivalAt', 'actualDepartureAt'], ['allocatedFrom', 'allocatedTo']]) {
        const allowEqual = ['expectedArrivalAt', 'actualArrivalAt'].includes(from) || (from === 'effectiveFrom' && spec.fields.some(f => f.name === from && f.kind === 'date'));
        if (values[from] && values[to] && (allowEqual ? String(values[to]) < String(values[from]) : String(values[to]) <= String(values[from]))) throw new Error('Mốc kết thúc phải sau mốc bắt đầu.');
      }
      spec.validate?.(values);
      const payload = JSON.stringify(values);
      // A retry of an uncertain request reuses its key; edited payload gets a new key.
      if (last.current.payload !== payload) last.current = { payload, key: createIdempotencyKey() };
      await spec.submit(values, last.current.key);
      spec.afterSuccess?.();
      await saved();
      close();
    } catch (e) { setError(errorText(e)); }
    finally { lock.current = false; setPending(false); }
  }
  return <Modal open title={spec.title} width={760} onCancel={() => { if (!pending) close(); }} closable={!pending} mask={{ closable: !pending }}
    okText="Xác nhận lưu" cancelText="Hủy" confirmLoading={pending} cancelButtonProps={{ disabled: pending }} onOk={() => void submit()}>
    {spec.description}<Form form={form} layout="vertical" initialValues={transform(spec.fields, spec.initial, true)} disabled={pending} onFinish={() => void submit()}>
      <Fields fields={spec.fields} />
    </Form>{error && <Alert role="alert" type="error" showIcon title="Chưa lưu được thay đổi" description={error} />}
  </Modal>;
}
export function useAdminEditor() {
  const [spec, setSpec] = useState<EditorSpec | null>(null);
  const [toast, contextHolder] = message.useMessage();
  const qc = useQueryClient();
  function open<T extends object>(title: string, fields: Field[], initial: T, submit: (values: T, key: string) => Promise<unknown>, extra: { description?: ReactNode; validate?: (values: T) => void; afterSuccess?: () => void } = {}) {
    setSpec({ title, fields, initial: initial as Values, submit: (values, key) => submit(values as T, key),
      ...extra, validate: extra.validate ? values => extra.validate!(values as T) : undefined });
  }
  function decide(title: string, path: string, action: 'approve' | 'publish' | 'cancel', description?: ReactNode, expire = false) {
    open(title, [reasonField], { reason: '' }, (v, key) => admin.decide(path, action, v.reason, key, expire), { description });
  }
  const saved = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['admin'] }),
      qc.invalidateQueries({ predicate: q => ['metro', 'lines', 'stations', 'journeys', 'fares', 'service-status'].includes(String(q.queryKey[0])) }),
    ]);
    void toast.success('Đã lưu thay đổi.');
  };
  return { open, decide, dialog: <>{contextHolder}{spec && <EditorDialog spec={spec} key={spec.title} close={() => setSpec(null)} saved={saved} />}</> };
}
export function VersionActions({ item, path, editor, publishRequiresChecker = false, emergency = false, preview }: {
  item: Pick<Version, 'id' | 'status' | 'createdByUserId'>; path: string; editor: ReturnType<typeof useAdminEditor>; publishRequiresChecker?: boolean; emergency?: boolean; preview?: ReactNode;
}) {
  const actor = useSessionStore(s => s.user?.userId);
  const own = actor === item.createdByUserId && !emergency;
  return <Space wrap>
    <Button size="small" disabled={!['DRAFT', 'PENDING_APPROVAL'].includes(item.status) || own}
      title={own ? 'Cần quản trị viên khác duyệt bản do bạn tạo.' : undefined}
      onClick={() => editor.decide('Duyệt phiên bản', `${path}/${item.id}`, 'approve', 'Kiểm tra nội dung và hiệu lực trước khi duyệt.')}>Duyệt</Button>
    <Button size="small" type="primary" disabled={!(item.status === 'APPROVED' || (emergency && ['DRAFT', 'PENDING_APPROVAL'].includes(item.status))) || (publishRequiresChecker && own)}
      onClick={() => editor.decide('Xác nhận công bố', `${path}/${item.id}`, 'publish', preview ?? 'Sau khi công bố, cấu hình được áp dụng theo khoảng hiệu lực đã chọn.')}>Công bố</Button>
  </Space>;
}
