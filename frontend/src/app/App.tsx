import { lazy, Suspense, useMemo } from 'react';
import { ConfigProvider } from 'antd';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AccessGate, UnauthorizedPage } from './AccessGate';
import type { MetroRole } from './session-store';

const AppShell = lazy(() => import('../layouts/AppShell').then(({ AppShell }) => ({ default: AppShell })));
const AuthEntryPage = lazy(() => import('../pages/Pages').then(({ AuthEntryPage }) => ({ default: AuthEntryPage })));
const AuthLayout = lazy(() => import('../pages/Pages').then(({ AuthLayout }) => ({ default: AuthLayout })));
const NotFoundPage = lazy(() => import('../pages/Pages').then(({ NotFoundPage }) => ({ default: NotFoundPage })));
const PublicHome = lazy(() => import('../pages/Pages').then(({ PublicHome }) => ({ default: PublicHome })));
const PublicInfoPage = lazy(() => import('../pages/Pages').then(({ PublicInfoPage }) => ({ default: PublicInfoPage })));
const PublicLayout = lazy(() => import('../pages/Pages').then(({ PublicLayout }) => ({ default: PublicLayout })));
const WorkspaceRoute = lazy(() => import('../pages/Pages').then(({ WorkspaceRoute }) => ({ default: WorkspaceRoute })));

const shellRoutes: { path: string; kind: 'passenger' | 'staff' | 'admin'; roles: MetroRole[]; home?: string }[] = [
  { path: 'app', kind: 'passenger', roles: ['Passenger'], home: 'tickets' },
  { path: 'staff', kind: 'staff', roles: ['StationStaff', 'Admin'], home: 'gate' },
  { path: 'admin', kind: 'admin', roles: ['Admin'] },
];

function GuardedShell({ roles, kind }: { roles: MetroRole[]; kind: 'passenger' | 'staff' | 'admin' }) {
  return <AccessGate roles={roles}><AppShell kind={kind} /></AccessGate>;
}

export default function App() {
  const theme = useMemo(() => {
    const styles = getComputedStyle(document.documentElement);
    const token = (name: string) => styles.getPropertyValue(name).trim();
    return { token: {
      colorPrimary: token('--color-brand'), colorSuccess: token('--color-success'), colorWarning: token('--color-warning'),
      colorError: token('--color-danger'), colorInfo: token('--color-info'), colorText: token('--color-text'),
      colorTextSecondary: token('--color-text-muted'), colorBorder: token('--color-border'),
      colorBgContainer: token('--color-surface'), colorBgLayout: token('--color-bg'),
      borderRadius: Number.parseFloat(token('--radius-md')), controlHeight: Number.parseFloat(token('--control-height')),
      fontFamily: token('--font-sans'),
    }, components: {
      Button: { primaryShadow: token('--shadow-auth-button'), borderRadius: Number.parseFloat(token('--radius-pill')) },
      Card: { borderRadiusLG: Number.parseFloat(token('--radius-lg')) },
      Input: { activeShadow: token('--shadow-focus') },
    } };
  }, []);

  return <ConfigProvider theme={theme}><Suspense fallback={<div className="route-loading" role="status">Đang tải Vietnam Metro…</div>}><Routes>
    <Route element={<PublicLayout />}><Route index element={<PublicHome />} />
      <Route path="network" element={<PublicInfoPage title="Khám phá mạng lưới Metro" description="Tìm tuyến, nhà ga và thông tin kết nối." />} />
      <Route path="service-status" element={<PublicInfoPage title="Thông tin vận hành" description="Theo dõi tình trạng phục vụ Metro." />} />
      <Route path="fare" element={<PublicInfoPage title="Tra cứu giá vé" description="Xem các loại vé và chính sách giá." />} />
    </Route>
    <Route element={<AuthLayout />}><Route path="auth/login" element={<AuthEntryPage />} /><Route path="auth/register" element={<AuthEntryPage />} /><Route path="auth/verify-email" element={<AuthEntryPage />} /></Route>
    {shellRoutes.map(({ path, kind, roles, home }) => <Route key={path} path={path} element={<GuardedShell roles={roles} kind={kind} />}>
      {home && <Route index element={<Navigate to={home} replace />} />}<Route path="*" element={<WorkspaceRoute />} />
    </Route>)}
    <Route path="unauthorized" element={<UnauthorizedPage />} /><Route path="*" element={<NotFoundPage />} />
  </Routes></Suspense></ConfigProvider>;
}
