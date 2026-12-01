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
  Tag,
} from "antd";
import {
  ReloadOutlined,
  SearchOutlined,
  TeamOutlined,
  SafetyCertificateOutlined,
} from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { adminApi } from "./client";
import { useAuth } from "./auth";
import { label, options, formatDate } from "./resources";
import { PageTitle, QueryError, Status, WriteDialog } from "./components";
import type { WriteDialogProps } from "./components";
import type { Account, AccountPage, Passenger } from "./types";

export default function AccountsPage() {
  const { user, logout } = useAuth();
  const [search, setSearch] = useState("");
  const [draftSearch, setDraftSearch] = useState("");
  const [role, setRole] = useState<string>();
  const [status, setStatus] = useState<string>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [dialog, setDialog] = useState<Omit<
    WriteDialogProps,
    "onClose"
  > | null>(null);
  const [passenger, setPassenger] = useState<Account | null>(null);
  const query = useQuery({
    queryKey: ["admin", "accounts", search, role, status, page, pageSize],
    queryFn: ({ signal }) =>
      adminApi.list<AccountPage>(
        "accounts",
        { search: search || undefined, role, status, page, pageSize },
        signal,
      ),
  });
  const rolesQuery = useQuery({
    queryKey: ["admin", "roles"],
    queryFn: ({ signal }) =>
      adminApi.list<{ code: string; name: string; permissions: string[] }[]>(
        "roles",
        undefined,
        signal,
      ),
    staleTime: 60000,
  });
  const changeRoles = (account: Account) =>
    setDialog({
      title: `Phân quyền · ${account.fullName}`,
      path: `accounts/${encodeURIComponent(account.userId)}/roles`,
      method: "put",
      fields: [
        {
          name: "roles",
          label: "Vai trò",
          type: "multi",
          required: true,
          options: options((rolesQuery.data ?? []).map((r) => r.code)),
        },
      ],
      initial: { roles: account.roles },
      validate: (values) =>
        (values.roles as string[]).includes("Admin") &&
        (values.roles as string[]).includes("StationStaff")
          ? "Chỉ chọn tối đa một vai trò nhân sự: Quản trị viên hoặc Nhân viên soát vé."
          : null,
      description: (
        <Alert
          showIcon
          type="warning"
          title="Thay đổi quyền sẽ thu hồi các phiên đăng nhập của tài khoản."
          description="Nhân viên và quản trị viên cần giữ quyền Hành khách. Hệ thống bảo vệ quản trị viên hoạt động cuối cùng."
        />
      ),
      onSuccess: () => {
        if (account.userId === user?.userId) void logout().catch(() => {});
      },
    });
  const changeStatus = (account: Account) => {
    const locking = account.status !== "LOCKED";
    setDialog({
      title: `${locking ? "Khóa" : "Mở khóa"} tài khoản`,
      path: `accounts/${encodeURIComponent(account.userId)}/status`,
      method: "put",
      fields: [],
      danger: locking,
      description: (
        <>
          <p>
            <strong>{account.fullName}</strong> · {account.email}
          </p>
          <Alert
            type={locking ? "warning" : "info"}
            showIcon
            title={
              locking
                ? "Tài khoản sẽ không thể đăng nhập và các phiên hiện tại bị thu hồi."
                : "Tài khoản có thể đăng nhập lại. Các phiên cũ vẫn bị thu hồi."
            }
          />
        </>
      ),
      okText: locking ? "Xác nhận khóa" : "Xác nhận mở khóa",
      transform: (values) => ({
        ...values,
        status: locking ? "LOCKED" : "ACTIVE",
      }),
      onSuccess: () => {
        if (locking && account.userId === user?.userId)
          void logout().catch(() => {});
      },
    });
  };
  return (
    <>
      <PageTitle
        title="Tài khoản & phân quyền"
        description="Quản lý tài khoản đã xác minh và hỗ trợ thông tin hành khách."
      />
      <div className="summary-strip">
        <div>
          <TeamOutlined />
          <span>
            Tài khoản phù hợp bộ lọc<strong>{query.data?.total ?? "—"}</strong>
          </span>
        </div>
        <div>
          <SafetyCertificateOutlined />
          <span>
            Truy cập hồ sơ<strong>Có mục đích & nhật ký</strong>
          </span>
        </div>
      </div>
      <section className="data-panel" aria-label="Danh sách tài khoản">
        <div className="panel-heading">
          <div>
            <h2>Danh sách tài khoản</h2>
            <p>Tìm kiếm, kiểm tra và quản lý quyền truy cập.</p>
          </div>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => void query.refetch()}
            loading={query.isFetching}
          >
            Làm mới
          </Button>
        </div>
        <div className="filter-bar">
          <Input.Search
            aria-label="Tìm tài khoản"
            placeholder="Tìm tên hoặc email…"
            prefix={<SearchOutlined />}
            allowClear
            value={draftSearch}
            onChange={(e) => {
              setDraftSearch(e.target.value);
              if (!e.target.value) {
                setSearch("");
                setPage(1);
              }
            }}
            onSearch={(value) => {
              setSearch(value.trim());
              setPage(1);
            }}
          />
          <Select
            aria-label="Lọc vai trò"
            placeholder="Tất cả vai trò"
            allowClear
            value={role}
            options={options(["Passenger", "StationStaff", "Admin"])}
            onChange={(value) => {
              setRole(value);
              setPage(1);
            }}
          />
          <Select
            aria-label="Lọc trạng thái tài khoản"
            placeholder="Tất cả trạng thái"
            allowClear
            value={status}
            options={options([
              "PENDING",
              "ACTIVE",
              "LOCKED",
              "DISABLED",
              "CLOSED",
            ])}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
          />
        </div>
        {rolesQuery.error && (
          <QueryError
            error={rolesQuery.error}
            retry={() => void rolesQuery.refetch()}
          />
        )}
        {query.error ? (
          <QueryError error={query.error} retry={() => void query.refetch()} />
        ) : (
          <Table<Account>
            rowKey="userId"
            loading={query.isFetching}
            dataSource={query.data?.items ?? []}
            scroll={{ x: 960 }}
            locale={{
              emptyText: (
                <Empty description="Không tìm thấy tài khoản phù hợp" />
              ),
            }}
            pagination={{
              current: page,
              pageSize,
              total: query.data?.total ?? 0,
              showSizeChanger: true,
              showTotal: (total) => `${total} tài khoản`,
              onChange: (p, size) => {
                setPage(size !== pageSize ? 1 : p);
                setPageSize(size);
              },
            }}
            columns={[
              {
                title: "Hành khách",
                key: "person",
                render: (_, row) => (
                  <div className="person-cell">
                    <span className="initial-avatar">
                      {row.fullName?.charAt(0)?.toUpperCase() || "M"}
                    </span>
                    <div>
                      <strong>{row.fullName || "Chưa có tên"}</strong>
                      <small>{row.email}</small>
                    </div>
                  </div>
                ),
              },
              {
                title: "Vai trò",
                key: "roles",
                render: (_, row) => (
                  <Space wrap>
                    {row.roles.map((r) => (
                      <Tag key={r}>{label(r)}</Tag>
                    ))}
                  </Space>
                ),
              },
              {
                title: "Trạng thái",
                dataIndex: "status",
                render: (value) => <Status value={value} />,
              },
              {
                title: "Thao tác",
                key: "actions",
                render: (_, row) => (
                  <Space wrap>
                    <Button size="small" onClick={() => setPassenger(row)}>
                      Hồ sơ
                    </Button>
                    <Button
                      size="small"
                      disabled={!rolesQuery.data}
                      onClick={() => changeRoles(row)}
                    >
                      Phân quyền
                    </Button>
                    <Button
                      size="small"
                      danger={row.status !== "LOCKED"}
                      disabled={!["ACTIVE", "LOCKED"].includes(row.status)}
                      onClick={() => changeStatus(row)}
                    >
                      {row.status === "LOCKED" ? "Mở khóa" : "Khóa"}
                    </Button>
                  </Space>
                ),
              },
            ]}
          />
        )}
      </section>
      {dialog && <WriteDialog {...dialog} onClose={() => setDialog(null)} />}
      {passenger && (
        <PassengerDrawer
          account={passenger}
          onClose={() => setPassenger(null)}
        />
      )}
    </>
  );
}

function PassengerDrawer({
  account,
  onClose,
}: {
  account: Account;
  onClose: () => void;
}) {
  const [purpose, setPurpose] = useState<string>();
  const [selectedPurpose, setSelectedPurpose] = useState<string>();
  const [editing, setEditing] = useState(false);
  const query = useQuery({
    queryKey: ["admin", "passengers", account.userId, purpose],
    queryFn: ({ signal }) =>
      adminApi.list<Passenger>(
        `passengers/${encodeURIComponent(account.userId)}`,
        { purpose },
        signal,
      ),
    enabled: !!purpose,
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  const details = query.data;
  return (
    <Drawer
      title={`Hồ sơ · ${account.fullName}`}
      open
      size={660}
      onClose={onClose}
    >
      {!purpose ? (
        <>
          <Alert
            showIcon
            type="info"
            title="Chọn mục đích truy cập trước khi xem hồ sơ"
            description="Mỗi lần truy cập được ghi nhật ký. Thông tin nhạy cảm được máy chủ che theo quyền."
          />
          <div className="purpose-select">
            <label htmlFor="profile-purpose">Mục đích truy cập</label>
            <Select
              id="profile-purpose"
              options={options([
                "SUPPORT_CASE",
                "ELIGIBILITY_REVIEW",
                "ACCOUNT_MAINTENANCE",
              ])}
              placeholder="Chọn mục đích"
              value={selectedPurpose}
              onChange={setSelectedPurpose}
            />
            <Button
              type="primary"
              disabled={!selectedPurpose}
              onClick={() => setPurpose(selectedPurpose)}
            >
              Xem hồ sơ
            </Button>
          </div>
        </>
      ) : query.isLoading ? (
        <Spin />
      ) : query.error ? (
        <QueryError error={query.error} retry={() => void query.refetch()} />
      ) : (
        details && (
          <>
            <p className="muted">Mục đích: {label(purpose)}</p>
            <Descriptions
              bordered
              column={1}
              size="small"
              items={[
                { key: "name", label: "Họ và tên", children: details.fullName },
                { key: "email", label: "Email", children: details.email },
                {
                  key: "dob",
                  label: "Ngày sinh",
                  children: formatDate(details.birthDate),
                },
                {
                  key: "phone",
                  label: "Số điện thoại",
                  children: details.phoneNumber ?? "—",
                },
                {
                  key: "citizen",
                  label: "Giấy tờ (đã che)",
                  children: details.citizenId ?? "—",
                },
                {
                  key: "bank",
                  label: "Tài khoản ngân hàng (đã che)",
                  children: details.bankAccount ?? "—",
                },
                {
                  key: "status",
                  label: "Trạng thái",
                  children: <Status value={details.status} />,
                },
              ]}
            />
            <h3>Hồ sơ ưu đãi</h3>
            <Table
              size="small"
              rowKey="id"
              pagination={false}
              dataSource={details.eligibility}
              columns={[
                { title: "Nhóm", dataIndex: "category", render: label },
                {
                  title: "Trạng thái",
                  dataIndex: "status",
                  render: (value) => <Status value={value} />,
                },
                {
                  title: "Đến ngày",
                  dataIndex: "validTo",
                  render: (value) => formatDate(value),
                },
              ]}
            />
            <Button className="section-button" onClick={() => setEditing(true)}>
              Chỉnh sửa thông tin hành khách
            </Button>
            {editing && (
              <WriteDialog
                title="Chỉnh sửa hồ sơ hành khách"
                method="put"
                path={`passengers/${encodeURIComponent(account.userId)}`}
                fields={[
                  {
                    name: "fullName",
                    label: "Họ và tên",
                    required: true,
                    maxLength: 200,
                  },
                  {
                    name: "birthDate",
                    label: "Ngày sinh",
                    type: "date",
                    required: true,
                  },
                ]}
                initial={{
                  fullName: details.fullName,
                  birthDate: details.birthDate,
                }}
                description={
                  <Alert
                    type="warning"
                    showIcon
                    title="Đổi tên hoặc ngày sinh có thể yêu cầu xét duyệt lại ưu đãi."
                  />
                }
                validate={(values) =>
                  String(values.birthDate) >
                  new Intl.DateTimeFormat("sv-SE", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  }).format(new Date())
                    ? "Ngày sinh không được ở tương lai."
                    : null
                }
                onClose={() => setEditing(false)}
              />
            )}
          </>
        )
      )}
    </Drawer>
  );
}
