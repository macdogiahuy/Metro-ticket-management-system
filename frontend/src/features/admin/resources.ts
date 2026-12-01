import type { Entity, Values } from "./types";

export const labels: Record<string, string> = {
  ACTIVE: "Hoạt động",
  LOCKED: "Đã khóa",
  PENDING: "Chờ xác minh",
  PENDING_APPROVAL: "Chờ phê duyệt",
  DISABLED: "Vô hiệu hóa",
  CLOSED: "Đã đóng",
  PLANNED: "Dự kiến",
  SUSPENDED: "Tạm ngừng",
  DRAFT: "Bản nháp",
  APPROVED: "Đã duyệt",
  PUBLISHED: "Đã công bố",
  SUPERSEDED: "Đã thay thế",
  EXPIRED: "Hết hiệu lực",
  CANCELLED: "Đã hủy",
  RETIRED: "Ngừng phát hành",
  READY: "Sẵn sàng",
  IN_SERVICE: "Đang chạy",
  COMPLETED: "Hoàn tất",
  DELAYED: "Chậm chuyến",
  DISRUPTED: "Gián đoạn",
  Passenger: "Hành khách",
  StationStaff: "Nhân viên soát vé",
  Admin: "Quản trị viên",
  AT_GRADE: "Mặt đất",
  ELEVATED: "Trên cao",
  UNDERGROUND: "Ngầm",
  INTERCHANGE: "Trung chuyển",
  SINGLE_TRIP: "Vé lượt",
  DAY: "Vé ngày",
  WEEK: "Vé tuần",
  MONTH: "Vé tháng",
  SINGLE_JOURNEY: "Một hành trình",
  NEXT_LOCAL_MIDNIGHT: "Đến nửa đêm (UTC+7)",
  ELAPSED_DURATION: "Theo thời lượng",
  WEEKDAY: "Ngày thường",
  WEEKEND: "Cuối tuần",
  HOLIDAY: "Ngày lễ",
  EVENT: "Sự kiện",
  DISRUPTION: "Gián đoạn",
  PUBLIC: "Công khai",
  INTERNAL: "Nội bộ",
  OPEN: "Đang nhận khách",
  PAUSED: "Tạm dừng nhận khách",
  ORDINARY: "Thông thường",
  STUDENT: "Sinh viên",
  ELDERLY: "Người cao tuổi",
  CHILD_UNDER_6: "Trẻ dưới 6 tuổi",
  ANY: "Mọi kênh",
  NON_CASH: "Không tiền mặt",
  CASH: "Tiền mặt",
  FREE: "Miễn phí",
  PERCENT: "Phần trăm",
  FIXED_AMOUNT: "Số tiền cố định",
  SUPPORT_CASE: "Hỗ trợ hành khách",
  ELIGIBILITY_REVIEW: "Xét duyệt ưu đãi",
  ACCOUNT_MAINTENANCE: "Bảo trì tài khoản",
};
export const label = (value: unknown) =>
  value == null || value === ""
    ? "—"
    : (labels[String(value)] ?? String(value));
export type Option = { value: string | number; label: string };
export const options = (values: string[]): Option[] =>
  values.map((value) => ({ value, label: label(value) }));
export type Field = {
  name: string;
  label: string;
  type?:
    | "text"
    | "number"
    | "date"
    | "datetime"
    | "textarea"
    | "select"
    | "multi"
    | "tags"
    | "boolean";
  required?: boolean;
  options?: Option[];
  reference?: string;
  referenceValue?: string;
  min?: number;
  max?: number;
  precision?: number;
  maxLength?: number;
  createOnly?: boolean;
  editOnly?: boolean;
  default?: unknown;
  help?: string;
};
export type Resource = {
  key: string;
  title: string;
  singular: string;
  path: string;
  description: string;
  fields: Field[];
  columns: {
    key: string;
    title: string;
    type?: "date" | "datetime" | "reference" | "boolean";
  }[];
  statuses: string[];
  editable?: boolean;
  lifecycle?: boolean;
};
const text = (
  name: string,
  title: string,
  extra: Partial<Field> = {},
): Field => ({ name, label: title, required: true, maxLength: 200, ...extra });
const select = (
  name: string,
  title: string,
  values: string[],
  extra: Partial<Field> = {},
): Field => ({
  name,
  label: title,
  type: "select",
  required: true,
  options: options(values),
  ...extra,
});
const ref = (
  name: string,
  title: string,
  reference: string,
  required = true,
): Field => ({ name, label: title, type: "select", reference, required });
const num = (
  name: string,
  title: string,
  extra: Partial<Field> = {},
): Field => ({
  name,
  label: title,
  type: "number",
  required: true,
  min: 0,
  precision: 0,
  ...extra,
});
const code = text("code", "Mã", { createOnly: true, maxLength: 50 });
const name = text("name", "Tên");
const masterStatuses = ["PLANNED", "ACTIVE", "SUSPENDED", "CLOSED"];
const lifecycleStatuses = [
  "DRAFT",
  "APPROVED",
  "PUBLISHED",
  "SUPERSEDED",
  "EXPIRED",
  "CANCELLED",
];
const effective: Field[] = [
  text("effectiveFrom", "Bắt đầu hiệu lực", { type: "datetime" }),
  text("effectiveTo", "Kết thúc hiệu lực", {
    type: "datetime",
    required: false,
  }),
];
const column = (
  key: string,
  title: string,
  type?: "date" | "datetime" | "reference" | "boolean",
) => ({ key, title, type });
export const resources: Record<string, Resource> = {
  lines: {
    key: "lines",
    title: "Tuyến metro",
    singular: "tuyến",
    path: "lines",
    description: "Quản lý tuyến và cấu hình thứ tự ga theo từng chiều.",
    editable: true,
    statuses: masterStatuses,
    fields: [
      code,
      name,
      select("status", "Trạng thái", masterStatuses, { default: "PLANNED" }),
      text("openedOn", "Ngày khai trương", { type: "date", required: false }),
    ],
    columns: [
      column("code", "Mã tuyến"),
      column("name", "Tên tuyến"),
      column("openedOn", "Khai trương", "date"),
    ],
  },
  stations: {
    key: "stations",
    title: "Nhà ga",
    singular: "ga",
    path: "stations",
    description: "Thông tin nhà ga, tọa độ và thời gian trung chuyển.",
    editable: true,
    statuses: masterStatuses,
    fields: [
      code,
      name,
      select(
        "stationType",
        "Loại ga",
        ["AT_GRADE", "ELEVATED", "UNDERGROUND", "INTERCHANGE"],
        { default: "ELEVATED" },
      ),
      select("status", "Trạng thái", masterStatuses, { default: "PLANNED" }),
      num("minTransferSeconds", "Thời gian trung chuyển (giây)", {
        default: 120,
      }),
      num("latitude", "Vĩ độ", {
        required: false,
        min: -90,
        max: 90,
        precision: 6,
      }),
      num("longitude", "Kinh độ", {
        required: false,
        min: -180,
        max: 180,
        precision: 6,
      }),
    ],
    columns: [
      column("code", "Mã ga"),
      column("name", "Tên ga"),
      column("stationType", "Loại ga"),
      column("minTransferSeconds", "Trung chuyển (giây)"),
    ],
  },
  products: {
    key: "products",
    title: "Loại vé",
    singular: "loại vé",
    path: "products",
    description:
      "Vé lượt, ngày, tuần và tháng. Giữ nguyên thông tin vé đã bán.",
    editable: true,
    statuses: ["DRAFT", "ACTIVE", "SUSPENDED", "RETIRED"],
    fields: [
      code,
      name,
      select(
        "productType",
        "Loại sản phẩm",
        ["SINGLE_TRIP", "DAY", "WEEK", "MONTH"],
        { createOnly: true, default: "SINGLE_TRIP" },
      ),
      num("durationValue", "Thời lượng", { required: false, min: 1 }),
      select("durationUnit", "Đơn vị thời lượng", ["DAY", "MONTH"], {
        required: false,
        options: [
          { value: "DAY", label: "Ngày" },
          { value: "MONTH", label: "Tháng" },
        ],
      }),
      select(
        "expiryRule",
        "Quy tắc hết hạn",
        ["SINGLE_JOURNEY", "NEXT_LOCAL_MIDNIGHT", "ELAPSED_DURATION"],
        { default: "SINGLE_JOURNEY" },
      ),
      num("latestActivationDays", "Số ngày tối đa để kích hoạt", {
        required: false,
        min: 1,
        max: 365,
      }),
      {
        name: "requiresNamedHolder",
        label: "Yêu cầu định danh người đi",
        type: "boolean",
        default: true,
      },
      select(
        "status",
        "Trạng thái",
        ["DRAFT", "ACTIVE", "SUSPENDED", "RETIRED"],
        { default: "DRAFT" },
      ),
    ],
    columns: [
      column("code", "Mã vé"),
      column("name", "Tên loại vé"),
      column("productType", "Loại"),
      column("expiryRule", "Quy tắc hết hạn"),
    ],
  },
  fares: {
    key: "fares",
    title: "Bảng giá",
    singular: "phiên bản giá",
    path: "fares",
    description:
      "Soạn bảng giá, thêm các mức giá, duyệt và công bố theo hiệu lực.",
    statuses: lifecycleStatuses,
    lifecycle: true,
    fields: [
      code,
      text("scopeKey", "Phạm vi bảng giá", {
        maxLength: 100,
        help: "Dùng cùng mã phạm vi cho các phiên bản kế tiếp.",
      }),
      ...effective,
    ],
    columns: [
      column("code", "Mã bảng giá"),
      column("version", "Phiên bản"),
      column("scopeKey", "Phạm vi"),
      column("effectiveFrom", "Hiệu lực từ", "datetime"),
      column("effectiveTo", "Hiệu lực đến", "datetime"),
    ],
  },
  policies: {
    key: "policies",
    title: "Chính sách ưu đãi",
    singular: "chính sách",
    path: "eligibility-policies",
    description: "Quản lý phiên bản ưu đãi dành cho từng nhóm hành khách.",
    statuses: lifecycleStatuses,
    lifecycle: true,
    fields: [
      code,
      select("beneficiaryGroup", "Nhóm hành khách", [
        "STUDENT",
        "ELDERLY",
        "CHILD_UNDER_6",
      ]),
      select("discountType", "Hình thức ưu đãi", [
        "FREE",
        "PERCENT",
        "FIXED_AMOUNT",
      ]),
      num("discountValue", "Giá trị ưu đãi", { default: 0 }),
      {
        name: "eligibleProductCodes",
        label: "Loại vé áp dụng",
        type: "multi",
        reference: "products",
        referenceValue: "code",
      },
      {
        name: "requiredEvidenceTypes",
        label: "Loại giấy tờ yêu cầu",
        type: "tags",
        help: "Nhập mã loại giấy tờ, nhấn Enter để thêm.",
      },
      ...effective,
    ],
    columns: [
      column("code", "Mã chính sách"),
      column("version", "Phiên bản"),
      column("beneficiaryGroup", "Nhóm áp dụng"),
      column("discountType", "Ưu đãi"),
      column("discountValue", "Giá trị"),
      column("effectiveFrom", "Hiệu lực từ", "datetime"),
    ],
  },
  calendars: {
    key: "calendars",
    title: "Lịch dịch vụ",
    singular: "lịch dịch vụ",
    path: "schedules/calendars",
    description: "Thiết lập ngày hoạt động, phạm vi ngày và mức ưu tiên.",
    statuses: ["DRAFT", "PUBLISHED", "SUPERSEDED", "EXPIRED", "CANCELLED"],
    fields: [
      code,
      name,
      select("dayType", "Loại ngày", [
        "WEEKDAY",
        "WEEKEND",
        "HOLIDAY",
        "EVENT",
        "DISRUPTION",
      ]),
      {
        name: "daysOfWeek",
        label: "Ngày trong tuần",
        type: "multi",
        required: true,
        options: [1, 2, 3, 4, 5, 6, 7].map((value) => ({
          value,
          label: value === 7 ? "Chủ nhật" : `Thứ ${value + 1}`,
        })),
      },
      text("effectiveFrom", "Từ ngày", { type: "date" }),
      text("effectiveTo", "Đến ngày", { type: "date", required: false }),
      num("priority", "Độ ưu tiên", { default: 0, min: -32768, max: 32767 }),
      select(
        "status",
        "Trạng thái",
        ["DRAFT", "PUBLISHED", "SUPERSEDED", "EXPIRED", "CANCELLED"],
        { default: "DRAFT" },
      ),
    ],
    columns: [
      column("code", "Mã lịch"),
      column("name", "Tên lịch"),
      column("dayType", "Loại ngày"),
      column("effectiveFrom", "Từ ngày", "date"),
      column("effectiveTo", "Đến ngày", "date"),
    ],
  },
  schedules: {
    key: "schedules",
    title: "Lịch chạy tàu",
    singular: "phiên bản lịch",
    path: "schedules",
    description:
      "Phiên bản lịch theo tuyến và lịch dịch vụ. Kiểm soát hiệu lực trước công bố.",
    statuses: lifecycleStatuses,
    lifecycle: true,
    fields: [
      code,
      ref("lineId", "Tuyến metro", "lines"),
      ref("serviceCalendarId", "Lịch dịch vụ", "calendars"),
      ...effective,
    ],
    columns: [
      column("code", "Mã lịch"),
      column("version", "Phiên bản"),
      column("lineId", "Tuyến", "reference"),
      column("effectiveFrom", "Hiệu lực từ", "datetime"),
      column("effectiveTo", "Hiệu lực đến", "datetime"),
    ],
  },
  trips: {
    key: "trips",
    title: "Chuyến tàu",
    singular: "chuyến tàu",
    path: "trips",
    description:
      "Quản lý chuyến, ga nhận khách, giờ thực tế và phân công đoàn tàu.",
    editable: true,
    statuses: [
      "PLANNED",
      "READY",
      "IN_SERVICE",
      "COMPLETED",
      "DELAYED",
      "CANCELLED",
      "DISRUPTED",
    ],
    fields: [
      text("tripCode", "Mã chuyến", { createOnly: true, maxLength: 50 }),
      {
        ...ref("scheduleVersionId", "Phiên bản lịch", "schedules"),
        createOnly: true,
      },
      { ...ref("lineId", "Tuyến metro", "lines"), createOnly: true },
      text("serviceDate", "Ngày phục vụ", { type: "date", createOnly: true }),
      {
        name: "direction",
        label: "Chiều chạy",
        type: "select",
        required: true,
        createOnly: true,
        default: 0,
        options: [
          { value: 0, label: "Chiều đi" },
          { value: 1, label: "Chiều về" },
        ],
      },
      text("plannedStartAt", "Khởi hành dự kiến", {
        type: "datetime",
        createOnly: true,
      }),
      text("plannedEndAt", "Kết thúc dự kiến", {
        type: "datetime",
        createOnly: true,
      }),
      {
        ...ref("trainsetId", "Đoàn tàu", "trainsets", false),
        createOnly: true,
      },
      { ...ref("loadProfileId", "Hồ sơ tải trọng", "loadProfiles", false) },
      select(
        "status",
        "Trạng thái",
        [
          "PLANNED",
          "READY",
          "IN_SERVICE",
          "COMPLETED",
          "DELAYED",
          "CANCELLED",
          "DISRUPTED",
        ],
        { editOnly: true },
      ),
      {
        ...ref("boardingStationId", "Ga nhận khách", "stations", false),
        editOnly: true,
      },
      select("boardingStatus", "Nhận khách", ["OPEN", "PAUSED", "CLOSED"], {
        editOnly: true,
      }),
      text("cancellationReason", "Lý do hủy chuyến", {
        required: false,
        editOnly: true,
        type: "textarea",
      }),
      text("actualArrivalAt", "Đến ga thực tế", {
        type: "datetime",
        required: false,
        editOnly: true,
      }),
      text("actualDepartureAt", "Rời ga thực tế", {
        type: "datetime",
        required: false,
        editOnly: true,
      }),
    ],
    columns: [
      column("tripCode", "Mã chuyến"),
      column("lineId", "Tuyến", "reference"),
      column("serviceDate", "Ngày phục vụ", "date"),
      column("plannedStartAt", "Khởi hành", "datetime"),
      column("boardingStatus", "Nhận khách"),
    ],
  },
  notices: {
    key: "notices",
    title: "Thông báo dịch vụ",
    singular: "thông báo",
    path: "notices",
    description:
      "Soạn nội dung, xem trước và công bố thông tin tới đúng đối tượng.",
    editable: true,
    lifecycle: true,
    statuses: lifecycleStatuses,
    fields: [
      code,
      text("title", "Tiêu đề", { maxLength: 200 }),
      text("content", "Nội dung", { type: "textarea", maxLength: 10000 }),
      select("audience", "Đối tượng", ["PUBLIC", "INTERNAL"], {
        default: "PUBLIC",
      }),
      text("incidentId", "Mã sự cố liên quan (UUID)", {
        required: false,
        maxLength: 36,
      }),
      {
        name: "emergencyTemplate",
        label: "Mẫu thông báo khẩn cấp",
        type: "boolean",
        default: false,
        help: "Ngoại lệ tự duyệt chỉ áp dụng cho mẫu khẩn cấp theo backend.",
      },
      text("validFrom", "Bắt đầu hiển thị", { type: "datetime" }),
      text("validTo", "Kết thúc hiển thị", {
        type: "datetime",
        required: false,
      }),
    ],
    columns: [
      column("code", "Mã"),
      column("title", "Tiêu đề"),
      column("audience", "Đối tượng"),
      column("validFrom", "Bắt đầu", "datetime"),
      column("isCurrentlyEffective", "Đang có hiệu lực", "boolean"),
    ],
  },
};
export const referencePaths: Record<string, string> = {
  lines: "lines",
  stations: "stations",
  products: "products",
  calendars: "schedules/calendars",
  schedules: "schedules",
  trainsets: "trip-load/trainsets",
  loadProfiles: "trip-load/profiles",
};
export const fareEntryFields: Field[] = [
  ref("ticketProductId", "Loại vé", "products"),
  ref("lineId", "Tuyến (bỏ trống: tất cả)", "lines", false),
  ref("originStationId", "Ga đi", "stations", false),
  ref("destinationStationId", "Ga đến", "stations", false),
  select("paymentChannel", "Kênh thanh toán", ["ANY", "NON_CASH", "CASH"], {
    default: "ANY",
  }),
  select(
    "eligibilityGroup",
    "Nhóm hành khách",
    ["ORDINARY", "STUDENT", "ELDERLY", "CHILD_UNDER_6"],
    { default: "ORDINARY" },
  ),
  num("amountMinor", "Giá vé (VND)", { max: 50000000 }),
  { name: "sellable", label: "Cho phép bán", type: "boolean", default: true },
];
export const allocationFields: Field[] = [
  ref("trainsetId", "Đoàn tàu", "trainsets"),
  text("allocatedFrom", "Bắt đầu phân công", {
    type: "datetime",
    required: false,
  }),
  text("allocatedTo", "Kết thúc phân công", {
    type: "datetime",
    required: false,
  }),
  ref("loadProfileId", "Hồ sơ tải trọng", "loadProfiles", false),
];
export const reasonField: Field = {
  name: "reason",
  label: "Lý do thao tác",
  type: "textarea",
  required: true,
  maxLength: 1000,
  help: "Lý do được ghi vào nhật ký quản trị.",
};

export function dateInput(value: unknown) {
  if (!value) return undefined;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime())
    ? undefined
    : new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Asia/Ho_Chi_Minh",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      })
        .format(date)
        .replace(" ", "T");
}
export function formatDate(value: unknown, time = false) {
  if (!value) return "—";
  const date = new Date(String(value));
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
        dateStyle: "short",
        ...(time ? { timeStyle: "short" } : {}),
      }).format(date);
}
export function initialValues(fields: Field[], entity?: Entity): Values {
  return Object.fromEntries(
    fields.map((f) => {
      const value = entity?.[f.name] ?? f.default;
      return [f.name, f.type === "datetime" ? dateInput(value) : value];
    }),
  );
}
export function prepareValues(fields: Field[], values: Values): Values {
  return Object.fromEntries(
    fields.map((f) => {
      const value = values[f.name];
      return [
        f.name,
        f.type === "boolean"
          ? !!value
          : value === "" || value === undefined
            ? f.type === "multi" || f.type === "tags"
              ? []
              : null
            : f.type === "datetime"
              ? new Date(`${value}+07:00`).toISOString()
              : typeof value === "string"
                ? value.trim()
                : value,
      ];
    }),
  );
}
export function validateValues(
  resource: Resource,
  values: Values,
  entity?: Entity,
): string | null {
  for (const [from, to] of [
    ["effectiveFrom", "effectiveTo"],
    ["validFrom", "validTo"],
    ["plannedStartAt", "plannedEndAt"],
    ["actualArrivalAt", "actualDepartureAt"],
    ["allocatedFrom", "allocatedTo"],
  ]) {
    if (values[from] && values[to] && String(values[to]) < String(values[from]))
      return "Thời điểm kết thúc phải sau thời điểm bắt đầu.";
    if (
      resource.key !== "calendars" &&
      from !== "actualArrivalAt" &&
      values[from] &&
      values[to] &&
      values[from] === values[to]
    )
      return "Khoảng thời gian phải có độ dài lớn hơn 0.";
  }
  if (resource.key === "products") {
    const type = entity?.productType ?? values.productType;
    const duration = values.durationValue;
    const unit = values.durationUnit;
    if (type === "SINGLE_TRIP") {
      if (
        duration != null ||
        unit != null ||
        values.expiryRule !== "SINGLE_JOURNEY"
      )
        return "Vé lượt dùng quy tắc một hành trình và không có thời lượng.";
    } else {
      if (!(
        (type === "DAY" && duration === 1 && unit === "DAY") ||
        (type === "WEEK" && duration === 7 && unit === "DAY") ||
        (type === "MONTH" &&
          ((duration === 30 && unit === "DAY") ||
            (duration === 1 && unit === "MONTH")))
      ))
        return "Thời lượng hợp lệ: ngày = 1 ngày; tuần = 7 ngày; tháng = 30 ngày hoặc 1 tháng.";
      if (values.expiryRule === "SINGLE_JOURNEY")
        return "Vé định kỳ cần quy tắc hết hạn theo thời lượng hoặc nửa đêm.";
    }
  }
  if (
    resource.key === "policies" &&
    values.discountType === "PERCENT" &&
    Number(values.discountValue) > 100
  )
    return "Mức giảm phần trăm không được vượt 100%.";
  if (
    resource.key === "trips" &&
    values.status === "CANCELLED" &&
    !values.cancellationReason
  )
    return "Vui lòng nhập lý do hủy chuyến.";
  return null;
}

export function validateFareEntry(values: Values): string | null {
  if (!!values.originStationId !== !!values.destinationStationId)
    return "Chọn cả ga đi và ga đến, hoặc để trống cả hai.";
  if (
    values.originStationId &&
    values.originStationId === values.destinationStationId
  )
    return "Ga đi và ga đến phải khác nhau.";
  const amount = Number(values.amountMinor);
  if (
    !(values.eligibilityGroup === "CHILD_UNDER_6" && amount === 0) &&
    (amount < 1000 || amount > 50000000)
  )
    return "Giá vé trả phí phải từ 1.000 đến 50.000.000 VND.";
  return null;
}
