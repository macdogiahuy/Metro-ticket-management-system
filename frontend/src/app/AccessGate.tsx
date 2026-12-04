import { useEffect } from 'react';
import { Button, Result, Spin } from 'antd';
import { useSessionStore, type MetroRole, type SessionUser } from './session-store';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ResourceState } from '../shared/ui/ResourceState';
import { useQuery } from '@tanstack/react-query';
import apiClient from '../lib/axios';
import { queryKeys } from '../lib/query-client';

type AccessGateProps = {
  roles: MetroRole[];
  children: React.ReactNode;
};

export function AccessGate({ roles, children }: AccessGateProps) {
  const location = useLocation();
  const { accessToken, user, setUser, clearSession } = useSessionStore();
  const profileQuery = useQuery({
    queryKey: queryKeys.session,
    queryFn: async () => (await apiClient.get<SessionUser>('/api/v1/auth/me')).data,
    enabled: Boolean(accessToken) && !user,
    retry: false,
  });
  const resolvedUser = user ?? profileQuery.data ?? null;

  useEffect(() => {
    if (profileQuery.data && !user) setUser(profileQuery.data);
  }, [profileQuery.data, setUser, user]);

  if (!accessToken) {
    return <Navigate to="/login" replace state={{ returnTo: `${location.pathname}${location.search}` }} />;
  }

  // Keep the shell hidden while FE-02 resolves the profile, but bound the spinner.
  if (!resolvedUser) {
    if (profileQuery.isLoading) {
      return <Spin className="route-loading" size="large" aria-label="Đang khôi phục phiên" />;
    }
    return <main className="system-state">
      <ResourceState status="error" title="Không thể tải hồ sơ phiên" description="Phiên đăng nhập hết hạn hoặc chưa sẵn sàng." />
      <Button className="button button-primary" onClick={() => void profileQuery.refetch()} loading={profileQuery.isFetching}>Thử lại</Button>
      <Link className="button button-primary" to="/login" onClick={clearSession}>Đăng nhập lại</Link>
    </main>;
  }

  if (!roles.some((role) => resolvedUser.roles.includes(role))) {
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
