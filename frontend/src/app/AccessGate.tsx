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
  const { accessToken, user, sessionVersion, setUser, clearSession } = useSessionStore();
  const profileQuery = useQuery({
    queryKey: [...queryKeys.session, sessionVersion],
    queryFn: async ({ signal }) => (await apiClient.get<SessionUser>('/api/v1/auth/me', { signal })).data,
    enabled: Boolean(accessToken) && !user,
    retry: false,
  });
  const resolvedUser = user ?? profileQuery.data ?? null;

  useEffect(() => {
    if (accessToken && profileQuery.data && !user) setUser(profileQuery.data);
  }, [accessToken, profileQuery.data, setUser, user]);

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

  // Holding Admin/StationStaff is not enough: operator-scoped endpoints resolve the actor through
  // metro.operator_accounts and answer 403 OPERATOR_FORBIDDEN without an ACTIVE membership. Stop here
  // with an actionable message instead of rendering a workspace where every request fails.
  const needsOperator = roles.some((role) => role === 'Admin' || role === 'StationStaff');
  if (needsOperator && resolvedUser.operatorMember === false) {
    return <main className="system-state">
      <ResourceState
        status="error"
        title="Tài khoản chưa thuộc nhà vận hành nào"
        description="Vai trò đã được cấp nhưng tài khoản chưa có tư cách thành viên đang hoạt động tại một nhà vận hành, nên mọi dữ liệu vận hành đều bị từ chối. Liên hệ quản trị viên để gán lại vai trò."
      />
      <Link className="button button-primary" to="/login" onClick={clearSession}>Đăng nhập lại</Link>
    </main>;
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
