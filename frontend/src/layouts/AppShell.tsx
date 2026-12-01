import { useState } from 'react';
import { Button, Drawer } from 'antd';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { AlertOutlined, ApartmentOutlined, AuditOutlined, CalendarOutlined, CreditCardOutlined, FileSearchOutlined, IdcardOutlined, SafetyCertificateOutlined, ShopOutlined, TeamOutlined, WalletOutlined } from '@ant-design/icons';
import { useSessionStore } from '../app/session-store';
import navigation from './navigation.json';

type ShellKind = 'passenger' | 'staff' | 'admin';
const shellTitle: Record<ShellKind, string> = { passenger: 'Hành khách', staff: 'Nhân viên nhà ga', admin: 'Quản trị hệ thống' };
const navigationIcons: Record<string, typeof TeamOutlined> = { '/app/bookings': CreditCardOutlined, '/app/tickets': WalletOutlined, '/app/consents': SafetyCertificateOutlined, '/app/payments': CreditCardOutlined, '/app/orders': FileSearchOutlined, '/app/refunds': AuditOutlined, '/app/ticket-changes': AuditOutlined, '/app/profile': IdcardOutlined, '/app/eligibility': SafetyCertificateOutlined, '/staff/gate': SafetyCertificateOutlined, '/staff/lookup': FileSearchOutlined, '/staff/gate/qr-support': AlertOutlined, '/admin/accounts': TeamOutlined, '/admin/passengers': IdcardOutlined, '/admin/eligibility-reviews': AuditOutlined, '/admin/products': ShopOutlined, '/admin/fares': WalletOutlined, '/admin/eligibility': SafetyCertificateOutlined, '/admin/network': ApartmentOutlined, '/admin/schedules': CalendarOutlined, '/admin/operations': AlertOutlined, '/admin/gate-escalations': AlertOutlined, '/admin/reports': FileSearchOutlined, '/journeys': ApartmentOutlined };
function Brand() {
  return <Link className="brand" to="/" aria-label="Vietnam Metro - trang chủ"><span className="brand-mark"><img src="/metro-brand-mark.svg" alt="" aria-hidden="true" /></span><span className="brand-name">VIETNAM <b>METRO</b></span></Link>;
}

function Navigation({ kind, close }: { kind: ShellKind; close?: () => void }) {
  return <nav className="side-nav" aria-label={`Điều hướng ${shellTitle[kind]}`}>
    <span className="nav-section-title">{kind === 'admin' ? 'QUẢN LÝ HỆ THỐNG' : kind === 'staff' ? 'VẬN HÀNH NHÀ GA' : 'KHÔNG GIAN CỦA BẠN'}</span>{navigation[kind].map(([label, path]) => { const Icon = navigationIcons[path] ?? TeamOutlined; return <NavLink key={path} to={path} onClick={close} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}><Icon aria-hidden="true" /><span>{label}</span></NavLink>; })}
  </nav>;
}

export function AppShell({ kind }: { kind: ShellKind }) {
  const [open, setOpen] = useState(false);
  const user = useSessionStore((state) => state.user);
  const currentPath = useLocation().pathname;
  const pageTitle = navigation[kind].find(([, path]) => currentPath === path || currentPath.startsWith(`${path}/`))?.[0] ?? shellTitle[kind];
  return <div className={`workspace workspace-${kind}`}>
    <a className="skip-link" href="#workspace-main">Bỏ qua điều hướng</a>
    <aside className="workspace-sidebar" data-kind={kind}><Brand /><span className="sidebar-caption">{kind === 'admin' ? 'CỔNG QUẢN TRỊ' : kind === 'staff' ? 'KHU VỰC NHÂN VIÊN' : 'KHU VỰC HÀNH KHÁCH'}</span><Navigation kind={kind} /><div className="sidebar-footer"><strong>Vận hành có trách nhiệm</strong><span>Mọi thay đổi đều được ghi nhật ký.</span></div></aside>
    <Drawer className="mobile-nav-drawer" placement="left" open={open} onClose={() => setOpen(false)} title={<Brand />} width={286}><Navigation kind={kind} close={() => setOpen(false)} /></Drawer>
    <div className="workspace-main"><header className="workspace-topbar">
      <Button className="mobile-menu-button" onClick={() => setOpen(true)} aria-label="Mở điều hướng" aria-expanded={open}>☰</Button>
      <div className="workspace-breadcrumb"><span>{shellTitle[kind]}</span><span aria-hidden="true">/</span><strong>{pageTitle}</strong></div><div className="workspace-account"><span className="workspace-role-chip">{shellTitle[kind]}</span><span className="workspace-avatar" aria-hidden="true">{user?.fullName?.slice(0, 1) ?? 'M'}</span><span className="user-name">{user?.email ?? 'Tài khoản Metro'}</span></div>
    </header><main id="workspace-main" className="workspace-content" tabIndex={-1}><Outlet /></main></div>
  </div>;
}
