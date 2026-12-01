import { lazy, Suspense, useState } from "react";
import { App, Avatar, Button, Drawer, Result, Spin, Tag } from "antd";
import {
  ApartmentOutlined,
  CalendarOutlined,
  CreditCardOutlined,
  LogoutOutlined,
  MenuOutlined,
  NotificationOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
  UserOutlined,
} from "@ant-design/icons";
import {
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { useAuth } from "./auth";
import { errorMessage } from "./client";
import { resources } from "./resources";
import LoginPage from "./LoginPage";
import { Brand } from "./Brand";
const AccountsPage = lazy(() => import("./AccountsPage"));
const ResourcePage = lazy(() => import("./ResourcePage"));

const groups = [
  {
    path: "/admin/accounts",
    title: "Tài khoản & phân quyền",
    short: "Tài khoản",
    icon: <TeamOutlined />,
  },
  {
    path: "/admin/network/lines",
    match: "/admin/network",
    title: "Mạng lưới metro",
    short: "Tuyến & ga",
    icon: <ApartmentOutlined />,
  },
  {
    path: "/admin/tickets/products",
    match: "/admin/tickets",
    title: "Vé & bảng giá",
    short: "Vé & giá",
    icon: <CreditCardOutlined />,
  },
  {
    path: "/admin/operations/schedules",
    match: "/admin/operations",
    title: "Lịch & chuyến tàu",
    short: "Vận hành",
    icon: <CalendarOutlined />,
  },
  {
    path: "/admin/notices",
    title: "Thông báo dịch vụ",
    short: "Thông báo",
    icon: <NotificationOutlined />,
  },
];
export default function AdminApp() {
  const { user, logout } = useAuth();
  const { message } = App.useApp();
  const location = useLocation();
  const [mobileNav, setMobileNav] = useState(false);
  const handleLogout = () =>
    void logout().catch((e) => message.warning(errorMessage(e)));
  if (!user) return <LoginPage />;
  if (!user.roles.includes("Admin"))
    return (
      <div className="access-denied">
        <Brand />
        <Result
          status="403"
          title="Bạn chưa có quyền quản trị"
          subTitle="Khu vực này chỉ dành cho tài khoản có vai trò Quản trị viên."
          extra={
            <Button type="primary" onClick={handleLogout}>
              Đăng xuất
            </Button>
          }
        />
      </div>
    );
  const activeGroup = groups.find((g) =>
    location.pathname.startsWith(g.match ?? g.path),
  );
  const nav = (
    <>
      <div className="sidebar-top">
        <Brand />
        <span className="admin-label">CỔNG QUẢN TRỊ</span>
      </div>
      <div className="nav-caption">QUẢN LÝ HỆ THỐNG</div>
      <nav aria-label="Điều hướng quản trị">
        {groups.map((g) => (
          <NavLink
            key={g.path}
            to={g.path}
            className={() =>
              `nav-item ${location.pathname.startsWith(g.match ?? g.path) ? "active" : ""}`
            }
            aria-current={
              location.pathname.startsWith(g.match ?? g.path)
                ? "page"
                : undefined
            }
            onClick={() => setMobileNav(false)}
          >
            {g.icon}
            <span>{g.title}</span>
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <SafetyCertificateOutlined />
        <p>
          Vận hành có trách nhiệm<span>Mọi thay đổi đều được ghi nhật ký.</span>
        </p>
      </div>
    </>
  );
  const tabGroup = location.pathname.startsWith("/admin/network")
    ? [
        { path: "/admin/network/lines", title: "Tuyến metro" },
        { path: "/admin/network/stations", title: "Nhà ga" },
      ]
    : location.pathname.startsWith("/admin/tickets")
      ? [
          { path: "/admin/tickets/products", title: "Loại vé" },
          { path: "/admin/tickets/fares", title: "Bảng giá" },
          { path: "/admin/tickets/policies", title: "Chính sách ưu đãi" },
        ]
      : location.pathname.startsWith("/admin/operations")
        ? [
            { path: "/admin/operations/schedules", title: "Lịch chạy tàu" },
            { path: "/admin/operations/calendars", title: "Lịch dịch vụ" },
            { path: "/admin/operations/trips", title: "Chuyến tàu" },
          ]
        : [];
  return (
    <div className="admin-layout">
      <a className="skip-link" href="#main-content">
        Đến nội dung chính
      </a>
      <aside className="sidebar">{nav}</aside>
      <Drawer
        placement="left"
        open={mobileNav}
        onClose={() => setMobileNav(false)}
        title="Điều hướng"
        styles={{ body: { padding: 0 } }}
      >
        <div className="mobile-sidebar">{nav}</div>
      </Drawer>
      <div className="workspace">
        <header className="topbar">
          <div className="topbar-context">
            <Button
              className="mobile-menu"
              aria-label="Mở điều hướng"
              icon={<MenuOutlined />}
              onClick={() => setMobileNav(true)}
            />
            <span>Quản trị</span>
            <span className="breadcrumb-separator">/</span>
            <strong>{activeGroup?.short ?? "Metro"}</strong>
          </div>
          <div className="topbar-user">
            <Tag className="admin-tag">Quản trị viên</Tag>
            <Avatar icon={<UserOutlined />} />
            <div>
              <strong>{user.fullName}</strong>
              <small>{user.email}</small>
            </div>
            <Button
              type="text"
              aria-label="Đăng xuất"
              title="Đăng xuất"
              icon={<LogoutOutlined />}
              onClick={handleLogout}
            />
          </div>
        </header>
        <main id="main-content" className="main-content" tabIndex={-1}>
          {tabGroup.length > 0 && (
            <nav className="section-tabs" aria-label="Phân mục">
              {tabGroup.map((tab) => (
                <NavLink key={tab.path} to={tab.path}>
                  {tab.title}
                </NavLink>
              ))}
            </nav>
          )}
          <Suspense fallback={<Spin aria-label="Đang tải màn hình" />}>
            <Routes>
              <Route path="/admin/accounts" element={<AccountsPage />} />
              {Object.entries({
                "network/lines": "lines",
                "network/stations": "stations",
                "tickets/products": "products",
                "tickets/fares": "fares",
                "tickets/policies": "policies",
                "operations/schedules": "schedules",
                "operations/calendars": "calendars",
                "operations/trips": "trips",
                notices: "notices",
              }).map(([path, key]) => (
                <Route
                  key={path}
                  path={`/admin/${path}`}
                  element={<ResourcePage key={key} resource={resources[key]} />}
                />
              ))}
              <Route
                path="*"
                element={<Navigate to="/admin/accounts" replace />}
              />
            </Routes>
          </Suspense>
          <footer className="workspace-footer">
            <span>VIETNAM METRO</span>
            <span>Kết nối mọi hành trình · Không gian quản trị</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
