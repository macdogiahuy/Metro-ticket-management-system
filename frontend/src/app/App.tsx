import { lazy, Suspense, useMemo } from 'react';
import { App as AntApp, ConfigProvider } from 'antd';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { AccessGate, UnauthorizedPage } from './AccessGate';
import { AppMessageBridge } from '../lib/antd-feedback';
import type { MetroRole } from './session-store';

const AppShell = lazy(() => import('../layouts/AppShell').then(({ AppShell }) => ({ default: AppShell })));
const NotFoundPage = lazy(() => import('../pages/Pages').then(({ NotFoundPage }) => ({ default: NotFoundPage })));
const FigmaPublicShell = lazy(() => import('../features/metro/FigmaPublicPages').then(({ FigmaPublicShell }) => ({ default: FigmaPublicShell })));
const FigmaHomePage = lazy(() => import('../features/metro/FigmaPublicPages').then(({ FigmaHomePage }) => ({ default: FigmaHomePage })));
const FigmaMapPage = lazy(() => import('../features/metro/FigmaPublicPages').then(({ FigmaMapPage }) => ({ default: FigmaMapPage })));
const FigmaRoutesPage = lazy(() => import('../features/metro/FigmaPublicPages').then(({ FigmaRoutesPage }) => ({ default: FigmaRoutesPage })));
const FigmaPlannerPage = lazy(() => import('../features/metro/FigmaPublicPages').then(({ FigmaPlannerPage }) => ({ default: FigmaPlannerPage })));
const FigmaTicketsPage = lazy(() => import('../features/metro/FigmaPublicPages').then(({ FigmaTicketsPage }) => ({ default: FigmaTicketsPage })));
const FigmaStationsPage = lazy(() => import('../features/metro/FigmaPublicPages').then(({ FigmaStationsPage }) => ({ default: FigmaStationsPage })));
const FigmaNewsPage = lazy(() => import('../features/metro/FigmaPublicPages').then(({ FigmaNewsPage }) => ({ default: FigmaNewsPage })));
const FigmaGuidePage = lazy(() => import('../features/metro/FigmaPublicPages').then(({ FigmaGuidePage }) => ({ default: FigmaGuidePage })));
const FigmaSupportPage = lazy(() => import('../features/metro/FigmaPublicPages').then(({ FigmaSupportPage }) => ({ default: FigmaSupportPage })));
const FigmaLoginPage = lazy(() => import('../features/metro/FigmaPublicPages').then(({ FigmaLoginPage }) => ({ default: FigmaLoginPage })));
const BookingWizard = lazy(() => import('../features/booking/BookingWizard').then(({ BookingWizard }) => ({ default: BookingWizard })));
const MyTicketsPage = lazy(() => import('../features/tickets/MyTicketsPage').then(({ MyTicketsPage }) => ({ default: MyTicketsPage })));
const BookingsWorkspace = lazy(() => import('../features/bookings/PassengerWorkspaces').then(({ BookingsWorkspace }) => ({ default: BookingsWorkspace })));
const ConsentsWorkspace = lazy(() => import('../features/bookings/PassengerWorkspaces').then(({ ConsentsWorkspace }) => ({ default: ConsentsWorkspace })));
const HistoryWorkspace = lazy(() => import('../features/tickets/HistoryWorkspace').then(({ HistoryWorkspace }) => ({ default: HistoryWorkspace })));
const RefundsWorkspace = lazy(() => import('../features/bookings/PassengerWorkspaces').then(({ RefundsWorkspace }) => ({ default: RefundsWorkspace })));
const TicketChangesWorkspace = lazy(() => import('../features/bookings/PassengerWorkspaces').then(({ TicketChangesWorkspace }) => ({ default: TicketChangesWorkspace })));
const ProfileWorkspace = lazy(() => import('../features/bookings/PassengerWorkspaces').then(({ ProfileWorkspace }) => ({ default: ProfileWorkspace })));
const EligibilityWorkspace = lazy(() => import('../features/bookings/PassengerWorkspaces').then(({ EligibilityWorkspace }) => ({ default: EligibilityWorkspace })));
const GateScannerWorkspace = lazy(() => import('../features/staff/StaffWorkspaces').then(({ GateScannerWorkspace }) => ({ default: GateScannerWorkspace })));
const StaffLookupWorkspace = lazy(() => import('../features/staff/StaffWorkspaces').then(({ StaffLookupWorkspace }) => ({ default: StaffLookupWorkspace })));
const StaffQrSupportWorkspace = lazy(() => import('../features/staff/StaffWorkspaces').then(({ StaffQrSupportWorkspace }) => ({ default: StaffQrSupportWorkspace })));
const AdminReportsWorkspace = lazy(() => import('../features/dashboard/AdminWorkspaces').then(({ AdminReportsWorkspace }) => ({ default: AdminReportsWorkspace })));
const AdminEligibilityReviewsWorkspace = lazy(() => import('../features/dashboard/AdminWorkspaces').then(({ AdminEligibilityReviewsWorkspace }) => ({ default: AdminEligibilityReviewsWorkspace })));
const AdminAccountsWorkspace = lazy(() => import('../features/dashboard/AdminWorkspaces').then(({ AdminAccountsWorkspace }) => ({ default: AdminAccountsWorkspace })));
const AdminNetworkWorkspace = lazy(() => import('../features/dashboard/AdminWorkspaces').then(({ AdminNetworkWorkspace }) => ({ default: AdminNetworkWorkspace })));
const AdminCatalogWorkspace = lazy(() => import('../features/dashboard/AdminWorkspaces').then(({ AdminCatalogWorkspace }) => ({ default: AdminCatalogWorkspace })));
const AdminOperationsWorkspace = lazy(() => import('../features/dashboard/AdminWorkspaces').then(({ AdminOperationsWorkspace }) => ({ default: AdminOperationsWorkspace })));
const AdminNoticesWorkspace = lazy(() => import('../features/dashboard/admin/AdminNotices').then(({ AdminNoticesWorkspace }) => ({ default: AdminNoticesWorkspace })));
const AdminEscalationsWorkspace = lazy(() => import('../features/dashboard/AdminWorkspaces').then(({ AdminEscalationsWorkspace }) => ({ default: AdminEscalationsWorkspace })));
const WorkspaceRoute = lazy(() => import('../pages/Pages').then(({ WorkspaceRoute }) => ({ default: WorkspaceRoute })));

const shellRoutes: { path: string; kind: 'passenger' | 'staff' | 'admin'; roles: MetroRole[]; home?: string }[] = [
  { path: 'app', kind: 'passenger', roles: ['Passenger'], home: 'tickets' },
  { path: 'staff', kind: 'staff', roles: ['StationStaff', 'Admin'], home: 'gate' },
  { path: 'admin', kind: 'admin', roles: ['Admin'], home: 'accounts' },
];

function GuardedShell({ roles, kind }: { roles: MetroRole[]; kind: 'passenger' | 'staff' | 'admin' }) {
  return <AccessGate roles={roles}><AppShell kind={kind} /></AccessGate>;
}

function BookingRoute() {
  const navigate = useNavigate();
  return (
    <BookingWizard
      onRequireAuth={() => navigate('/login', { state: { returnTo: '/booking' } })}
    />
  );
}

export default function App() {
  const theme = useMemo(() => {
    const styles = getComputedStyle(document.documentElement);
    const token = (name: string) => styles.getPropertyValue(name).trim();
    return { token: {
      colorPrimary: token('--color-brand'), colorSuccess: token('--color-success'), colorWarning: token('--color-warning'),
      colorError: token('--color-danger'), colorInfo: token('--color-info'), colorText: token('--color-text'),
      colorTextSecondary: token('--color-text-muted'), colorTextDescription: token('--color-text-muted'), colorTextTertiary: token('--color-text-muted'), colorTextPlaceholder: token('--color-text-muted'), colorBorder: token('--color-border'),
      colorBgContainer: token('--color-surface'), colorBgLayout: token('--color-bg'),
      borderRadius: Number.parseFloat(token('--radius-md')), controlHeight: Number.parseFloat(token('--control-height')),
      fontFamily: token('--font-sans'),
    }, components: {
      Button: { primaryShadow: token('--shadow-auth-button'), borderRadius: Number.parseFloat(token('--radius-pill')) },
      Card: { borderRadiusLG: Number.parseFloat(token('--radius-lg')) },
      Input: { activeShadow: token('--shadow-focus') },
    } };
  }, []);

  return <ConfigProvider theme={theme}><AntApp><AppMessageBridge /><Suspense fallback={<div className="route-loading" role="status">Đang tải Vietnam Metro…</div>}><Routes>
    <Route element={<FigmaPublicShell />}>
      <Route index element={<FigmaHomePage />} />
      <Route path="network" element={<FigmaMapPage />} />
      <Route path="map" element={<FigmaMapPage />} />
      <Route path="routes" element={<FigmaRoutesPage />} />
      <Route path="journeys" element={<FigmaPlannerPage />} />
      <Route path="planner" element={<FigmaPlannerPage />} />
      <Route path="fare" element={<FigmaTicketsPage />} />
      <Route path="tickets" element={<FigmaTicketsPage />} />
      <Route path="stations" element={<FigmaStationsPage />} />
      <Route path="service-status" element={<FigmaNewsPage />} />
      <Route path="news" element={<FigmaNewsPage />} />
      <Route path="guide" element={<FigmaGuidePage />} />
      <Route path="support" element={<FigmaSupportPage />} />
      <Route path="login" element={<FigmaLoginPage />} />
      <Route path="booking" element={<BookingRoute />} />
    </Route>
    {shellRoutes.map(({ path, kind, roles, home }) => <Route key={path} path={path} element={<GuardedShell roles={roles} kind={kind} />}>
      {home && <Route index element={<Navigate to={home} replace />} />}
      {kind === 'passenger' && <>
        <Route path="tickets" element={<MyTicketsPage />} />
        <Route path="bookings" element={<BookingsWorkspace />} />
        <Route path="consents" element={<ConsentsWorkspace />} />
        <Route path="orders" element={<HistoryWorkspace mode="orders" />} />
        <Route path="payments" element={<HistoryWorkspace mode="payments" />} />
        <Route path="refunds" element={<RefundsWorkspace />} />
        <Route path="ticket-changes" element={<TicketChangesWorkspace />} />
        <Route path="profile" element={<ProfileWorkspace />} />
        <Route path="eligibility" element={<EligibilityWorkspace />} />
      </>}
      {kind === 'staff' && <>
        <Route path="gate" element={<GateScannerWorkspace />} />
        <Route path="lookup" element={<StaffLookupWorkspace />} />
        <Route path="gate/qr-support" element={<StaffQrSupportWorkspace />} />
      </>}
      {kind === 'admin' && <>
        <Route path="accounts" element={<AdminAccountsWorkspace />} />
        <Route path="passengers" element={<AdminAccountsWorkspace focusPassenger />} />
        <Route path="eligibility-reviews" element={<AdminEligibilityReviewsWorkspace />} />
        <Route path="network" element={<AdminNetworkWorkspace />} />
        <Route path="products" element={<AdminCatalogWorkspace tab="products" />} />
        <Route path="fares" element={<AdminCatalogWorkspace tab="fares" />} />
        <Route path="eligibility" element={<AdminCatalogWorkspace tab="eligibility" />} />
        <Route path="schedules" element={<AdminOperationsWorkspace mode="schedules" />} />
        <Route path="operations" element={<AdminOperationsWorkspace mode="operations" />} />
        <Route path="notices" element={<AdminNoticesWorkspace />} />
        <Route path="gate-escalations" element={<AdminEscalationsWorkspace />} />
        <Route path="reports" element={<AdminReportsWorkspace />} />
      </>}
      <Route path="*" element={<WorkspaceRoute />} />
    </Route>)}
    <Route path="unauthorized" element={<UnauthorizedPage />} /><Route path="*" element={<NotFoundPage />} />
  </Routes></Suspense></AntApp></ConfigProvider>;
}
