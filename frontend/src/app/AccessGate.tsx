import { useEffect, useState } from 'react';
import { Result, Spin } from 'antd';
import { useSessionStore, type MetroRole } from './session-store';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ResourceState } from '../shared/ui/ResourceState';

const PROFILE_TIMEOUT_MS = 15_000;

type AccessGateProps = {
  roles: MetroRole[];
  children: React.ReactNode;
};

export function AccessGate({ roles, children }: AccessGateProps) {
  const location = useLocation();
  const { accessToken, user, profileLoading, clearSession } = useSessionStore();
  const [timedOutToken, setTimedOutToken] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || user || !profileLoading) return;
    const timer = window.setTimeout(() => setTimedOutToken(accessToken), PROFILE_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [accessToken, user, profileLoading]);

  if (!accessToken) {
    return <Navigate to="/auth/login" replace state={{ returnTo: location.pathname }} />;
  }

  // Keep the shell hidden while FE-02 resolves the profile, but bound the spinner.
  if (!user) {
    if (profileLoading && timedOutToken !== accessToken) {
      return <Spin className="route-loading" size="large" aria-label="Đang khôi phục phiên" />;
    }
    return <main className="system-state">
      <ResourceState status="error" title="Không thể tải hồ sơ phiên" description="Phiên đăng nhập hết hạn hoặc chưa sẵn sàng." />
      <Link className="button button-primary" to="/auth/login" onClick={clearSession}>Đăng nhập lại</Link>
    </main>;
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
