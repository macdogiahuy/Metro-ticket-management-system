import {
  ArrowRightOutlined,
  ClockCircleOutlined,
  EnvironmentOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { Card, Input, Tag } from 'antd';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { ResourceState } from '../shared/ui/ResourceState';

const routeNames: Record<string, { title: string; description: string; group: string }> = {
  '/network': { title: 'Khám phá mạng lưới Metro', description: 'Tìm tuyến, nhà ga và thông tin dịch vụ trên toàn mạng lưới.', group: 'Mạng lưới' },
  '/service-status': { title: 'Thông tin vận hành', description: 'Theo dõi tình trạng phục vụ và thông báo mới nhất.', group: 'Mạng lưới' },
  '/fare': { title: 'Tra cứu giá vé', description: 'Xem sản phẩm vé và chính sách giá trước khi khởi hành.', group: 'Mạng lưới' },
  '/auth/login': { title: 'Đăng nhập', description: 'Truy cập vé và thông tin hành trình của bạn.', group: 'Tài khoản' },
  '/auth/register': { title: 'Tạo tài khoản', description: 'Đăng ký để quản lý vé và các chuyến đi.', group: 'Tài khoản' },
  '/auth/verify-email': { title: 'Xác minh email', description: 'Hoàn tất xác minh để bảo vệ tài khoản Metro.', group: 'Tài khoản' },
};

export function PublicLayout() {
  return (
    <div className="public-layout">
      <header className="public-header">
        <Link className="brand" to="/" aria-label="Vietnam Metro - trang chủ">
          <span className="brand-mark" aria-hidden="true">M</span>
          <span className="brand-name">VIETNAM <b>METRO</b></span>
        </Link>
        <nav className="public-nav" aria-label="Điều hướng chính">
          <Link to="/network">Mạng lưới</Link>
          <Link to="/fare">Giá vé</Link>
          <Link to="/service-status">Tình trạng vận hành</Link>
        </nav>
        <div className="public-actions">
          <Link className="login-link" to="/auth/login">Đăng nhập</Link>
          <Link className="button button-primary" to="/auth/register">Tạo tài khoản <ArrowRightOutlined /></Link>
        </div>
      </header>
      <main className="public-main"><Outlet /></main>
      <footer className="public-footer">
        <span>Vietnam Metro</span><span>Hành trình thành phố, kết nối dễ dàng.</span><Link to="/service-status">Tình trạng dịch vụ</Link>
      </footer>
    </div>
  );
}

export function PublicHome() {
  return (
    <>
      <section className="hero-section">
        <div className="hero-copy">
          <Tag className="hero-tag" icon={<ThunderboltOutlined />}>DI CHUYỂN THÔNG MINH</Tag>
          <h1>Chạm nhịp hiện đại<br /><span>kết nối mọi hành trình.</span></h1>
          <p>Tìm tuyến phù hợp, tra cứu giá vé và chuẩn bị chuyến đi Metro của bạn trong một nơi.</p>
          <div className="hero-actions">
            <Link className="button button-light" to="/network">Khám phá mạng lưới <ArrowRightOutlined /></Link>
            <Link className="hero-secondary" to="/fare">Tra cứu giá vé</Link>
          </div>
          <div className="hero-trust"><SafetyCertificateOutlined /> Thông tin hành trình rõ ràng, dễ tra cứu</div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orbit orbit-one" /><div className="orbit orbit-two" />
          <div className="metro-card"><span className="metro-card-label">VIETNAM METRO</span><strong>Hà Nội</strong><div className="metro-line"><i /><i /><i /><i /><i /></div><span className="card-caption">Kết nối hành trình của bạn</span></div>
          <div className="floating-chip chip-station"><EnvironmentOutlined /><span>12 nhà ga</span></div>
          <div className="floating-chip chip-time"><ClockCircleOutlined /><span>Mỗi ngày</span></div>
        </div>
      </section>
      <section className="journey-section page-wrap">
        <div className="section-heading"><div><div className="eyebrow">BẮT ĐẦU HÀNH TRÌNH</div><h2>Bạn muốn đi đâu hôm nay?</h2></div><Link to="/network">Xem mạng lưới <ArrowRightOutlined /></Link></div>
        <Card className="journey-card" variant="borderless">
          <div className="journey-field"><span>Ga đi</span><Input disabled size="large" prefix={<EnvironmentOutlined />} placeholder="Chọn ga khởi hành" /></div>
          <div className="journey-swap" aria-hidden="true">↔</div>
          <div className="journey-field"><span>Ga đến</span><Input disabled size="large" prefix={<EnvironmentOutlined />} placeholder="Chọn ga đến" /></div>
          <Link className="button button-primary journey-cta" to="/network"><SearchOutlined />Mở mạng lưới</Link>
        </Card>
        <div className="feature-row">
          <FeatureCard icon={<EnvironmentOutlined />} title="Khám phá tuyến Metro" text="Xem các tuyến, nhà ga và kết nối thuận tiện." />
          <FeatureCard icon={<WalletOutlined />} title="Chủ động giá vé" text="Tra cứu thông tin vé trước khi bắt đầu chuyến đi." />
          <FeatureCard icon={<SafetyCertificateOutlined />} title="Quản lý vé dễ dàng" text="Lưu hành trình và vé của bạn trong tài khoản." />
        </div>
      </section>
    </>
  );
}

function FeatureCard({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return <Card className="feature-card" variant="borderless"><div className="feature-icon">{icon}</div><h3>{title}</h3><p>{text}</p></Card>;
}

function WalletOutlined() {
  return <span className="wallet-glyph" aria-hidden="true">₫</span>;
}

export function AuthLayout() {
  return (
    <div className="auth-layout">
      <aside className="auth-art">
        <Link className="brand brand-on-dark" to="/"><span className="brand-mark">M</span><span className="brand-name">VIETNAM <b>METRO</b></span></Link>
        <div className="auth-art-copy"><div className="eyebrow">ĐI CÙNG NHỊP SỐNG MỚI</div><h1>Hành trình của bạn,<br />theo cách dễ dàng.</h1><p>Quản lý chuyến đi và vé Metro tại một nơi.</p><div className="auth-route-line"><i /><i /><i /><i /></div></div>
        <span className="auth-art-foot">Kết nối mỗi ngày</span>
      </aside>
      <main className="auth-main">
        <Link className="back-home" to="/">← Trang chủ</Link>
        <Outlet />
        <span className="auth-legal">Bằng việc tiếp tục, bạn đồng ý với các điều khoản sử dụng dịch vụ.</span>
      </main>
    </div>
  );
}

export function AuthEntryPage() {
  const location = useLocation();
  const page = routeNames[location.pathname] ?? routeNames['/auth/login'];
  const isRegister = location.pathname === '/auth/register';
  return (
    <div className="auth-card">
      <div className="eyebrow">{page.group}</div><h2>{page.title}</h2><p>{page.description}</p>
      <div className="auth-placeholder"><div className="placeholder-icon"><SafetyCertificateOutlined /></div><strong>Khung tài khoản đã sẵn sàng</strong><span>Biểu mẫu và xử lý phiên sẽ được nối trong FE-02.</span></div>
      <div className="auth-switch">{isRegister ? <>Đã có tài khoản? <Link to="/auth/login">Đăng nhập</Link></> : <>Chưa có tài khoản? <Link to="/auth/register">Đăng ký</Link></>}</div>
    </div>
  );
}

export function PublicInfoPage({ title, description }: { title: string; description: string }) {
  return (
    <section className="public-subpage page-wrap">
      <div className="eyebrow">Mạng lưới</div><h1>{title}</h1><p className="lead">{description}</p>
      <Card className="placeholder-card" variant="borderless">
        <div className="placeholder-icon"><EnvironmentOutlined /></div>
        <h2>Khu vực đang được hoàn thiện</h2>
        <p>Nội dung sẽ được nối với API và hoàn thiện trong task chức năng tương ứng.</p>
        <Tag color="gold">Khung FE-01</Tag>
      </Card>
    </section>
  );
}

const workspaceTitles: Record<string, string> = {
  app: 'Vé của tôi', bookings: 'Đơn hàng & đặt vé', tickets: 'Vé của tôi', consents: 'Đồng ý mua vé',
  payments: 'Lịch sử thanh toán', orders: 'Lịch sử đơn hàng', refunds: 'Yêu cầu hoàn tiền', 'ticket-changes': 'Yêu cầu đổi vé',
  profile: 'Hồ sơ cá nhân', eligibility: 'Hồ sơ ưu tiên', staff: 'Soát vé tại cổng', gate: 'Soát vé tại cổng',
  lookup: 'Tra cứu vé', 'qr-support': 'Hỗ trợ QR', admin: 'Tổng quan vận hành', accounts: 'Quản lý tài khoản',
  fares: 'Sản phẩm & giá vé', network: 'Tuyến & nhà ga', schedules: 'Lịch & chuyến', operations: 'Vận hành', reports: 'Báo cáo',
};

export function WorkspaceRoute() {
  const location = useLocation();
  const slug = location.pathname.split('/').filter(Boolean).at(-1) ?? 'app';
  const title = workspaceTitles[slug] ?? 'Không gian làm việc';
  return (
    <section className="page-wrap workspace-page">
      <div className="breadcrumb">Không gian làm việc <span>›</span> {title}</div>
      <div className="page-title-row"><div><div className="eyebrow">VIETNAM METRO</div><h1>{title}</h1><p className="lead">Khu vực chức năng sẽ được triển khai trong task FE tương ứng.</p></div></div>
      <Card className="workspace-placeholder" variant="borderless">
        <div className="placeholder-icon"><ClockCircleOutlined /></div>
        <h2>Khung trang đã sẵn sàng</h2>
        <p>Điều hướng và bố cục dùng chung đã hoạt động.</p>
        <ResourceState status="success" title="Khung FE-01 hoạt động" description="Các luồng nghiệp vụ sẽ được nối từ task FE tương ứng." />
      </Card>
    </section>
  );
}

export function NotFoundPage() {
  return <main className="system-state"><div className="eyebrow">404</div><h1>Không tìm thấy trang</h1><p>Đường dẫn này chưa tồn tại hoặc đã được thay đổi.</p><Link className="button button-primary" to="/">Về trang chủ</Link></main>;
}
