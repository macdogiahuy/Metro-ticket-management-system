import { useState } from 'react';
import { Button, Drawer } from 'antd';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AlertOutlined, ApartmentOutlined, AuditOutlined, CalendarOutlined, CreditCardOutlined, FileSearchOutlined, IdcardOutlined, LogoutOutlined, SafetyCertificateOutlined, ShopOutlined, TeamOutlined, WalletOutlined } from '@ant-design/icons';
import { authApi } from '../api/endpoints';
import { useSessionStore } from '../app/session-store';
import { Logo } from '../components/common/MetroBrand';
import navigation from './navigation.json';

type ShellKind = 'passenger' | 'staff' | 'admin';
const shellTitle: Record<ShellKind, string> = { passenger: 'Hành khách', staff: 'Nhân viên nhà ga', admin: 'Quản trị hệ thống' };
const navigationIcons: Record<string, typeof TeamOutlined> = { '/app/bookings': CreditCardOutlined, '/app/tickets': WalletOutlined, '/app/consents': SafetyCertificateOutlined, '/app/payments': CreditCardOutlined, '/app/orders': FileSearchOutlined, '/app/refunds': AuditOutlined, '/app/ticket-changes': AuditOutlined, '/app/profile': IdcardOutlined, '/app/eligibility': SafetyCertificateOutlined, '/staff/gate': SafetyCertificateOutlined, '/staff/lookup': FileSearchOutlined, '/staff/gate/qr-support': AlertOutlined, '/admin/accounts': TeamOutlined, '/admin/passengers': IdcardOutlined, '/admin/eligibility-reviews': AuditOutlined, '/admin/products': ShopOutlined, '/admin/fares': WalletOutlined, '/admin/eligibility': SafetyCertificateOutlined, '/admin/network': ApartmentOutlined, '/admin/schedules': CalendarOutlined, '/admin/operations': AlertOutlined, '/admin/notices': AlertOutlined, '/admin/gate-escalations': AlertOutlined, '/admin/reports': FileSearchOutlined, '/journeys': ApartmentOutlined };
function Brand() {
  return <Link className="brand" to="/"><Logo /></Link>;
}

function Navigation({ kind, close }: { kind: ShellKind; close?: () => void }) {
  return <nav className="side-nav" aria-label={`Điều hướng ${shellTitle[kind]}`}>
    <span className="nav-section-title">{kind === 'admin' ? 'QUẢN LÝ HỆ THỐNG' : kind === 'staff' ? 'VẬN HÀNH NHÀ GA' : 'KHÔNG GIAN CỦA BẠN'}</span>{navigation[kind].map(([label, path]) => { const Icon = navigationIcons[path] ?? TeamOutlined; return <NavLink key={path} to={path} end={path === '/staff/gate'} onClick={close} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}><Icon aria-hidden="true" /><span>{label}</span></NavLink>; })}
  </nav>;
}

export function AppShell({ kind }: { kind: ShellKind }) {
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const navigate = useNavigate();
  const user = useSessionStore((state) => state.user);
  const refreshToken = useSessionStore((state) => state.refreshToken);
  const clearSession = useSessionStore((state) => state.clearSession);
  const currentPath = useLocation().pathname;
  const activePage = navigation[kind].find(([, path]) => currentPath === path)
    ?? navigation[kind].find(([, path]) => currentPath.startsWith(`${path}/`));
  const pageTitle = activePage?.[0] ?? shellTitle[kind];

  const handleLogout = async () => {
    setLoggingOut(true);
    clearSession();
    setOpen(false);
    navigate('/login', { replace: true, state: null });
    try {
      if (refreshToken) await authApi.logout(refreshToken);
    } catch {
      // UC03: Expired/invalid server sessions still transition the UI to logged-out state.
    } finally {
      setLoggingOut(false);
    }
  };

  return <div className={`workspace workspace-${kind}`}>
    <a className="skip-link" href="#workspace-main">Bỏ qua điều hướng</a>
    <aside className="workspace-sidebar" data-kind={kind}><Brand /><span className="sidebar-caption">{kind === 'admin' ? 'CỔNG QUẢN TRỊ' : kind === 'staff' ? 'KHU VỰC NHÂN VIÊN' : 'KHU VỰC HÀNH KHÁCH'}</span><Navigation kind={kind} /><div className="sidebar-footer"><strong>Vận hành có trách nhiệm</strong><span>Mọi thay đổi đều được ghi nhật ký.</span></div></aside>
    <Drawer className="mobile-nav-drawer" placement="left" open={open} onClose={() => setOpen(false)} title={<Brand />} size={286}>
      <Navigation kind={kind} close={() => setOpen(false)} />
      <Button icon={<LogoutOutlined />} loading={loggingOut} onClick={() => void handleLogout()} block style={{ marginTop: 'var(--space-4)' }}>Đăng xuất</Button>
    </Drawer>
    <div className="workspace-main"><header className="workspace-topbar">
      <Button className="mobile-menu-button" onClick={() => setOpen(true)} aria-label="Mở điều hướng" aria-expanded={open}>☰</Button>
      <div className="workspace-breadcrumb"><span>{shellTitle[kind]}</span><span aria-hidden="true">/</span><strong>{pageTitle}</strong></div>
      <div className="workspace-account">
        <span className="workspace-role-chip">{shellTitle[kind]}</span>
        <span className="workspace-avatar" aria-hidden="true">{user?.fullName?.slice(0, 1) ?? 'M'}</span>
        <span className="user-name">{user?.fullName || user?.email || 'Tài khoản Metro'}</span>
        <Button size="small" icon={<LogoutOutlined />} loading={loggingOut} onClick={() => void handleLogout()}>Đăng xuất</Button>
      </div>
    </header><main id="workspace-main" className="workspace-content" tabIndex={-1}><Outlet /></main></div>
  </div>;
}
