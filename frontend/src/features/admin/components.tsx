import { useState, useRef } from "react";
import {
  Alert,
  App,
  Button,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
} from "antd";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { adminApi, errorMessage, submissionKey } from "./client";
import {
  initialValues,
  label,
  prepareValues,
  reasonField,
  referencePaths,
} from "./resources";
import type { Entity, Values } from "./types";
import type { Field } from "./resources";

export function Status({ value }: { value: string }) {
  const color = ["ACTIVE", "PUBLISHED", "COMPLETED", "OPEN"].includes(value)
    ? "green"
    : ["LOCKED", "CANCELLED", "DISRUPTED", "CLOSED"].includes(value)
      ? "red"
      : ["DRAFT", "PLANNED", "SUPERSEDED", "RETIRED", "EXPIRED"].includes(value)
        ? "default"
        : "gold";
  return <Tag color={color}>{label(value)}</Tag>;
}
export function QueryError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <Alert
      type="error"
      showIcon
      title="Không tải được dữ liệu"
      description={errorMessage(error)}
      action={<Button onClick={retry}>Thử lại</Button>}
    />
  );
}
export function PageTitle({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-title">
      <div>
        <p className="eyebrow">KHÔNG GIAN QUẢN TRỊ</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}
export function useReferences(names: string[], enabled = true) {
  const paths = [...new Set(names)];
  const results = useQueries({
    queries: paths.map((name) => ({
      queryKey: ["admin", referencePaths[name], "reference"],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        adminApi.list<Entity[]>(referencePaths[name], undefined, signal),
      enabled,
      staleTime: 60000,
    })),
  });
  const data = Object.fromEntries(
    paths.map((name, index) => [name, results[index].data ?? []]),
  ) as Record<string, Entity[]>;
  return {
    data,
    loading: results.some((r) => r.isLoading),
    error: results.find((r) => r.isError)?.error,
    retry: () => {
      results.forEach((r) => void r.refetch());
    },
  };
}
export function FieldInputs({
  fields,
  references,
  loading,
}: {
  fields: Field[];
  references: Record<string, Entity[]>;
  loading?: boolean;
}) {
  return (
    <>
      {fields.map((f) => {
        const choices = f.reference
          ? (references[f.reference] ?? []).map((row) => ({
              value: String(row[f.referenceValue ?? "id"]),
              label: `${row.code ?? row.tripCode ?? ""}${row.name || row.title ? ` · ${row.name ?? row.title}` : ""}${row.version ? ` · v${row.version}` : ""}`,
            }))
          : f.options;
        const control =
          f.type === "boolean" ? (
            <Switch />
          ) : f.type === "number" ? (
            <InputNumber
              min={f.min}
              max={f.max}
              precision={f.precision}
              style={{ width: "100%" }}
            />
          ) : ["select", "multi", "tags"].includes(f.type ?? "") ? (
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              loading={!!f.reference && loading}
              options={choices}
              mode={
                f.type === "tags"
                  ? "tags"
                  : f.type === "multi"
                    ? "multiple"
                    : undefined
              }
              placeholder={`Chọn ${f.label.toLowerCase()}`}
            />
          ) : f.type === "textarea" ? (
            <Input.TextArea
              rows={f.name === "content" ? 7 : 3}
              maxLength={f.maxLength}
              showCount
            />
          ) : (
            <Input
              type={
                f.type === "datetime"
                  ? "datetime-local"
                  : f.type === "date"
                    ? "date"
                    : "text"
              }
              step={f.type === "datetime" ? 1 : undefined}
              maxLength={f.maxLength}
            />
          );
        return (
          <Form.Item
            key={f.name}
            name={f.name}
            label={f.label}
            valuePropName={f.type === "boolean" ? "checked" : "value"}
            extra={f.help}
            rules={[
              {
                required: f.required,
                message: `Vui lòng nhập ${f.label.toLowerCase()}.`,
                ...(f.type === "multi"
                  ? { type: "array" as const, min: f.required ? 1 : 0 }
                  : f.type === "text" || f.type === "textarea" || !f.type
                    ? { whitespace: true }
                    : {}),
              },
              ...(f.maxLength
                ? [
                    {
                      max: f.maxLength,
                      message: `Tối đa ${f.maxLength} ký tự.`,
                    },
                  ]
                : []),
              ...(f.name.endsWith("Id") && !f.reference
                ? [
                    {
                      pattern:
                        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
                      message: "Mã phải là UUID hợp lệ.",
                    },
                  ]
                : []),
            ]}
          >
            {control}
          </Form.Item>
        );
      })}
    </>
  );
}

export type WriteDialogProps = {
  title: string;
  fields: Field[];
  initial?: Values;
  method: "post" | "put" | "delete";
  path: string;
  description?: React.ReactNode;
  danger?: boolean;
  okText?: string;
  drawer?: boolean;
  transform?: (values: Values, raw: Values) => Values;
  validate?: (values: Values, raw: Values) => string | null;
  children?: React.ReactNode;
  onClose: () => void;
  onSuccess?: () => void;
};
export function WriteDialog({
  title,
  fields: baseFields,
  initial,
  method,
  path,
  description,
  danger,
  okText = "Lưu thay đổi",
  drawer,
  transform,
  validate,
  children,
  onClose,
  onSuccess,
}: WriteDialogProps) {
  const fields = [...baseFields, reasonField];
  const references = useReferences(
    fields.flatMap((f) => (f.reference ? [f.reference] : [])),
  );
  const [form] = Form.useForm();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [key] = useState(submissionKey);
  const cache = useQueryClient();
  const { message, modal } = App.useApp();
  const close = () => {
    if (busy) return;
    if (form.isFieldsTouched())
      modal.confirm({
        title: "Bỏ thay đổi chưa lưu?",
        content: "Những thay đổi trong biểu mẫu sẽ không được lưu.",
        okText: "Bỏ thay đổi",
        cancelText: "Tiếp tục chỉnh sửa",
        onOk: onClose,
      });
    else onClose();
  };
  const submit = async (raw: Values) => {
    if (locked.current) return;
    setError("");
    const values = prepareValues(fields, raw);
    const invalid = validate?.(values, raw);
    if (invalid) {
      setError(invalid);
      return;
    }
    const data = transform ? transform(values, raw) : values;
    locked.current = true;
    setBusy(true);
    try {
      await adminApi.write(method, path, data, key({ method, path, data }));
      void cache.invalidateQueries({ queryKey: ["admin"] });
      message.success("Đã lưu thay đổi thành công.");
      onSuccess?.();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };
  const content = (
    <>
      {description && <div className="dialog-description">{description}</div>}
      {references.error && (
        <QueryError error={references.error} retry={references.retry} />
      )}
      {error && (
        <Alert
          className="form-error"
          role="alert"
          type="error"
          showIcon
          title={error}
        />
      )}
      <Form
        form={form}
        layout="vertical"
        onFinish={submit}
        initialValues={{ ...initialValues(fields), ...initial }}
        disabled={busy}
        requiredMark="optional"
        scrollToFirstError
      >
        <FieldInputs
          fields={baseFields}
          references={references.data}
          loading={references.loading}
        />
        {children}
        <FieldInputs fields={[reasonField]} references={{}} />
        <div className="form-actions">
          <Button onClick={close} disabled={busy}>
            Hủy
          </Button>
          <Button
            type="primary"
            danger={danger}
            htmlType="submit"
            loading={busy}
            disabled={!!references.error || references.loading}
          >
            {okText}
          </Button>
        </div>
      </Form>
    </>
  );
  return drawer ? (
    <Drawer
      title={title}
      open
      onClose={close}
      size={600}
      mask={{ closable: false }}
      keyboard={!busy}
      closable={!busy}
    >
      {content}
    </Drawer>
  ) : (
    <Modal
      title={title}
      open
      onCancel={close}
      footer={null}
      mask={{ closable: false }}
      keyboard={!busy}
      closable={!busy}
      width={620}
    >
      {content}
    </Modal>
  );
}

export function NoticePreview({ values }: { values: Values }) {
  return (
    <article className="notice-preview">
      <div className="preview-label">XEM TRƯỚC THÔNG BÁO</div>
      <Tag>{label(values.audience)}</Tag>
      <Typography.Title level={4}>
        {String(values.title ?? "Tiêu đề thông báo")}
      </Typography.Title>
      <p>{String(values.content ?? "Nội dung thông báo")}</p>
    </article>
  );
}
export function LiveNoticePreview() {
  const values = Form.useWatch([], { preserve: true });
  return <NoticePreview values={values ?? {}} />;
}
export function MetaNote() {
  return (
    <Space className="meta-note">
      Thời gian hiển thị theo Việt Nam (UTC+7). Thao tác được ghi nhật ký.
    </Space>
  );
}
