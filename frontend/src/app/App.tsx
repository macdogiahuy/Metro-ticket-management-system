import { lazy, Suspense, useMemo } from 'react';
import { ConfigProvider } from 'antd';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AccessGate, UnauthorizedPage } from './AccessGate';
import type { MetroRole } from './session-store';

const AppShell = lazy(() => import('../layouts/AppShell').then(({ AppShell }) => ({ default: AppShell })));
const NotFoundPage = lazy(() => import('../pages/Pages').then(({ NotFoundPage }) => ({ default: NotFoundPage })));
const PublicHome = lazy(() => import('../pages/Pages').then(({ PublicHome }) => ({ default: PublicHome })));
const PublicLayout = lazy(() => import('../pages/Pages').then(({ PublicLayout }) => ({ default: PublicLayout })));
const NetworkMapPage = lazy(() => import('../features/metro/PublicScreens').then(({ NetworkMapPage }) => ({ default: NetworkMapPage })));
const JourneyPlannerPage = lazy(() => import('../features/metro/PublicScreens').then(({ JourneyPlannerPage }) => ({ default: JourneyPlannerPage })));
const ServiceStatusPage = lazy(() => import('../features/metro/PublicScreens').then(({ ServiceStatusPage }) => ({ default: ServiceStatusPage })));
const AuthPage = lazy(() => import('../features/metro/PublicScreens').then(({ AuthPage }) => ({ default: AuthPage })));
const MyTicketsPage = lazy(() => import('../features/metro/PublicScreens').then(({ MyTicketsPage }) => ({ default: MyTicketsPage })));
const WorkspaceRoute = lazy(() => import('../pages/Pages').then(({ WorkspaceRoute }) => ({ default: WorkspaceRoute })));

const shellRoutes: { path: string; kind: 'passenger' | 'staff' | 'admin'; roles: MetroRole[]; home?: string }[] = [
  { path: 'app', kind: 'passenger', roles: ['Passenger'], home: 'tickets' },
  { path: 'staff', kind: 'staff', roles: ['StationStaff', 'Admin'], home: 'gate' },
  { path: 'admin', kind: 'admin', roles: ['Admin'], home: 'accounts' },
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
      <Route path="network" element={<NetworkMapPage />} />
      <Route path="journeys" element={<JourneyPlannerPage />} />
      <Route path="fare" element={<JourneyPlannerPage />} />
      <Route path="service-status" element={<ServiceStatusPage />} />
      <Route path="login" element={<AuthPage />} />
    </Route>
    {shellRoutes.map(({ path, kind, roles, home }) => <Route key={path} path={path} element={<GuardedShell roles={roles} kind={kind} />}>
      {home && <Route index element={<Navigate to={home} replace />} />}
      {kind === 'passenger' && <Route path="tickets" element={<MyTicketsPage />} />}
      <Route path="*" element={<WorkspaceRoute />} />
    </Route>)}
    <Route path="unauthorized" element={<UnauthorizedPage />} /><Route path="*" element={<NotFoundPage />} />
  </Routes></Suspense></ConfigProvider>;
}
