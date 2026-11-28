import { Result, Spin } from 'antd';
import { useSessionStore, type MetroRole } from './session-store';
import { Link, Navigate, useLocation } from 'react-router-dom';

type AccessGateProps = {
  roles: MetroRole[];
  children: React.ReactNode;
};

export function AccessGate({ roles, children }: AccessGateProps) {
  const location = useLocation();
  const { accessToken, user } = useSessionStore();

  if (!accessToken) {
    return <Navigate to="/auth/login" replace state={{ returnTo: location.pathname }} />;
  }

  // A token without a resolved /auth/me profile is not enough to choose a shell.
  if (!user) {
    return <Spin className="route-loading" size="large" aria-label="Đang khôi phục phiên" />;
  }

  if (!roles.some((role) => user.roles.includes(role))) {
    return <Navigate to="/unauthorized" replace state={{ from: location.pathname }} />;
  }

  return children;
}

export function UnauthorizedPage() {
  return (
    <main className="system-state">
      <Result
        status="403"
        title="Bạn không có quyền truy cập"
        subTitle="Tài khoản hiện tại không được phép mở trang này."
        extra={<Link className="button button-primary" to="/">Quay lại an toàn</Link>}
      />
    </main>
  );
}
