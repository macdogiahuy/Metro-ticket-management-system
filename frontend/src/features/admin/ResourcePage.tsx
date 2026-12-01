import { useState } from "react";
import {
  Alert,
  Button,
  Descriptions,
  Drawer,
  Empty,
  Input,
  Select,
  Space,
  Spin,
  Table,
  Tooltip,
} from "antd";
import {
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  DatabaseOutlined,
  CheckCircleOutlined,
  EditOutlined,
} from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { adminApi } from "./client";
import { useAuth } from "./auth";
import {
  allocationFields,
  fareEntryFields,
  formatDate,
  initialValues,
  label,
  options,
  validateFareEntry,
  validateValues,
} from "./resources";
import type { Resource } from "./resources";
import type { Entity } from "./types";
import {
  LiveNoticePreview,
  MetaNote,
  NoticePreview,
  PageTitle,
  QueryError,
  Status,
  useReferences,
  WriteDialog,
} from "./components";
import type { WriteDialogProps } from "./components";
import LineStopsEditor from "./LineStopsEditor";

export default function ResourcePage({ resource }: { resource: Resource }) {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string>();
  const [lineId, setLineId] = useState<string>();
  const [serviceDate, setServiceDate] = useState<string>();
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Entity | null>(null);
  const [dialog, setDialog] = useState<Omit<
    WriteDialogProps,
    "onClose"
  > | null>(null);
  const [stopDirection, setStopDirection] = useState<number | null>(null);
  const references = useReferences(
    resource.columns.some((c) => c.type === "reference") ? ["lines"] : [],
  );
  const query = useQuery({
    queryKey: ["admin", resource.path, status, lineId, serviceDate],
    queryFn: ({ signal }) =>
      adminApi.list<Entity[]>(
        resource.path,
        {
          status,
          ...(lineId ? { lineId } : {}),
          ...(serviceDate ? { serviceDate } : {}),
        },
        signal,
      ),
  });
  const canGetDetail = [
    "lines",
    "stations",
    "fares",
    "schedules",
    "trips",
    "notices",
  ].includes(resource.key);
  const detail = useQuery({
    queryKey: ["admin", resource.path, "detail", selected?.id],
    queryFn: ({ signal }) =>
      adminApi.list<Entity>(
        `${resource.path}/${selected!.id}`,
        undefined,
        signal,
      ),
    enabled: !!selected && canGetDetail,
  });
  const detailRefs = useReferences(
    selected
      ? resource.fields.flatMap((f) => (f.reference ? [f.reference] : []))
      : [],
  );
  const current = canGetDetail
    ? detail.data
    : query.data?.find((r) => r.id === selected?.id);
  const rows = (query.data ?? []).filter((row) =>
    Object.entries(row).some(
      ([key, value]) =>
        ["code", "name", "title", "tripCode", "scopeKey"].includes(key) &&
        String(value ?? "")
          .toLocaleLowerCase("vi")
          .includes(search.toLocaleLowerCase("vi")),
    ),
  );
  const fieldsFor = (editing: boolean) =>
    resource.fields.filter((f) => (editing ? !f.createOnly : !f.editOnly));
  const editor = (entity?: Entity) => {
    const fields = fieldsFor(!!entity);
    const initial = initialValues(fields, entity);
    // ASP.NET serializes TimeSpan as [days.]hh:mm:ss; preserve activation on edits.
    if (resource.key === "products" && entity?.latestActivationInterval) {
      const interval = String(entity.latestActivationInterval);
      initial.latestActivationDays = interval.includes(".")
        ? Number(interval.split(".")[0])
        : Math.floor(Number(interval.split(":")[0]) / 24);
    }
    setDialog({
      title: `${entity ? "Chỉnh sửa" : "Thêm"} ${resource.singular}`,
      drawer: true,
      path: `${resource.path}${entity ? `/${entity.id}` : ""}`,
      method: entity ? "put" : "post",
      fields,
      initial,
      description: (
        <>
          <p>{resource.description}</p>
          {resource.key === "products" && (
            <Alert
              type="info"
              showIcon
              title="Vé ngày: 1 ngày · Vé tuần: 7 ngày · Vé tháng: 30 ngày hoặc 1 tháng. Vé lượt không có thời lượng."
            />
          )}
          {resource.key === "trips" && !entity && (
            <Alert
              type="info"
              showIcon
              title="Giờ dừng tại ga được tạo từ cấu hình tuyến và chiều chạy. Có thể kiểm tra trong chi tiết chuyến sau khi lưu."
            />
          )}
          <MetaNote />
        </>
      ),
      validate: (values) => validateValues(resource, values, entity),
      transform: (values) =>
        resource.key === "products" && !entity
          ? { ...values, capacityControlled: false }
          : values,
      children: resource.key === "notices" ? <LiveNoticePreview /> : undefined,
      onSuccess: () => setSelected(null),
    });
  };
  const action = (row: Entity, operation: string) => {
    const title =
      operation === "approve"
        ? "Phê duyệt"
        : operation === "publish"
          ? "Công bố"
          : operation === "expire"
            ? "Kết thúc hiệu lực"
            : "Hủy thông báo";
    setDialog({
      title: `${title} ${resource.singular}`,
      path: `${resource.path}/${row.id}/${operation === "expire" ? "cancel" : operation}`,
      method: "post",
      fields: [],
      danger: ["cancel", "expire"].includes(operation),
      okText: `Xác nhận ${title.toLowerCase()}`,
      onSuccess: () => setSelected(null),
      description: (
        <>
          <p>
            <strong>{row.title ?? row.name ?? row.code}</strong>
            {row.version ? ` · Phiên bản ${row.version}` : ""}
          </p>
          {resource.key === "notices" && <NoticePreview values={row} />}
          <Alert
            showIcon
            type="warning"
            title={
              operation === "publish"
                ? "Cấu hình sẽ được công bố theo khoảng hiệu lực đã thiết lập."
                : "Vui lòng kiểm tra thông tin trước khi xác nhận."
            }
            description="Máy chủ kiểm tra phiên bản, quyền duyệt và các xung đột trước khi lưu."
          />
        </>
      ),
      transform: (values) =>
        resource.key === "notices"
          ? { ...values, expire: operation === "expire" }
          : values,
    });
  };
  const remove = (row: Entity) =>
    setDialog({
      title: `Xóa ${resource.singular}`,
      path: `${resource.path}/${row.id}`,
      method: "delete",
      fields: [],
      danger: true,
      okText: "Xác nhận xóa",
      description: (
        <>
          <p>
            {row.code} · {row.name}
          </p>
          <Alert
            type="warning"
            showIcon
            title="Chỉ xóa cấu hình dự kiến chưa có dữ liệu tham chiếu."
            description="Nếu đã phát sinh tham chiếu, hãy chỉnh trạng thái để tạm ngừng hoặc đóng."
          />
        </>
      ),
      onSuccess: () => setSelected(null),
    });
  const lifecycleButtons = (row: Entity) => {
    const own =
      row.createdByUserId === user?.userId &&
      !(resource.key === "notices" && row.emergencyTemplate);
    return (
      <>
        {["DRAFT", "PENDING_APPROVAL"].includes(row.status) && (
          <Tooltip
            title={own ? "Cần quản trị viên khác phê duyệt." : undefined}
          >
            <Button
              size="small"
              disabled={own}
              onClick={() => action(row, "approve")}
            >
              Duyệt
            </Button>
          </Tooltip>
        )}
        {(row.status === "APPROVED" ||
          (resource.key === "notices" &&
            row.emergencyTemplate &&
            ["DRAFT", "PENDING_APPROVAL"].includes(row.status))) && (
          <Tooltip title={own ? "Người tạo không được tự công bố." : undefined}>
            <Button
              type="primary"
              size="small"
              disabled={own}
              onClick={() => action(row, "publish")}
            >
              Công bố
            </Button>
          </Tooltip>
        )}
      </>
    );
  };
  const renderValue = (value: unknown, type?: string) =>
    type === "datetime"
      ? formatDate(value, true)
      : type === "date"
        ? formatDate(value)
        : type === "boolean"
          ? value
            ? "Có"
            : "Không"
          : type === "reference"
            ? (references.data.lines?.find((r) => r.id === value)?.name ??
              String(value ?? "—"))
            : Array.isArray(value)
              ? value.map(label).join(", ") || "—"
              : label(value);
  return (
    <>
      <PageTitle
        title={resource.title}
        description={resource.description}
        action={
          <Button
            type="primary"
            icon={<PlusOutlined aria-hidden="true" />}
            onClick={() => editor()}
          >
            Thêm {resource.singular}
          </Button>
        }
      />
      <div className="summary-strip">
        <div>
          <DatabaseOutlined />
          <span>
            Bản ghi trong bộ lọc
            <strong>{query.data ? rows.length : "—"}</strong>
          </span>
        </div>
        <div>
          <CheckCircleOutlined />
          <span>
            Hoạt động / đã công bố
            <strong>
              {query.data
                ? rows.filter((r) =>
                    ["ACTIVE", "PUBLISHED", "IN_SERVICE"].includes(r.status),
                  ).length
                : "—"}
            </strong>
          </span>
        </div>
        <div>
          <EditOutlined />
          <span>
            Bản nháp / dự kiến
            <strong>
              {query.data
                ? rows.filter((r) => ["DRAFT", "PLANNED"].includes(r.status))
                    .length
                : "—"}
            </strong>
          </span>
        </div>
      </div>
      <section className="data-panel" aria-label={resource.title}>
        <div className="panel-heading">
          <div>
            <h2>Danh sách {resource.singular}</h2>
            <p>Dữ liệu thuộc đơn vị vận hành của bạn.</p>
          </div>
          <Button
            icon={<ReloadOutlined />}
            loading={query.isFetching}
            onClick={() => void query.refetch()}
          >
            Làm mới
          </Button>
        </div>
        <div className="filter-bar">
          <Input
            aria-label={`Tìm ${resource.singular}`}
            prefix={<SearchOutlined />}
            placeholder="Tìm mã hoặc tên…"
            allowClear
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            aria-label="Lọc trạng thái"
            allowClear
            placeholder="Tất cả trạng thái"
            options={options(resource.statuses)}
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
          />
          {["trips", "schedules"].includes(resource.key) && (
            <Select
              aria-label="Lọc tuyến"
              allowClear
              placeholder="Tất cả tuyến"
              loading={references.loading}
              options={references.data.lines?.map((r) => ({
                value: r.id,
                label: `${r.code} · ${r.name}`,
              }))}
              value={lineId}
              onChange={(value) => {
                setLineId(value);
                setPage(1);
              }}
            />
          )}
          {resource.key === "trips" && (
            <Input
              aria-label="Ngày phục vụ"
              type="date"
              value={serviceDate ?? ""}
              onChange={(e) => {
                setServiceDate(e.target.value || undefined);
                setPage(1);
              }}
            />
          )}
        </div>
        {references.error && (
          <QueryError error={references.error} retry={references.retry} />
        )}
        {query.error ? (
          <QueryError error={query.error} retry={() => void query.refetch()} />
        ) : (
          <Table<Entity>
            rowKey="id"
            dataSource={rows}
            loading={query.isFetching}
            scroll={{ x: 900 }}
            locale={{
              emptyText: <Empty description="Chưa có dữ liệu phù hợp" />,
            }}
            pagination={{
              current: page,
              onChange: setPage,
              defaultPageSize: 10,
              showSizeChanger: true,
              showTotal: (total) => `${total} bản ghi`,
            }}
            columns={[
              ...resource.columns.map((column, index) => ({
                title: column.title,
                key: column.key,
                dataIndex: column.key,
                render: (value: unknown, row: Entity) =>
                  index === 0 ? (
                    <Button
                      type="link"
                      className="record-link"
                      onClick={() => setSelected(row)}
                    >
                      {renderValue(value, column.type)}
                    </Button>
                  ) : (
                    renderValue(value, column.type)
                  ),
              })),
              {
                title: "Trạng thái",
                dataIndex: "status",
                key: "status",
                render: (value) => <Status value={value} />,
              },
              {
                title: "Thao tác",
                key: "actions",
                render: (_, row) => (
                  <Space wrap>
                    <Button size="small" onClick={() => setSelected(row)}>
                      Chi tiết
                    </Button>
                    {resource.editable &&
                      (resource.key !== "notices" ||
                        row.status === "DRAFT") && (
                        <Button size="small" onClick={() => editor(row)}>
                          Sửa
                        </Button>
                      )}
                    {resource.lifecycle && lifecycleButtons(row)}
                  </Space>
                ),
              },
            ]}
          />
        )}
      </section>
      <MetaNote />
      {selected && (
        <Drawer
          title={`Chi tiết ${resource.singular}`}
          open
          size={800}
          onClose={() => setSelected(null)}
        >
          {canGetDetail && detail.isLoading ? (
            <Spin />
          ) : canGetDetail && detail.error ? (
            <QueryError
              error={detail.error}
              retry={() => void detail.refetch()}
            />
          ) : (
            current && (
              <>
                <div className="detail-heading">
                  <div>
                    <h2>
                      {current.title ??
                        current.name ??
                        current.tripCode ??
                        current.code}
                    </h2>
                    <p>
                      {current.code ?? current.tripCode}
                      {current.version ? ` · Phiên bản ${current.version}` : ""}
                    </p>
                  </div>
                  <Status value={current.status} />
                </div>
                <Space wrap className="detail-actions">
                  {resource.editable &&
                    (resource.key !== "notices" ||
                      current.status === "DRAFT") && (
                      <Button onClick={() => editor(current)}>Chỉnh sửa</Button>
                    )}
                  {resource.lifecycle && lifecycleButtons(current)}
                  {["lines", "stations"].includes(resource.key) &&
                    current.status === "PLANNED" && (
                      <Button danger onClick={() => remove(current)}>
                        Xóa {resource.singular}
                      </Button>
                    )}
                  {resource.key === "notices" &&
                    !["CANCELLED", "EXPIRED"].includes(current.status) && (
                      <>
                        <Button
                          danger
                          onClick={() => action(current, "cancel")}
                        >
                          Hủy thông báo
                        </Button>
                        {current.status === "PUBLISHED" && (
                          <Button onClick={() => action(current, "expire")}>
                            Kết thúc hiệu lực
                          </Button>
                        )}
                      </>
                    )}
                </Space>
                {resource.key === "notices" && (
                  <NoticePreview values={current} />
                )}
                {detailRefs.error && (
                  <QueryError
                    error={detailRefs.error}
                    retry={detailRefs.retry}
                  />
                )}
                <Descriptions
                  bordered
                  column={1}
                  size="small"
                  items={resource.fields
                    .filter(
                      (f) => current[f.name] != null && f.name !== "content",
                    )
                    .map((f) => ({
                      key: f.name,
                      label: f.label,
                      children: f.reference
                        ? Array.isArray(current[f.name])
                          ? (current[f.name] as string[])
                              .map(
                                (value) =>
                                  detailRefs.data[f.reference!]?.find(
                                    (r) =>
                                      r[f.referenceValue ?? "id"] === value,
                                  )?.name ?? value,
                              )
                              .join(", ")
                          : (detailRefs.data[f.reference]?.find(
                              (r) =>
                                r[f.referenceValue ?? "id"] === current[f.name],
                            )?.name ?? label(current[f.name]))
                        : renderValue(current[f.name], f.type),
                    }))}
                />
                {resource.key === "lines" && (
                  <>
                    <h3>Thứ tự ga & thời gian chạy</h3>
                    <Space wrap>
                      <Button onClick={() => setStopDirection(0)}>
                        Cấu hình chiều đi
                      </Button>
                      <Button onClick={() => setStopDirection(1)}>
                        Cấu hình chiều về
                      </Button>
                    </Space>
                    <Table
                      className="nested-table"
                      size="small"
                      rowKey={(row) =>
                        row.id ?? `${row.direction}-${row.sequenceNo}`
                      }
                      pagination={false}
                      dataSource={current.stops ?? []}
                      scroll={{ x: 540 }}
                      columns={[
                        {
                          title: "Chiều",
                          dataIndex: "direction",
                          render: (v) => (v === 0 ? "Đi" : "Về"),
                        },
                        { title: "Thứ tự", dataIndex: "sequenceNo" },
                        { title: "Ga", dataIndex: "stationName" },
                        {
                          title: "Khoảng cách (m)",
                          dataIndex: "distanceFromOriginM",
                        },
                        {
                          title: "Thời gian (giây)",
                          dataIndex: "travelTimeSeconds",
                        },
                      ]}
                    />
                  </>
                )}
                {resource.key === "fares" && (
                  <>
                    <h3>Các mức giá (VND)</h3>
                    {current.status === "DRAFT" && (
                      <Button
                        icon={<PlusOutlined aria-hidden="true" />}
                        onClick={() =>
                          setDialog({
                            title: "Thêm mức giá",
                            method: "post",
                            path: `fares/${current.id}/entries`,
                            fields: fareEntryFields,
                            drawer: true,
                            validate: validateFareEntry,
                          })
                        }
                      >
                        Thêm mức giá
                      </Button>
                    )}
                    <FareEntries
                      entity={current}
                      onDelete={(id) =>
                        setDialog({
                          title: "Xóa mức giá khỏi bản nháp",
                          method: "delete",
                          path: `fares/${current.id}/entries/${id}`,
                          fields: [],
                          danger: true,
                          okText: "Xác nhận xóa",
                          description:
                            "Mức giá này sẽ được xóa khỏi phiên bản nháp.",
                        })
                      }
                    />
                  </>
                )}
                {resource.key === "trips" && (
                  <>
                    <h3>Phân công đoàn tàu</h3>
                    <p>
                      {current.activeAllocation
                        ? `${current.activeAllocation.trainsetCode} · ${formatDate(current.activeAllocation.allocatedFrom, true)} – ${formatDate(current.activeAllocation.allocatedTo, true)}`
                        : "Chưa phân công đoàn tàu."}
                    </p>
                    {!["COMPLETED", "CANCELLED"].includes(current.status) && (
                      <Button
                        onClick={() =>
                          setDialog({
                            title: "Phân công đoàn tàu",
                            method: "post",
                            path: `trips/${current.id}/allocations`,
                            fields: allocationFields,
                            validate: (values) =>
                              validateValues(resource, values),
                          })
                        }
                      >
                        Gán / thay đoàn tàu
                      </Button>
                    )}
                    <h3>Giờ dừng tại ga</h3>
                    <Table
                      size="small"
                      rowKey="id"
                      scroll={{ x: 560 }}
                      pagination={false}
                      dataSource={current.stopTimes ?? []}
                      columns={[
                        { title: "Thứ tự", dataIndex: "sequenceNo" },
                        { title: "Ga", dataIndex: "stationName" },
                        {
                          title: "Đến dự kiến",
                          dataIndex: "plannedArrivalAt",
                          render: (v) => formatDate(v, true),
                        },
                        {
                          title: "Đi dự kiến",
                          dataIndex: "plannedDepartureAt",
                          render: (v) => formatDate(v, true),
                        },
                        { title: "Dừng (giây)", dataIndex: "dwellSeconds" },
                      ]}
                    />
                  </>
                )}
                {current.createdByUserId && (
                  <div className="audit-meta">
                    <p>Người tạo: {current.createdByUserId}</p>
                    <p>Cập nhật: {formatDate(current.updatedAt, true)}</p>
                    {!!current.decisionReason && (
                      <p>Lý do quyết định: {String(current.decisionReason)}</p>
                    )}
                  </div>
                )}
              </>
            )
          )}
        </Drawer>
      )}
      {dialog && <WriteDialog {...dialog} onClose={() => setDialog(null)} />}
      {current && stopDirection !== null && (
        <LineStopsEditor
          line={current}
          direction={stopDirection}
          onClose={() => setStopDirection(null)}
        />
      )}
    </>
  );
}

function FareEntries({
  entity,
  onDelete,
}: {
  entity: Entity;
  onDelete: (id: string) => void;
}) {
  const refs = useReferences(["products", "stations", "lines"]);
  const reference = (name: string, id: unknown) =>
    refs.data[name]?.find((r) => r.id === id)?.name ??
    (id ? String(id) : "Tất cả");
  return (
    <>
      {refs.error && <QueryError error={refs.error} retry={refs.retry} />}
      <Table
        size="small"
        className="nested-table"
        rowKey="id"
        pagination={false}
        scroll={{ x: 720 }}
        dataSource={entity.entries ?? []}
        columns={[
          {
            title: "Loại vé",
            dataIndex: "ticketProductId",
            render: (v) => reference("products", v),
          },
          {
            title: "Tuyến",
            dataIndex: "lineId",
            render: (v) => reference("lines", v),
          },
          {
            title: "Ga đi",
            dataIndex: "originStationId",
            render: (v) => reference("stations", v),
          },
          {
            title: "Ga đến",
            dataIndex: "destinationStationId",
            render: (v) => reference("stations", v),
          },
          { title: "Kênh", dataIndex: "paymentChannel", render: label },
          { title: "Nhóm", dataIndex: "eligibilityGroup", render: label },
          {
            title: "Giá (VND)",
            dataIndex: "amountMinor",
            render: (v) => Number(v).toLocaleString("vi-VN"),
          },
          {
            title: "Bán",
            dataIndex: "sellable",
            render: (v) => (v ? "Có" : "Không"),
          },
          ...(entity.status === "DRAFT"
            ? [
                {
                  title: "",
                  key: "actions",
                  render: (_: unknown, row: { id: string }) => (
                    <Button
                      danger
                      size="small"
                      onClick={() => onDelete(row.id)}
                    >
                      Xóa
                    </Button>
                  ),
                },
              ]
            : []),
        ]}
      />
    </>
  );
}
