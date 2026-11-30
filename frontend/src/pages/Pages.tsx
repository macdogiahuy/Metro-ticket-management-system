import { Card } from 'antd';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { ResourceState } from '../shared/ui/ResourceState';
import pageCopy from './page-copy.json';

export function PublicLayout() {
  return <div className="public-layout">
    <a className="skip-link" href="#public-main">Bỏ qua điều hướng</a>
    <header className="public-header"><Link className="brand" to="/" aria-label="Vietnam Metro - trang chủ"><span className="brand-mark">M</span><span className="brand-name">VIETNAM <b>METRO</b></span></Link>
      <nav className="public-nav" aria-label="Điều hướng chính"><Link to="/network">Mạng lưới</Link><Link to="/fare">Giá vé</Link><Link to="/service-status">Vận hành</Link></nav>
      <div className="public-actions"><Link to="/auth/login">Đăng nhập</Link><Link className="button button-primary" to="/auth/register">Tạo tài khoản</Link></div>
    </header><main id="public-main" className="public-main" tabIndex={-1}><Outlet /></main>
  </div>;
}

export function PublicHome() {
  return <section className="page-wrap public-subpage"><div className="eyebrow">VIETNAM METRO</div>
    <h1>Chạm nhịp hiện đại, kết nối mọi hành trình.</h1><p className="lead">Tra cứu mạng lưới và thông tin vé Metro.</p>
    <Link className="button button-primary" to="/network">Khám phá mạng lưới</Link>
  </section>;
}

export function AuthLayout() {
  return <div className="auth-layout"><aside className="auth-art"><Link className="brand brand-on-dark" to="/">VIETNAM METRO</Link>
    <h1>Hành trình của bạn, theo cách dễ dàng.</h1></aside><main className="auth-main"><Link to="/">← Trang chủ</Link><Outlet /></main>
  </div>;
}

export function AuthEntryPage() {
  const { pathname } = useLocation();
  const [title, description] = pageCopy.routes[pathname as keyof typeof pageCopy.routes] ?? pageCopy.routes['/auth/login'];
  return <Card className="auth-card" variant="borderless"><div className="eyebrow">Tài khoản</div>
    <h2>{title}</h2><p>{description}</p><ResourceState status="empty" title="Khung tài khoản FE-01" description="Biểu mẫu và xác thực sẽ nối trong FE-02." />
    <Link to={pathname === '/auth/register' ? '/auth/login' : '/auth/register'}>{pathname === '/auth/register' ? 'Đăng nhập' : 'Tạo tài khoản'}</Link>
  </Card>;
}

export function PublicInfoPage({ title, description }: { title: string; description: string }) {
  return <section className="page-wrap public-subpage"><div className="eyebrow">Mạng lưới</div><h1>{title}</h1>
    <p className="lead">{description}</p><ResourceState status="empty" title="Chưa có dữ liệu" description="Nội dung sẽ nối với API trong task chức năng." />
  </section>;
}

export function WorkspaceRoute() {
  const slug = useLocation().pathname.split('/').filter(Boolean).at(-1) ?? 'app';
  const title = pageCopy.workspace[slug as keyof typeof pageCopy.workspace] ?? 'Không gian làm việc';
  return <section className="page-wrap workspace-page"><div className="eyebrow">VIETNAM METRO</div><h1>{title}</h1>
    <ResourceState status="empty" title="Khung FE-01 sẵn sàng" description="Nghiệp vụ sẽ được nối ở task tương ứng." />
  </section>;
}

export function NotFoundPage() {
  return <main className="system-state"><h1>Không tìm thấy trang</h1><Link to="/">Về trang chủ</Link></main>;
}
