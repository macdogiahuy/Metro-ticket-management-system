import { useState } from 'react';
import {
  AppstoreOutlined,
  AuditOutlined,
  BankOutlined,
  BellOutlined,
  BookOutlined,
  CalendarOutlined,
  CreditCardOutlined,
  FileSearchOutlined,
  FileTextOutlined,
  MenuOutlined,
  ProfileOutlined,
  ScanOutlined,
  SettingOutlined,
  TeamOutlined,
  UserOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { Button, Drawer } from 'antd';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useSessionStore, type MetroRole } from '../app/session-store';

type ShellKind = 'passenger' | 'staff' | 'admin';
type NavItem = { label: string; path: string; icon: React.ReactNode };

const navByShell: Record<ShellKind, NavItem[]> = {
  passenger: [
    { label: 'Lộ trình', path: '/network', icon: <AppstoreOutlined /> },
    { label: 'Đơn hàng & đặt vé', path: '/app/bookings', icon: <BookOutlined /> },
    { label: 'Vé của tôi', path: '/app/tickets', icon: <ProfileOutlined /> },
    { label: 'Đồng ý mua vé', path: '/app/consents', icon: <AuditOutlined /> },
    { label: 'Lịch sử thanh toán', path: '/app/payments', icon: <WalletOutlined /> },
    { label: 'Lịch sử đơn hàng', path: '/app/orders', icon: <CalendarOutlined /> },
    { label: 'Yêu cầu hoàn tiền', path: '/app/refunds', icon: <CreditCardOutlined /> },
    { label: 'Yêu cầu đổi vé', path: '/app/ticket-changes', icon: <FileTextOutlined /> },
    { label: 'Hồ sơ', path: '/app/profile', icon: <UserOutlined /> },
    { label: 'Hồ sơ ưu tiên', path: '/app/eligibility', icon: <AuditOutlined /> },
  ],
  staff: [
    { label: 'Soát vé tại cổng', path: '/staff/gate', icon: <ScanOutlined /> },
    { label: 'Tra cứu vé', path: '/staff/lookup', icon: <FileSearchOutlined /> },
    { label: 'Hỗ trợ QR', path: '/staff/gate/qr-support', icon: <SettingOutlined /> },
  ],
  admin: [
    { label: 'Tổng quan', path: '/admin', icon: <AppstoreOutlined /> },
    { label: 'Tài khoản', path: '/admin/accounts', icon: <TeamOutlined /> },
    { label: 'Duyệt ưu đãi', path: '/admin/eligibility', icon: <AuditOutlined /> },
    { label: 'Sản phẩm & giá vé', path: '/admin/fares', icon: <WalletOutlined /> },
    { label: 'Tuyến & nhà ga', path: '/admin/network', icon: <BankOutlined /> },
    { label: 'Lịch & chuyến', path: '/admin/schedules', icon: <CalendarOutlined /> },
    { label: 'Vận hành', path: '/admin/operations', icon: <SettingOutlined /> },
    { label: 'Báo cáo', path: '/admin/reports', icon: <FileTextOutlined /> },
  ],
};

const shellMeta: Record<ShellKind, { title: string; eyebrow: string }> = {
  passenger: { title: 'Hành khách', eyebrow: 'Không gian cá nhân' },
  staff: { title: 'Nhân viên nhà ga', eyebrow: 'Tác nghiệp nhà ga' },
  admin: { title: 'Quản trị hệ thống', eyebrow: 'Metro operations' },
};

function Brand() {
  return (
    <Link className="brand" to="/" aria-label="Vietnam Metro - trang chủ">
      <span className="brand-mark" aria-hidden="true">M</span>
      <span className="brand-name">VIETNAM <b>METRO</b></span>
    </Link>
  );
}

function Navigation({ kind, onNavigate }: { kind: ShellKind; onNavigate?: () => void }) {
  const location = useLocation();
  const items = navByShell[kind];
  const active = items.find((item) => item.path === location.pathname)
    ?? items.filter((item) => item.path !== `/${kind}`).find((item) => location.pathname.startsWith(item.path));

  return (
    <nav className="side-nav" aria-label={`Điều hướng ${shellMeta[kind].title}`}>
      <p className="nav-caption">{kind === 'passenger' ? 'HÀNH KHÁCH' : kind === 'staff' ? 'NHÀ GA' : 'QUẢN TRỊ'}</p>
      {items.map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          end={item.path === '/admin'}
          onClick={onNavigate}
          className={active?.path === item.path ? 'nav-link active' : 'nav-link'}
        >
          <span className="nav-icon" aria-hidden="true">{item.icon}</span>
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export function AppShell({ kind }: { kind: ShellKind }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const user = useSessionStore((state) => state.user);
  const meta = shellMeta[kind];
  const isAdmin = kind === 'admin';
  const roleForCurrentShell: MetroRole = kind === 'passenger' ? 'Passenger' : kind === 'staff' ? 'StationStaff' : 'Admin';

  return (
    <div className={`workspace workspace-${kind}`}>
      <aside className="workspace-sidebar">
        <Brand />
        <Navigation kind={kind} />
        <div className="sidebar-footer">
          <span className="status-dot" />
          <span>{meta.eyebrow}</span>
        </div>
      </aside>
      <Drawer
        className="mobile-nav-drawer"
        placement="left"
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title={<Brand />}
        width={286}
      >
        <Navigation kind={kind} onNavigate={() => setMenuOpen(false)} />
      </Drawer>
      <div className="workspace-main">
        <header className="workspace-topbar">
          <Button className="mobile-menu-button" icon={<MenuOutlined />} onClick={() => setMenuOpen(true)} aria-label="Mở điều hướng" />
          <div className="topbar-context">
            <span>{meta.eyebrow}</span>
            <span className="context-divider">/</span>
            <strong>{meta.title}</strong>
          </div>
          <div className="topbar-actions">
            <Button type="text" shape="circle" icon={<BellOutlined />} aria-label="Thông báo" />
            <div className="user-chip">
              <span className="user-avatar">{(user?.fullName ?? 'M').slice(0, 1).toUpperCase()}</span>
              <span className="user-name">{user?.fullName ?? 'Tài khoản Metro'}</span>
              <span className="user-role">{roleForCurrentShell}</span>
            </div>
          </div>
        </header>
        <main className="workspace-content">
          {isAdmin && <div className="admin-accent" />}
          <Outlet />
        </main>
        <footer className="workspace-footer">Vietnam Metro <span>·</span> Hệ thống quản lý vé và hỗ trợ hành khách</footer>
      </div>
    </div>
  );
}
