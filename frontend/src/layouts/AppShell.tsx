import { useState } from 'react';
import { Button, Drawer } from 'antd';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useSessionStore } from '../app/session-store';

type ShellKind = 'passenger' | 'staff' | 'admin';
const shellTitle: Record<ShellKind, string> = { passenger: 'Hành khách', staff: 'Nhân viên nhà ga', admin: 'Quản trị hệ thống' };
const navigation: Record<ShellKind, [string, string][]> = {
  passenger: [['Lộ trình', '/network'], ['Đơn hàng', '/app/bookings'], ['Vé của tôi', '/app/tickets'], ['Thanh toán', '/app/payments'], ['Hoàn tiền', '/app/refunds'], ['Đổi vé', '/app/ticket-changes'], ['Hồ sơ', '/app/profile'], ['Ưu tiên', '/app/eligibility']],
  staff: [['Soát vé', '/staff/gate'], ['Tra cứu vé', '/staff/lookup'], ['Hỗ trợ QR', '/staff/gate/qr-support']],
  admin: [['Tổng quan', '/admin'], ['Tài khoản', '/admin/accounts'], ['Ưu đãi', '/admin/eligibility'], ['Giá vé', '/admin/fares'], ['Mạng lưới', '/admin/network'], ['Lịch chuyến', '/admin/schedules'], ['Vận hành', '/admin/operations'], ['Báo cáo', '/admin/reports']],
};

function Brand() {
  return <Link className="brand" to="/" aria-label="Vietnam Metro - trang chủ"><span className="brand-mark">M</span><span className="brand-name">VIETNAM <b>METRO</b></span></Link>;
}

function Navigation({ kind, close }: { kind: ShellKind; close?: () => void }) {
  return <nav className="side-nav" aria-label={`Điều hướng ${shellTitle[kind]}`}>
    {navigation[kind].map(([label, path]) => <NavLink key={path} to={path} end={path === '/admin'} onClick={close} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>{label}</NavLink>)}
  </nav>;
}

export function AppShell({ kind }: { kind: ShellKind }) {
  const [open, setOpen] = useState(false);
  const user = useSessionStore((state) => state.user);
  return <div className={`workspace workspace-${kind}`}>
    <a className="skip-link" href="#workspace-main">Bỏ qua điều hướng</a>
    <aside className="workspace-sidebar"><Brand /><Navigation kind={kind} /><div className="sidebar-footer">{shellTitle[kind]}</div></aside>
    <Drawer className="mobile-nav-drawer" placement="left" open={open} onClose={() => setOpen(false)} title={<Brand />} width={286}><Navigation kind={kind} close={() => setOpen(false)} /></Drawer>
    <div className="workspace-main"><header className="workspace-topbar">
      <Button className="mobile-menu-button" onClick={() => setOpen(true)} aria-label="Mở điều hướng" aria-expanded={open}>☰</Button>
      <strong>{shellTitle[kind]}</strong><span className="user-name">{user?.fullName ?? 'Tài khoản Metro'}</span>
    </header><main id="workspace-main" className="workspace-content" tabIndex={-1}><Outlet /></main></div>
  </div>;
}
