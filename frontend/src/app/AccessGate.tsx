import { Result, Spin } from 'antd';
import { useSessionStore, type MetroRole } from './session-store';
import { Link, Navigate, useLocation } from 'react-router-dom';

type AccessGateProps = {
  roles: MetroRole[];
  children: React.ReactNode;
};

export function AccessGate({ roles, children }: AccessGateProps) {
  const location = useLocation();
  const { accessToken, user, profileLoading, clearSession } = useSessionStore();

  if (!accessToken) {
    return <Navigate to="/auth/login" replace state={{ returnTo: location.pathname }} />;
  }

  // Keep the shell hidden while FE-02 resolves the profile; never spin forever on failure.
  if (!user) {
    if (profileLoading) return <Spin className="route-loading" size="large" aria-label="Đang khôi phục phiên" />;
    return <main className="system-state"><Result status="error" title="Không thể tải hồ sơ phiên" subTitle="Vui lòng đăng nhập lại để tiếp tục." extra={<Link className="button button-primary" to="/auth/login" onClick={clearSession}>Đăng nhập lại</Link>} /></main>;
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
