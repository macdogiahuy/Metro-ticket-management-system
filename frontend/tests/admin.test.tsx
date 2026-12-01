import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App as AntApp, ConfigProvider } from "antd";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import { AxiosError } from "axios";
import type { InternalAxiosRequestConfig } from "axios";
import AccountsPage from "../src/features/admin/AccountsPage";
import ResourcePage from "../src/features/admin/ResourcePage";
import AdminApp from "../src/features/admin/AdminApp";
import { NoticePreview } from "../src/features/admin/components";
import { adminClient, setSession } from "../src/features/admin/client";
import { resources } from "../src/features/admin/resources";
import LineStopsEditor from "../src/features/admin/LineStopsEditor";
import LoginPage from "../src/features/admin/LoginPage";

vi.setConfig({ testTimeout: 15000 });

const auth = vi.hoisted(() => ({
  user: {
    userId: "admin-1",
    fullName: "Quản trị",
    email: "admin@example.test",
    roles: ["Admin"],
  },
  expired: false,
  login: vi.fn(),
  logout: vi.fn(),
}));
vi.mock("../src/features/admin/auth", () => ({ useAuth: () => auth }));
const account = {
  userId: "passenger-1",
  fullName: "Nguyễn An",
  email: "an@example.test",
  status: "ACTIVE",
  roles: ["Passenger"],
};
let requests: InternalAxiosRequestConfig[];
let fixture: Record<string, unknown>;
let failWrite = false;
let cache: QueryClient;
const originalAdapter = adminClient.defaults.adapter;
function mount(ui: React.ReactNode) {
  cache = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <AntApp>
        <QueryClientProvider client={cache}>
          <BrowserRouter>{ui}</BrowserRouter>
        </QueryClientProvider>
      </AntApp>
    </ConfigProvider>,
  );
}
beforeEach(() => {
  localStorage.clear();
  auth.login.mockReset();
  requests = [];
  fixture = {
    accounts: { items: [account], page: 1, pageSize: 20, total: 1 },
    roles: [{ code: "Passenger" }, { code: "StationStaff" }, { code: "Admin" }],
    lines: [],
    stations: [],
    products: [],
    fares: [],
    "eligibility-policies": [],
    schedules: [],
    "schedules/calendars": [],
    trips: [],
    notices: [],
    "trip-load/trainsets": [],
    "trip-load/profiles": [],
  };
  failWrite = false;
  auth.user.roles = ["Admin"];
  setSession(null);
  adminClient.defaults.adapter = async (config) => {
    requests.push(config);
    const path = config.url!.replace("/api/v1/admin/", "");
    if (config.method !== "get" && failWrite) {
      const response = {
        config,
        status: 409,
        statusText: "Conflict",
        headers: {},
        data: {
          detail: "Cấu hình đang được tham chiếu.",
          code: "REFERENCE_CONFLICT",
        },
      };
      throw new AxiosError(
        "Conflict",
        "ERR_BAD_REQUEST",
        config,
        undefined,
        response,
      );
    }
    return {
      config,
      status: 200,
      statusText: "OK",
      headers: {},
      data:
        config.method === "get" ? (fixture[path] ?? []) : { id: "created-1" },
    };
  };
});
afterEach(() => {
  cache?.clear();
  adminClient.defaults.adapter = originalAdapter;
  vi.clearAllMocks();
});
const writes = () => requests.filter((r) => r.method !== "get");

describe("Vietnam Metro login", () => {
  it("renders the reference layout and signs in through the existing authentication flow", async () => {
    const user = userEvent.setup();
    mount(<LoginPage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Hành trình của bạn,theo cách riêng.",
    );
    expect(
      screen.getByRole("navigation", { name: "Điều hướng Vietnam Metro" }),
    ).toBeInTheDocument();
    const form = within(
      screen.getByRole("form", { name: "Đăng nhập Vietnam Metro" }),
    );
    fireEvent.change(form.getByLabelText("Email"), {
      target: { value: "admin@example.test" },
    });
    fireEvent.change(form.getByLabelText("Mật khẩu"), {
      target: { value: "test-password" },
    });
    await user.click(
      form.getByRole("button", { name: "Đăng nhập", exact: true }),
    );
    await waitFor(() =>
      expect(auth.login).toHaveBeenCalledWith(
        "admin@example.test",
        "test-password",
      ),
    );
    expect(localStorage.length).toBe(0);
  });
  it("remembers only the email and never stores the password or tokens", async () => {
    const user = userEvent.setup();
    mount(<LoginPage />);
    const form = within(
      screen.getByRole("form", { name: "Đăng nhập Vietnam Metro" }),
    );
    fireEvent.change(form.getByLabelText("Email"), {
      target: { value: "admin@example.test" },
    });
    fireEvent.change(form.getByLabelText("Mật khẩu"), {
      target: { value: "test-password" },
    });
    await user.click(form.getByRole("checkbox", { name: "Ghi nhớ đăng nhập" }));
    await user.click(
      form.getByRole("button", { name: "Đăng nhập", exact: true }),
    );
    await waitFor(() =>
      expect(localStorage.getItem("metro.admin.remembered-email")).toBe(
        "admin@example.test",
      ),
    );
    expect(localStorage.length).toBe(1);
    expect(JSON.stringify(localStorage)).not.toContain("test-password");
  });
  it("keeps authentication errors visible and does not save a failed sign-in", async () => {
    auth.login.mockRejectedValueOnce(
      new Error("Email hoặc mật khẩu chưa đúng."),
    );
    const user = userEvent.setup();
    mount(<LoginPage />);
    const form = within(
      screen.getByRole("form", { name: "Đăng nhập Vietnam Metro" }),
    );
    fireEvent.change(form.getByLabelText("Email"), {
      target: { value: "admin@example.test" },
    });
    fireEvent.change(form.getByLabelText("Mật khẩu"), {
      target: { value: "test-password" },
    });
    await user.click(
      form.getByRole("button", { name: "Đăng nhập", exact: true }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Email hoặc mật khẩu chưa đúng.",
    );
    expect(localStorage.length).toBe(0);
  });
  it("explains the Google sign-in option without making an authentication request", async () => {
    const user = userEvent.setup();
    mount(<LoginPage />);
    await user.click(
      screen.getByRole("button", { name: "Tiếp tục với Google" }),
    );
    expect(
      await screen.findByText(
        /Tài khoản quản trị sử dụng email và mật khẩu được cấp/,
      ),
    ).toBeInTheDocument();
    expect(auth.login).not.toHaveBeenCalled();
    expect(requests).toHaveLength(0);
  });
});

describe("FE-07 authorization and accounts", () => {
  it("blocks admin queries and navigation for a passenger", async () => {
    auth.user.roles = ["Passenger"];
    mount(<AdminApp />);
    expect(
      await screen.findByText("Bạn chưa có quyền quản trị"),
    ).toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });
  it("requires a reason and sends the exact account lock contract", async () => {
    const user = userEvent.setup();
    mount(<AccountsPage />);
    expect(await screen.findByText("Nguyễn An")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Khóa", exact: true }));
    await user.click(screen.getByRole("button", { name: "Xác nhận khóa" }));
    expect(
      await screen.findByText("Vui lòng nhập lý do thao tác."),
    ).toBeInTheDocument();
    expect(writes()).toHaveLength(0);
    fireEvent.change(screen.getByLabelText("Lý do thao tác"), {
      target: { value: "Yêu cầu hỗ trợ đã xác minh" },
    });
    await user.click(screen.getByRole("button", { name: "Xác nhận khóa" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0].url).toBe("/api/v1/admin/accounts/passenger-1/status");
    expect(JSON.parse(writes()[0].data)).toEqual({
      status: "LOCKED",
      reason: "Yêu cầu hỗ trợ đã xác minh",
    });
    expect(writes()[0].headers["Idempotency-Key"]).toBeTruthy();
  });
  it("does not read passenger details before an explicit purpose is selected", async () => {
    const user = userEvent.setup();
    mount(<AccountsPage />);
    await user.click(
      await screen.findByRole("button", { name: "Hồ sơ", exact: true }),
    );
    expect(screen.getByRole("button", { name: "Xem hồ sơ" })).toBeDisabled();
    expect(requests.some((r) => r.url?.includes("/passengers/"))).toBe(false);
    fixture["passengers/passenger-1"] = {
      ...account,
      birthDate: "1998-02-01",
      citizenId: "********1234",
      eligibility: [],
    };
    await user.click(
      screen.getByRole("combobox", { name: "Mục đích truy cập" }),
    );
    await user.click(screen.getByText("Hỗ trợ hành khách"));
    await user.click(screen.getByRole("button", { name: "Xem hồ sơ" }));
    expect(await screen.findByText("********1234")).toBeInTheDocument();
    expect(
      requests.find((r) => r.url?.includes("/passengers/"))?.params,
    ).toEqual({ purpose: "SUPPORT_CASE" });
  });
});
describe("FE-07 master data and lifecycle", () => {
  it("creates a line and surfaces a conflict without closing or losing the form", async () => {
    const user = userEvent.setup();
    mount(<ResourcePage resource={resources.lines} />);
    await user.click(screen.getByRole("button", { name: "Thêm tuyến" }));
    await user.type(screen.getByLabelText("Mã"), "L2A");
    await user.type(screen.getByLabelText("Tên"), "Cát Linh – Hà Đông");
    await user.type(
      screen.getByLabelText("Lý do thao tác"),
      "Bổ sung cấu hình mạng lưới",
    );
    failWrite = true;
    await user.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    expect(
      await screen.findByText(/Cấu hình đang được tham chiếu/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Tên")).toHaveValue("Cát Linh – Hà Đông");
    const firstKey = writes()[0].headers["Idempotency-Key"];
    failWrite = false;
    await user.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1].headers["Idempotency-Key"]).toBe(firstKey);
    expect(JSON.parse(writes()[1].data)).toEqual({
      code: "L2A",
      name: "Cát Linh – Hà Đông",
      status: "PLANNED",
      openedOn: null,
      reason: "Bổ sung cấu hình mạng lưới",
    });
  });
  it.each(["fares", "schedules", "policies"])(
    "prevents maker approval for %s",
    async (key) => {
      fixture[resources[key].path] = [
        {
          id: "draft-1",
          code: "DRAFT-01",
          status: "DRAFT",
          version: 1,
          createdByUserId: "admin-1",
        },
      ];
      mount(<ResourcePage resource={resources[key]} />);
      expect(
        await screen.findByRole("button", { name: "Duyệt", exact: true }),
      ).toBeDisabled();
      expect(writes()).toHaveLength(0);
    },
  );
  it.each(["fares", "schedules", "policies"])(
    "publishes approved %s using the decision endpoint",
    async (key) => {
      fixture[resources[key].path] = [
        {
          id: "version-1",
          code: "APPROVED-01",
          status: "APPROVED",
          version: 1,
          createdByUserId: "admin-2",
        },
      ];
      const user = userEvent.setup();
      mount(<ResourcePage resource={resources[key]} />);
      await user.click(
        await screen.findByRole("button", { name: "Công bố", exact: true }),
      );
      await user.type(
        screen.getByLabelText("Lý do thao tác"),
        "Đã kiểm tra phiên bản và hiệu lực",
      );
      await user.click(
        screen.getByRole("button", { name: "Xác nhận công bố" }),
      );
      await waitFor(() => expect(writes()).toHaveLength(1));
      expect(writes()[0].url).toBe(
        `/api/v1/admin/${resources[key].path}/version-1/publish`,
      );
    },
  );
  it("previews notice text safely and serializes UTC+7 timestamps for creation", async () => {
    const user = userEvent.setup();
    mount(<ResourcePage resource={resources.notices} />);
    await user.click(screen.getByRole("button", { name: "Thêm thông báo" }));
    await user.type(screen.getByLabelText("Mã"), "NOTICE-01");
    await user.type(screen.getByLabelText("Tiêu đề"), "Điều chỉnh lịch chạy");
    fireEvent.change(screen.getByLabelText("Nội dung"), {
      target: { value: "<script>alert(1)</script>" },
    });
    fireEvent.change(screen.getByLabelText("Bắt đầu hiển thị"), {
      target: { value: "2026-12-01T08:30:00" },
    });
    await user.type(
      screen.getByLabelText("Lý do thao tác"),
      "Cập nhật lịch phục vụ",
    );
    expect(
      within(screen.getByRole("article")).getByText(
        "<script>alert(1)</script>",
      ),
    ).toBeInTheDocument();
    expect(document.querySelector("article script")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(JSON.parse(writes()[0].data)).toMatchObject({
      code: "NOTICE-01",
      audience: "PUBLIC",
      emergencyTemplate: false,
      validFrom: "2026-12-01T01:30:00.000Z",
      validTo: null,
      incidentId: null,
    });
  });
  it("preserves a product activation window when updating a periodic ticket", async () => {
    fixture.products = [
      {
        id: "product-1",
        code: "WEEK",
        name: "Vé tuần",
        productType: "WEEK",
        durationValue: 7,
        durationUnit: "DAY",
        expiryRule: "ELAPSED_DURATION",
        latestActivationInterval: "14.00:00:00",
        status: "ACTIVE",
        requiresNamedHolder: true,
      },
    ];
    const user = userEvent.setup();
    mount(<ResourcePage resource={resources.products} />);
    await user.click(
      await screen.findByRole("button", { name: "Sửa", exact: true }),
    );
    expect(
      await screen.findByRole("spinbutton", {
        name: /Số ngày tối đa để kích hoạt/,
      }),
    ).toHaveValue("14");
    fireEvent.change(screen.getByLabelText("Tên"), {
      target: { value: "Vé tuần mới" },
    });
    fireEvent.change(screen.getByLabelText("Lý do thao tác"), {
      target: { value: "Cập nhật tên hiển thị" },
    });
    await user.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(JSON.parse(writes()[0].data)).toEqual({
      name: "Vé tuần mới",
      durationValue: 7,
      durationUnit: "DAY",
      expiryRule: "ELAPSED_DURATION",
      latestActivationDays: 14,
      requiresNamedHolder: true,
      status: "ACTIVE",
      reason: "Cập nhật tên hiển thị",
    });
  });
  it("reorders line stops and sends contiguous sequence numbers without read-only fields", async () => {
    fixture.stations = [
      { id: "s1", code: "S1", name: "Ga 1" },
      { id: "s2", code: "S2", name: "Ga 2" },
    ];
    const user = userEvent.setup();
    mount(
      <LineStopsEditor
        direction={1}
        line={{
          id: "line-1",
          status: "PLANNED",
          stops: [
            {
              id: "stop1",
              stationId: "s1",
              stationName: "Ga 1",
              direction: 1,
              sequenceNo: 1,
              distanceFromOriginM: 0,
              travelTimeSeconds: 0,
            },
            {
              id: "stop2",
              stationId: "s2",
              stationName: "Ga 2",
              direction: 1,
              sequenceNo: 2,
              distanceFromOriginM: 0,
              travelTimeSeconds: 60,
            },
          ],
        }}
        onClose={() => {}}
      />,
    );
    await screen.findByText("S1 · Ga 1");
    await user.click(screen.getByRole("button", { name: "Đưa ga 1 xuống" }));
    fireEvent.change(screen.getByLabelText("Lý do thao tác"), {
      target: { value: "Đổi thứ tự ga chiều về" },
    });
    await user.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(JSON.parse(writes()[0].data)).toEqual({
      reason: "Đổi thứ tự ga chiều về",
      direction: 1,
      stops: [
        {
          stationId: "s2",
          sequenceNo: 1,
          distanceFromOriginM: 0,
          travelTimeSeconds: 60,
        },
        {
          stationId: "s1",
          sequenceNo: 2,
          distanceFromOriginM: 0,
          travelTimeSeconds: 0,
        },
      ],
    });
  });
  it("keeps station coordinates and transfer time when editing a station name", async () => {
    fixture.stations = [
      {
        id: "station-1",
        code: "CATLINH",
        name: "Cát Linh",
        stationType: "ELEVATED",
        latitude: 21.028,
        longitude: 105.829,
        minTransferSeconds: 120,
        status: "ACTIVE",
      },
    ];
    const user = userEvent.setup();
    mount(<ResourcePage resource={resources.stations} />);
    await user.click(
      await screen.findByRole("button", { name: "Sửa", exact: true }),
    );
    fireEvent.change(screen.getByLabelText("Tên"), {
      target: { value: "Ga Cát Linh" },
    });
    fireEvent.change(screen.getByLabelText("Lý do thao tác"), {
      target: { value: "Chuẩn hóa tên ga" },
    });
    await user.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(JSON.parse(writes()[0].data)).toEqual({
      name: "Ga Cát Linh",
      stationType: "ELEVATED",
      status: "ACTIVE",
      latitude: 21.028,
      longitude: 105.829,
      minTransferSeconds: 120,
      reason: "Chuẩn hóa tên ga",
    });
  });
  it("updates trip operations without rewriting the published schedule or planned times", async () => {
    fixture.trips = [
      {
        id: "trip-1",
        tripCode: "TRIP-01",
        lineId: "line-1",
        serviceDate: "2026-12-01",
        plannedStartAt: "2026-12-01T00:00:00Z",
        status: "READY",
        boardingStatus: "CLOSED",
        loadProfileId: null,
        boardingStationId: null,
      },
    ];
    const user = userEvent.setup();
    mount(<ResourcePage resource={resources.trips} />);
    await user.click(
      await screen.findByRole("button", { name: "Sửa", exact: true }),
    );
    fireEvent.change(screen.getByLabelText("Lý do thao tác"), {
      target: { value: "Xác nhận trạng thái phục vụ" },
    });
    await user.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(JSON.parse(writes()[0].data)).toEqual({
      status: "READY",
      boardingStatus: "CLOSED",
      boardingStationId: null,
      loadProfileId: null,
      cancellationReason: null,
      actualArrivalAt: null,
      actualDepartureAt: null,
      reason: "Xác nhận trạng thái phục vụ",
    });
  });
  it("renders published notices as escaped text", () => {
    mount(
      <NoticePreview
        values={{
          audience: "PUBLIC",
          title: "<img src=x onerror=alert(1)>",
          content: "<script>alert(1)</script>",
        }}
      />,
    );
    expect(document.querySelector("article img")).toBeNull();
    expect(document.querySelector("article script")).toBeNull();
  });
});
