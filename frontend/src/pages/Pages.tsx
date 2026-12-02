import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ResourceState } from '../shared/ui/ResourceState';
import { LiveSummary } from '../features/metro/PublicScreens';
import pageCopy from './page-copy.json';

export function PublicLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const links = [['/network', 'Bản đồ Metro'], ['/journeys', 'Tuyến đường'], ['/fare', 'Giá vé'], ['/service-status', 'Tình trạng']];
  return <div className="public-layout"><a className="skip-link" href="#public-main">Bỏ qua điều hướng</a>
    <header className="public-header"><Link className="brand" to="/" aria-label="Vietnam Metro - trang chủ"><span className="brand-mark"><img src="/metro-brand-mark.svg" alt="" aria-hidden="true" /></span><span className="brand-name">VIETNAM <b>METRO</b></span></Link>
      <button className="public-menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="public-navigation" onClick={() => setMenuOpen(!menuOpen)}><span aria-hidden="true">☰</span><span>Menu</span></button>
      <nav className="public-nav" id="public-navigation" data-open={menuOpen} aria-label="Điều hướng chính">{links.map(([to, label]) => <NavLink key={to} to={to} aria-label={label} onClick={() => setMenuOpen(false)}>{label}</NavLink>)}</nav>
      <div className="public-actions"><NavLink to="/login">Đăng nhập</NavLink></div>
    </header><main id="public-main" className="public-main" tabIndex={-1}><Outlet /></main>
    <footer className="public-footer"><Link className="brand brand-on-dark" to="/" aria-label="Vietnam Metro - trang chủ"><span className="brand-mark"><img src="/metro-brand-mark.svg" alt="" aria-hidden="true" /></span><span className="brand-name">VIETNAM <b>METRO</b></span></Link><span>Kết nối Việt Nam — Kết nối mọi hành trình</span><NavLink to="/service-status">Cập nhật vận hành</NavLink></footer>
  </div>;
}

export function PublicHome() {
  return <><section className="page-wrap public-home-hero"><div className="home-copy"><div className="eyebrow">KẾT NỐI VIỆT NAM</div><h1>Chạm nhịp hiện đại,<br /><span>kết nối mọi hành trình.</span></h1>
    <p className="lead">Khám phá mạng lưới Metro Việt Nam, tra cứu tuyến đường và lựa chọn hành trình phù hợp.</p>
    <div className="public-home-actions"><Link className="button button-primary" to="/network">Khám phá bản đồ <span aria-hidden="true">→</span></Link><Link className="button button-secondary" to="/journeys">Lập kế hoạch <span aria-hidden="true">↗</span></Link></div>
    <div className="home-route-note"><span aria-hidden="true">● ━ ● ━ ●</span> Di chuyển thuận tiện trong thành phố</div></div>
    <figure className="home-visual"><img src="/metro-home-hero.png" alt="Tàu metro chạy trên cao giữa cảnh quan Hà Nội lúc hoàng hôn" fetchPriority="high" decoding="async" /><figcaption><span>HÀ NỘI · VIỆT NAM</span><span aria-hidden="true">01 / KẾT NỐI</span></figcaption></figure>
  </section><section className="page-wrap public-shortcuts" aria-labelledby="shortcut-heading"><div className="shortcut-heading"><div><div className="eyebrow">BẮT ĐẦU HÀNH TRÌNH</div><h2 id="shortcut-heading">Thông tin bạn cần</h2></div><p>Mọi thông tin Metro, gọn trong một điểm đến.</p></div>
    <div className="shortcut-grid"><Link to="/network"><span className="shortcut-index">01</span><span><strong>Bản đồ Metro</strong><small>Khám phá tuyến và nhà ga</small></span><span aria-hidden="true">↗</span></Link><Link to="/fare"><span className="shortcut-index">02</span><span><strong>Giá vé</strong><small>Tìm hiểu thông tin vé</small></span><span aria-hidden="true">↗</span></Link><Link to="/service-status"><span className="shortcut-index">03</span><span><strong>Tình trạng vận hành</strong><small>Cập nhật phục vụ hành khách</small></span><span aria-hidden="true">↗</span></Link></div>
  </section><section className="page-wrap metro-home-live"><div className="eyebrow">DỮ LIỆU TRỰC TUYẾN</div><h2>Mạng lưới Metro hôm nay</h2><LiveSummary /></section></>;
}

export function PublicInfoPage({ path, title, description, emptyTitle, emptyDescription }: { path: string; title: string; description: string; emptyTitle: string; emptyDescription: string }) {
  return <section className="page-wrap public-info-page" data-page={path}><header className="public-page-hero"><div className="page-hero-copy"><div className="eyebrow">VIETNAM METRO <span aria-hidden="true">/</span> HÀ NỘI</div><h1>{title}</h1><p className="lead">{description}</p></div>
    {path !== 'journeys' && <div className="page-hero-art" aria-hidden="true"><span className="art-sun" /><span className="art-route"><i /><i /><i /><i /></span><span className="art-caption">{path === 'network' ? 'MẠNG LƯỚI' : path === 'fare' ? 'VÉ METRO' : 'NHỊP THÀNH PHỐ'}</span></div>}
    </header><div className="public-content-heading"><div><div className="eyebrow">THÔNG TIN HÀNH KHÁCH</div><h2>{path === 'network' ? 'Tuyến & nhà ga' : path === 'fare' ? 'Thông tin giá vé' : path === 'service-status' ? 'Cập nhật dịch vụ' : 'Lập kế hoạch hành trình'}</h2></div>
      <span className="content-rule" aria-hidden="true" /></div><ResourceState className="public-resource" status="empty" title={emptyTitle} description={emptyDescription} />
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
