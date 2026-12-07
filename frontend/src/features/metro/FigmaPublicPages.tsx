import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { authApi, bookingApi, metroApi, paymentApi } from '../../api/endpoints';
import type {
  BookingResponse, FareQuoteResponse, JourneyOption, LineCatalogItem,
  MetroMapResponse, PaymentResponse, ServiceStatusResponse, StationCatalogItem,
} from '../../api/types';
import { useSessionStore, type MetroRole } from '../../app/session-store';
import { parseApiFieldErrors, resolvePostLoginPath, type FieldErrorMap } from '../auth/authProblem';
import { ApiState, Icon, Logo, PageHero, SectionHead, type IconName } from '../../components/common/MetroBrand';

const routeColors = ['#A83232', '#496D61', '#D5AA69', '#6F4B76', '#C94F2E'];

const formatVnd = (amount?: number | null) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount ?? 0);

const navItems: { label: string; to: string; match: string[] }[] = [
  { label: 'Trang chủ', to: '/', match: ['/'] },
  { label: 'Bản đồ Metro', to: '/network', match: ['/network', '/map'] },
  { label: 'Tuyến đường', to: '/routes', match: ['/routes'] },
  { label: 'Giá vé', to: '/fare', match: ['/fare', '/tickets'] },
  { label: 'Nhà ga', to: '/stations', match: ['/stations'] },
  { label: 'Tin tức', to: '/service-status', match: ['/service-status', '/news'] },
  { label: 'Hỗ trợ', to: '/support', match: ['/support', '/guide'] },
];

function useLines() {
  const [data, setData] = useState<LineCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = () => {
    setLoading(true);
    setError('');
    metroApi.lines()
      .then((res) => setData(res.lines ?? []))
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);
  return { data, loading, error, reload: load };
}

/** Exact Figma Make Header + Footer wrapper adapted to React Router & in-memory SessionStore. */
export function FigmaPublicShell() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const user = useSessionStore((s) => s.user);
  const refreshToken = useSessionStore((s) => s.refreshToken);
  const clearSession = useSessionStore((s) => s.clearSession);

  const go = (to: string) => {
    setOpen(false);
    navigate(to);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const workspacePath = user?.roles.includes('Admin')
    ? '/admin'
    : user?.roles.includes('StationStaff')
      ? '/staff'
      : '/app';

  const handleLogout = async () => {
    try {
      if (refreshToken) await authApi.logout(refreshToken);
    } catch {
      // Clear local in-memory session even if network call fails.
    } finally {
      clearSession();
      go('/');
    }
  };

  const isLoginRoute = pathname === '/login';

  return (
    <div className="app">
      <a className="skip-link" href="#public-main">Bỏ qua điều hướng</a>
      <header className="header">
        <div className="nav-wrap">
          <button type="button" className="brand-button" onClick={() => go('/')} aria-label="Về trang chủ">
            <Logo />
          </button>
          <nav className={open ? 'nav open' : 'nav'} aria-label="Điều hướng chính">
            {navItems.map((item) => {
              const active = item.to === '/' ? pathname === '/' : item.match.some((m) => pathname.startsWith(m));
              return (
                <button type="button" key={item.to} className={active ? 'active' : ''} onClick={() => go(item.to)}>
                  {item.label}
                </button>
              );
            })}
          </nav>
          <div className="header-actions">
            <button type="button" className="language">VI <span>/ EN</span></button>
            {user ? (
              <>
                <button type="button" className="btn btn-small btn-primary" onClick={() => go(workspacePath)}>
                  <Icon name="user" size={16} /> {user.fullName}
                </button>
                <button type="button" className="btn btn-small btn-outline login-label" onClick={() => void handleLogout()}>
                  Đăng xuất
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-small btn-outline login-label" onClick={() => go('/login')}>
                <Icon name="user" size={17} /> Đăng nhập
              </button>
            )}
            <button type="button" className="menu-button" onClick={() => setOpen(!open)} aria-label="Mở trình đơn">
              <Icon name={open ? 'close' : 'menu'} />
            </button>
          </div>
        </div>
      </header>

      <div id="public-main" tabIndex={-1}>
        <Outlet />
      </div>

      {!isLoginRoute && (
        <footer className="footer">
          <div className="footer-pattern" />
          <div className="container footer-grid">
            <div className="footer-brand">
              <Logo inverse />
              <p>Nền tảng giao thông đô thị thông minh, kết nối những hành trình xanh và bền vững.</p>
              <div className="socials"><Icon name="facebook" /><Icon name="instagram" /><Icon name="youtube" /></div>
            </div>
            <div>
              <h4>Khám phá</h4>
              <button type="button" onClick={() => go('/network')}>Bản đồ Metro</button>
              <button type="button" onClick={() => go('/journeys')}>Lập hành trình</button>
              <button type="button" onClick={() => go('/fare')}>Thông tin vé</button>
              <button type="button" onClick={() => go('/stations')}>Danh sách nhà ga</button>
            </div>
            <div>
              <h4>Hành khách</h4>
              <button type="button" onClick={() => go('/guide')}>Hướng dẫn đi Metro</button>
              <button type="button" onClick={() => go('/service-status')}>Tình trạng &amp; thông báo</button>
              <button type="button" onClick={() => go('/support')}>Trung tâm hỗ trợ</button>
              <button type="button" onClick={() => go('/login')}>Khu vực tài khoản</button>
            </div>
            <div>
              <h4>Liên hệ</h4>
              <p className="contact"><Icon name="phone" size={18} /><span><b>1900 1296</b><small>Hỗ trợ 05:00 — 23:00</small></span></p>
              <p className="contact"><Icon name="mail" size={18} /><span>hotro@vietnammetro.vn</span></p>
              <p className="demo-note">Dữ liệu hành trình &amp; giá vé đồng bộ trực tiếp từ hệ thống Metro (UTC+7).</p>
            </div>
          </div>
          <div className="container footer-bottom">
            <span>© 2026 Vietnam Metro</span>
            <span>Kết nối Việt Nam — Kết nối mọi hành trình</span>
          </div>
        </footer>
      )}
    </div>
  );
}

/** Exact Figma Make JourneyForm aligned to real Backend parameters (productCode + eligibilityGroup). */
export function JourneyForm({ compact = false, onResults }: { compact?: boolean; onResults?: (options: JourneyOption[]) => void }) {
  const [searchParams] = useSearchParams();
  const [stationOptions, setStationOptions] = useState<StationCatalogItem[]>([]);
  const [from, setFrom] = useState(searchParams.get('origin') || '');
  const [to, setTo] = useState(searchParams.get('destination') || '');
  const [date, setDate] = useState(() => searchParams.get('date') || vietnamToday());
  const [productCode, setProductCode] = useState(() => searchParams.get('product') || SINGLE_PRODUCT_CODE);
  const [eligibilityGroup, setEligibilityGroup] = useState(() => searchParams.get('group') || 'ORDINARY');
  const [result, setResult] = useState<JourneyOption | null>(null);
  const [quote, setQuote] = useState<FareQuoteResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  const loadStations = () => {
    setLoading(true);
    setError('');
    metroApi.stations({ status: 'ACTIVE' })
      .then((res) => {
        const list = res.stations ?? [];
        setStationOptions(list);
        setFrom((cur) => cur || list[0]?.id || '');
        setTo((cur) => cur || list[1]?.id || '');
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(loadStations, []);

  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (!from || !to || from === to) {
      setError('Ga đi và ga đến phải khác nhau.');
      return;
    }
    setSearching(true);
    setError('');
    setResult(null);
    setQuote(null);
    try {
      const journeys = await metroApi.journeys(from, to);
      const best = journeys.options[0] || null;
      setResult(best);
      onResults?.(journeys.options);
      const q = await metroApi.fareQuote({
        productCode,
        originStationId: productCode === SINGLE_PRODUCT_CODE ? from : undefined,
        destinationStationId: productCode === SINGLE_PRODUCT_CODE ? to : undefined,
        travelDate: productCode === SINGLE_PRODUCT_CODE ? date : undefined,
        eligibilityGroup,
      });
      setQuote(q);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSearching(false);
    }
  };

  const fromStation = stationOptions.find((s) => s.id === from);
  const toStation = stationOptions.find((s) => s.id === to);
  const todayStr = vietnamToday();
  const maxDateStr = vietnamTodayPlusDays(7);

  return (
    <div className={`journey-widget ${compact ? 'compact' : ''}`}>
      <div className="journey-title">
        <span className="icon-tile"><Icon name="route" /></span>
        <div><span>LẬP KẾ HOẠCH</span><h3>Hành trình của bạn</h3></div>
        <span className="demo-pill">DỮ LIỆU TRỰC TUYẾN</span>
      </div>
      <ApiState loading={loading} error={error && !stationOptions.length ? error : ''} empty={!loading && !error && !stationOptions.length} onRetry={loadStations} />
      <form className="journey-form" onSubmit={search}>
        <label>
          <span>Ga đi</span>
          <div className="select-like">
            <i className="station-dot red" />
            <select value={from} onChange={(e) => setFrom(e.target.value)} disabled={loading}>
              {stationOptions.map((s) => <option value={s.id} key={s.id}>{s.name}</option>)}
            </select>
          </div>
        </label>
        <button type="button" className="swap-button" onClick={() => { setFrom(to); setTo(from); }} aria-label="Đổi ga đi và ga đến">
          <Icon name="swap" size={18} />
        </button>
        <label>
          <span>Ga đến</span>
          <div className="select-like">
            <i className="station-dot green" />
            <select value={to} onChange={(e) => setTo(e.target.value)} disabled={loading}>
              {stationOptions.map((s) => <option value={s.id} key={s.id}>{s.name}</option>)}
            </select>
          </div>
        </label>
        <label>
          <span>Ngày đi</span>
          <div className="input-like">
            <Icon name="calendar" size={18} />
            <input type="date" value={date} min={todayStr} max={maxDateStr} onChange={(e) => setDate(e.target.value)} />
          </div>
        </label>
        <label>
          <span>Loại vé</span>
          <div className="input-like">
            <Icon name="ticket" size={18} />
            <select value={productCode} onChange={(e) => setProductCode(e.target.value)}>
              <option value={SINGLE_PRODUCT_CODE}>Vé lượt</option>
              <option value={PASS_DAY_PRODUCT_CODE || 'DAY'}>Vé ngày</option>
              <option value={PASS_WEEK_PRODUCT_CODE || 'WEEK'}>Vé tuần</option>
              <option value={PASS_MONTHLY_PRODUCT_CODE || 'MONTH'}>Vé tháng</option>
            </select>
          </div>
        </label>
        <label>
          <span>Đối tượng</span>
          <div className="input-like">
            <Icon name="user" size={18} />
            <select value={eligibilityGroup} onChange={(e) => setEligibilityGroup(e.target.value)}>
              <option value="ORDINARY">Phổ thông</option>
              <option value="STUDENT">HSSV −10%</option>
              <option value="ELDERLY">NCT −20%</option>
              <option value="CHILD_UNDER_6">Trẻ &lt;6 tuổi</option>
            </select>
          </div>
        </label>
        <button type="submit" className="btn btn-primary journey-submit" disabled={searching || loading}>
          <Icon name="search" size={18} /> {searching ? 'Đang tìm...' : 'Tìm hành trình'}
        </button>
      </form>
      {error && stationOptions.length > 0 && <div className="inline-api-error">{error}</div>}
      {result && (
        <div className="quick-result">
          <div className="result-route">
            <span className="line-badge">{result.optionIndex + 1}</span>
            <div><b>{fromStation?.name} → {toStation?.name}</b><small>Gợi ý chuyến — không giữ chỗ</small></div>
          </div>
          <div><small>Thời gian</small><b>{result.estimatedDurationMinutes} phút</b></div>
          <div><small>Chặng</small><b>{result.segmentCount} chặng</b></div>
          <div><small>Chuyển tuyến</small><b>{result.transferCount ? `${result.transferCount} lần` : 'Không'}</b></div>
          <div><small>Giá tham khảo</small><b>{quote ? formatVnd(quote.totalAmountMinor) : 'Tra tại quầy/đơn'}</b></div>
        </div>
      )}
      {quote?.fallbackToOrdinary && (
        <div className="eligibility-warning">Hồ sơ ưu đãi chưa hợp lệ hoặc hết hạn; hệ thống đang tạm tính theo giá vé thường.</div>
      )}
    </div>
  );
}

/** / — Exact Figma Make Home Page. */
export function FigmaHomePage() {
  const navigate = useNavigate();
  const liveLines = useLines();
  const activeLines = liveLines.data.filter((l) => l.status === 'ACTIVE' || l.status === 'OPERATIONAL');
  const go = (to: string) => { navigate(to); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  return (
    <main>
      <section className="hero">
        <div className="hero-image" />
        <div className="drum-pattern drum-one" />
        <div className="drum-pattern drum-two" />
        <div className="crane crane-one">⌁</div>
        <div className="crane crane-two">⌁</div>
        <div className="container hero-content">
          <span className="hero-kicker"><i /> KẾT NỐI VIỆT NAM</span>
          <h1>Chạm nhịp hiện đại<br /><em>Kết nối mọi hành trình</em></h1>
          <p>Khám phá mạng lưới Metro Việt Nam, tra cứu tuyến đường, thời gian tàu chạy và lựa chọn hành trình thuận tiện nhất.</p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary" onClick={() => go('/network')}><Icon name="map" /> Khám phá bản đồ</button>
            <button type="button" className="btn btn-light" onClick={() => go('/journeys')}>Lập kế hoạch <Icon name="arrow" /></button>
          </div>
        </div>
        <div className="hero-stat">
          <span><b>{liveLines.loading ? '—' : String(activeLines.length).padStart(2, '0')}</b><small>Tuyến hoạt động</small></span>
          <span><b>{liveLines.loading ? '—' : liveLines.data.reduce((sum, l) => sum + (l.stationCount || 0), 0)}</b><small>Lượt ga trên mạng lưới</small></span>
          <span><b>UTC+7</b><small>Dữ liệu vận hành</small></span>
        </div>
      </section>

      <section className="planner-overlap container"><JourneyForm /></section>

      <section className="section container">
        <SectionHead eyebrow="MẠNG LƯỚI METRO" title="Các tuyến đang vận hành"
          body="Hệ thống giao thông đô thị hiện đại, an toàn và thân thiện với môi trường."
          action={<button type="button" className="text-link" onClick={() => go('/routes')}>Xem tất cả tuyến <Icon name="arrow" size={17} /></button>} />
        <ApiState loading={liveLines.loading} error={liveLines.error} empty={!liveLines.loading && !liveLines.error && !liveLines.data.length} onRetry={liveLines.reload} />
        <div className="route-grid">
          {liveLines.data.slice(0, 3).map((route, index) => (
            <article className="route-card" key={route.id}>
              <div className="route-top">
                <span className="route-number" style={{ background: routeColors[index % routeColors.length] }}>{route.code}</span>
                <span className="status"><i style={{ background: routeColors[index % routeColors.length] }} />{route.status}</span>
              </div>
              <h3>Tuyến {route.code}</h3>
              <p>{route.name}</p>
              <div className="mini-line">
                <i style={{ background: routeColors[index % routeColors.length] }} />
                <span style={{ background: routeColors[index % routeColors.length] }} />
                <i style={{ background: routeColors[index % routeColors.length] }} />
              </div>
              <div className="route-meta">
                <span><small>SỐ NHÀ GA</small><b>{route.stationCount} ga</b></span>
                <span><small>CẬP NHẬT</small><b>{route.updatedAt ? new Date(route.updatedAt).toLocaleDateString('vi-VN') : 'Hôm nay'}</b></span>
              </div>
              <button type="button" onClick={() => go('/network')}>Xem chi tiết tuyến <Icon name="arrow" size={17} /></button>
            </article>
          ))}
        </div>
      </section>

      <section className="services-section">
        <div className="container">
          <SectionHead eyebrow="TIỆN ÍCH HÀNH KHÁCH" title="Một chạm, vạn kết nối" body="Mọi thông tin cần thiết cho hành trình thuận tiện hơn." />
          <div className="service-grid">
            {[
              ['map', 'Tra cứu bản đồ', 'Khám phá mạng lưới và các điểm chuyển tuyến.', '/network'],
              ['route', 'Lập kế hoạch', 'Tìm hành trình nhanh và thuận tiện nhất.', '/journeys'],
              ['ticket', 'Tra cứu giá vé', 'So sánh các loại vé phù hợp nhu cầu.', '/fare'],
              ['location', 'Ga gần nhất', 'Khám phá tiện ích quanh từng nhà ga.', '/stations'],
              ['clock', 'Thông tin tuyến', 'Xem trạng thái khai thác theo từng tuyến.', '/routes'],
              ['help', 'Hướng dẫn Metro', 'Bắt đầu hành trình đầu tiên thật dễ dàng.', '/guide'],
            ].map(([icon, title, desc, to], i) => (
              <button type="button" className="service-card" key={title} onClick={() => go(to)}>
                <span className={`service-icon service-${i}`}><Icon name={icon as IconName} /></span>
                <b>{title}</b>
                <p>{desc}</p>
                <span className="circle-arrow"><Icon name="chevron" size={16} /></span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="section container">
        <SectionHead eyebrow="TIN TỨC & THÔNG BÁO" title="Cập nhật từ Vietnam Metro"
          action={<button type="button" className="text-link" onClick={() => go('/service-status')}>Tất cả thông báo <Icon name="arrow" size={17} /></button>} />
        <div className="news-grid">
          <article className="news-card featured-news">
            <div className="news-photo news-photo-main"><span className="news-tag">VẬN HÀNH</span></div>
            <div className="news-copy">
              <small>Chuyên mục thông tin hành khách</small>
              <h3>Theo dõi trạng thái vận hành trực tuyến toàn mạng lưới Metro</h3>
              <p>Xem cập nhật sự cố, thông báo điều hành và giờ tàu dự kiến trực tiếp từ trung tâm điều độ.</p>
              <button type="button" onClick={() => go('/service-status')}>Xem trạng thái trực tuyến <Icon name="arrow" size={16} /></button>
            </div>
          </article>
          <div className="news-side">
            <article className="mini-news">
              <div className="news-photo news-photo-two" />
              <div>
                <span className="news-tag gold">HƯỚNG DẪN</span>
                <small>Cẩm nang Metro</small>
                <h3>4 bước sử dụng mã QR trực tuyến qua cổng soát vé nhanh chóng</h3>
                <button type="button" onClick={() => go('/guide')}>Xem hướng dẫn <Icon name="arrow" size={15} /></button>
              </div>
            </article>
            <article className="mini-news">
              <div className="news-photo news-photo-three" />
              <div>
                <span className="news-tag green">ƯU ĐÃI</span>
                <small>Chính sách giá vé</small>
                <h3>Chính sách ưu đãi dành cho Học sinh - Sinh viên và Người cao tuổi</h3>
                <button type="button" onClick={() => go('/fare')}>Tra cứu vé <Icon name="arrow" size={15} /></button>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section className="app-banner">
        <div className="container app-inner">
          <div>
            <span className="eyebrow light">VIETNAM METRO TRONG TẦM TAY</span>
            <h2>Hành trình thông minh,<br />thành phố xanh hơn.</h2>
            <p>Tra cứu nhanh, quản lý vé QR trực tuyến và theo dõi tình trạng vận hành mọi lúc, mọi nơi.</p>
            <div className="store-row">
              <span><small>TRẢI NGHIỆM</small><b>Web Portal</b></span>
              <span><small>THANH TOÁN</small><b>MoMo QR</b></span>
            </div>
          </div>
          <div className="phone-mock">
            <div className="phone-screen">
              <Logo />
              <span className="phone-label">VÉ CỦA TÔI</span>
              <div className="phone-ticket"><b>Cát Linh</b><Icon name="arrow" /><b>Hà Đông</b><div className="fake-qr" /></div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

/** /network & /map — Exact Figma Make MapPage powered by real /api/v1/metro/map & /api/v1/stations. */
export function FigmaMapPage() {
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState('');
  const [filter, setFilter] = useState('all');
  const [zoom, setZoom] = useState(1);
  const [mapData, setMapData] = useState<MetroMapResponse | null>(null);
  const [stationData, setStationData] = useState<StationCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [mapError, setMapError] = useState('');

  useEffect(() => {
    Promise.all([metroApi.map(), metroApi.stations()])
      .then(([m, s]) => {
        setMapData(m);
        setStationData(s.stations ?? []);
        setSelectedId(s.stations[0]?.id || m.stations[0]?.id || '');
      })
      .catch((err: Error) => setMapError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const lines = mapData?.lines ?? [];
  const stationDetail = stationData.find((s) => s.id === selectedId) || stationData[0];

  return (
    <main className="page map-page">
      <PageHero eyebrow="BẢN ĐỒ MẠNG LƯỚI" title="Khám phá Metro Việt Nam" body="Bản đồ trực tuyến đồng bộ tuyến, nhà ga, tọa độ và điểm chuyển tuyến từ dữ liệu Metro." />
      <div className="container map-toolbar">
        <div className="search-box">
          <Icon name="search" />
          <input list="metro-stations" placeholder="Tìm tên nhà ga..." onChange={(e) => {
            const found = stationData.find((s) => s.name.toLowerCase().includes(e.target.value.toLowerCase()));
            if (found) setSelectedId(found.id);
          }} />
          <datalist id="metro-stations">{stationData.map((s) => <option value={s.name} key={s.id} />)}</datalist>
        </div>
        <div className="map-filters">
          <button type="button" className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>Tất cả tuyến</button>
          {lines.map((ln, idx) => (
            <button type="button" key={ln.id} className={filter === ln.id ? 'active' : ''} onClick={() => setFilter(ln.id)}>
              <i className={idx % 2 === 0 ? 'red' : 'green'} style={ln.color ? { background: ln.color } : undefined} />
              {ln.name || `Tuyến ${ln.code}`}
            </button>
          ))}
        </div>
        <span className="demo-pill">{mapError ? 'MẤT KẾT NỐI API' : 'DỮ LIỆU METRO TRỰC TUYẾN'}</span>
      </div>

      <div className="container">
        <ApiState loading={loading} error={mapError} empty={!loading && !mapError && lines.length === 0 && stationData.length === 0} />
      </div>

      <div className="container metro-map-layout">
        <div className="metro-canvas">
          <div className="map-watermark">VIETNAM<br />METRO</div>
          <div className="map-controls">
            <button type="button" onClick={() => setZoom(Math.min(1.25, zoom + 0.1))} aria-label="Phóng to"><Icon name="plus" /></button>
            <button type="button" onClick={() => setZoom(Math.max(0.8, zoom - 0.1))} aria-label="Thu nhỏ"><Icon name="minus" /></button>
            <button type="button" onClick={() => setZoom(1)} aria-label="Đặt lại"><Icon name="compass" /></button>
          </div>
          <div className="schematic" style={{ transform: `scale(${zoom})` }}>
            {lines.filter((ln) => filter === 'all' || filter === ln.id).map((ln, lIdx) => {
              const uniqueStops = ln.stops.filter((st, idx, arr) => arr.findIndex((x) => x.stationId === st.stationId) === idx);
              const cls = lIdx % 2 === 0 ? 'red-line' : 'green-line';
              return (
                <div key={ln.id} className={`schematic-line ${cls}`} style={ln.color ? { background: ln.color, color: ln.color } : undefined}>
                  {uniqueStops.map((st, sIdx) => {
                    const pct = uniqueStops.length > 1 ? 8 + (sIdx * 84) / (uniqueStops.length - 1) : 50;
                    return (
                      <button type="button" key={st.stationId} className={`map-station ${st.isInterchange ? 'interchange' : ''}`}
                        onClick={() => setSelectedId(st.stationId)} style={{ left: `${pct}%` }}>
                        <i />
                        <span>{st.stationName.replace(/^Ga /i, '')}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
            <div className="map-legend">
              <span><i className="elevated" />Ga trên cao</span>
              <span><i className="underground" />Ga ngầm</span>
              <span><i className="interchange-dot" />Ga chuyển tuyến</span>
            </div>
          </div>
        </div>

        <aside className="station-panel">
          <div className="panel-cover">
            <span className="line-badge">{stationDetail?.lines[0]?.lineCode || 'M'}</span>
            <span className="panel-code">{stationDetail?.code || '—'}</span>
          </div>
          <div className="panel-body">
            <span className="eyebrow">THÔNG TIN NHÀ GA</span>
            <h2>{stationDetail?.name || 'Chọn nhà ga'}</h2>
            <p className="address">
              <Icon name="location" size={17} />
              {stationDetail?.latitude != null && stationDetail?.longitude != null
                ? `${stationDetail.latitude}, ${stationDetail.longitude}`
                : 'Chưa cập nhật tọa độ'}
            </p>
            <div className="operation">
              <span><Icon name="clock" /><small>Trạng thái</small><b>{stationDetail?.status || '—'}</b></span>
              <span><Icon name="train" /><small>Tuyến kết nối</small><b>{stationDetail?.lines.map((l) => l.lineCode || l.lineName).join(' · ') || '—'}</b></span>
            </div>
            <h4>Thông tin ga</h4>
            <div className="facility-list">
              <span><Icon name="train" />{stationDetail?.stationType || 'Loại ga'}</span>
              <span><Icon name="route" />{stationDetail?.isInterchange ? 'Ga chuyển tuyến' : 'Ga thông thường'}</span>
              <span><Icon name="clock" />Chuyển tuyến tối thiểu {stationDetail?.minTransferSeconds ?? 0}s</span>
              <span><Icon name="location" />Mã {stationDetail?.code || '—'}</span>
            </div>
            {mapError && <div className="inline-api-error">{mapError}</div>}
            <button type="button" className="btn btn-primary full"
              onClick={() => navigate(stationDetail ? `/journeys?origin=${stationDetail.id}` : '/journeys')}>
              Bắt đầu từ ga này <Icon name="arrow" />
            </button>
          </div>
        </aside>
      </div>
    </main>
  );
}

/** /journeys & /planner — Exact Figma Make PlannerPage. */
export function FigmaPlannerPage() {
  const [options, setOptions] = useState<JourneyOption[]>([]);
  const [searched, setSearched] = useState(false);

  return (
    <main className="page planner-page">
      <PageHero eyebrow="LẬP KẾ HOẠCH HÀNH TRÌNH" title="Đi đâu cũng dễ dàng" body="Chọn điểm đi, điểm đến và để Vietnam Metro đề xuất hành trình phù hợp nhất." />
      <div className="container planner-page-wrap">
        <JourneyForm compact onResults={(res) => { setOptions(res); setSearched(true); }} />
        {searched && options.length > 0 && (
          <div className="journey-results">
            <div className="results-head">
              <div><span className="eyebrow">{String(options.length).padStart(2, '0')} GỢI Ý</span><h2>Hành trình đề xuất</h2></div>
              <span className="demo-pill">KHÔNG GIỮ CHỖ</span>
            </div>
            {options.map((opt, idx) => (
              <article key={opt.optionIndex} className={`route-option ${idx === 0 ? 'recommended' : ''}`}>
                {idx === 0 && <span className="recommend-tag">ĐỀ XUẤT</span>}
                <div className="route-time">
                  <b>Phương án {opt.optionIndex + 1}</b>
                  <span>{opt.estimatedDurationMinutes} phút</span>
                  <b>{(opt.totalDistanceMeters / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km</b>
                </div>
                <div className="route-visual">
                  <span className="station-node" /><i className="walk-line" />
                  <span className="line-badge">{opt.segmentCount}</span><i className="travel-line" />
                  {opt.transferCount > 0 && <><span className="line-badge green-bg">{opt.transferCount}</span><i className="travel-line green-bg" /></>}
                  <span className="station-node end" />
                </div>
                <div className="option-meta">
                  <span><small>SỐ CHẶNG</small><b>{opt.segmentCount} chặng</b></span>
                  <span><small>THỜI GIAN</small><b>{opt.estimatedDurationMinutes} phút</b></span>
                  <span><small>CHUYỂN TUYẾN</small><b>{opt.transferCount ? `${opt.transferCount} lần` : 'Không'}</b></span>
                  <span><small>KHOẢNG CÁCH</small><b>{opt.totalDistanceMeters.toLocaleString('vi-VN')} m</b></span>
                </div>
              </article>
            ))}
          </div>
        )}
        {!searched && (
          <div className="planner-empty">
            <span className="crane-illustration">⌁</span>
            <h3>Hành trình mới đang chờ bạn</h3>
            <p>Nhập ga đi và ga đến để xem các phương án di chuyển.</p>
          </div>
        )}
        {searched && !options.length && <ApiState empty />}
      </div>
    </main>
  );
}

/** /routes — Exact Figma Make RoutesPage. */
export function FigmaRoutesPage() {
  const navigate = useNavigate();
  const liveLines = useLines();

  return (
    <main className="page routes-page">
      <PageHero eyebrow="MẠNG LƯỚI TUYẾN" title="Kết nối mọi phía thành phố" body="Theo dõi thông tin vận hành và khám phá chi tiết từng tuyến Metro." />
      <div className="container section">
        <ApiState loading={liveLines.loading} error={liveLines.error} empty={!liveLines.loading && !liveLines.error && !liveLines.data.length} onRetry={liveLines.reload} />
        <div className="route-list">
          {liveLines.data.map((r, i) => {
            const color = routeColors[i % routeColors.length];
            const ordered = [...(r.stops || [])].sort((a, b) => a.sequenceNo - b.sequenceNo);
            return (
              <article className="route-row" key={r.id}>
                <div className="big-route-number" style={{ background: color }}>{r.code}</div>
                <div className="route-row-main">
                  <span className="status"><i style={{ background: color }} />{r.status}</span>
                  <h2>{r.name}</h2>
                  <div className="route-direction">
                    <b>{ordered[0]?.stationName || 'Điểm đầu'}</b>
                    <div><i style={{ background: color }} /><span style={{ background: color }} /><i style={{ background: color }} /></div>
                    <b>{ordered.at(-1)?.stationName || 'Điểm cuối'}</b>
                  </div>
                </div>
                <div className="route-row-data">
                  <span><Icon name="location" /><b>{r.stationCount}</b><small>nhà ga</small></span>
                  <span><Icon name="clock" /><b>{r.openedOn ? new Date(r.openedOn).toLocaleDateString('vi-VN') : '—'}</b><small>ngày khai thác</small></span>
                </div>
                <button type="button" className="circle-button" onClick={() => navigate('/network')} aria-label="Xem trên bản đồ">
                  <Icon name="arrow" />
                </button>
              </article>
            );
          })}
        </div>
      </div>
    </main>
  );
}

/** Published single-journey ticket product code (VITE_PRODUCT_CODE_SINGLE, fallback SINGLE_TRIP). */
const SINGLE_PRODUCT_CODE = import.meta.env.VITE_PRODUCT_CODE_SINGLE || 'SINGLE_TRIP';
/** Pass ticket product codes from env; empty string means not configured/published. */
const PASS_DAY_PRODUCT_CODE = import.meta.env.VITE_PRODUCT_CODE_DAY || '';
const PASS_WEEK_PRODUCT_CODE = import.meta.env.VITE_PRODUCT_CODE_WEEK || '';
const PASS_MONTHLY_PRODUCT_CODE = import.meta.env.VITE_PRODUCT_CODE_MONTHLY || '';
/** Local calendar date in Vietnam (UTC+7), never UTC. */
const toVietnamDate = (timestamp: number) => new Date(timestamp + 7 * 3600000).toISOString().slice(0, 10);
const vietnamToday = () => toVietnamDate(Date.now());
const vietnamTodayPlusDays = (days: number) => toVietnamDate(Date.now() + days * 86400000);

interface TicketTypeDef {
  name: string;
  productCode: string;
  unit: string;
  icon: string;
  note: string;
  features: string[];
  popular?: boolean;
  available: boolean;
}

const ticketTypes: TicketTypeDef[] = [
  { name: 'Vé lượt', productCode: SINGLE_PRODUCT_CODE, unit: 'theo hành trình', icon: 'ticket', note: 'Linh tự chọn theo từng lượt đi', features: ['Sử dụng cho một lượt đi', 'Giá theo quãng đường', 'Mã QR trực tuyến an toàn'], available: true },
  { name: 'Vé ngày', productCode: PASS_DAY_PRODUCT_CODE, unit: 'trong ngày', icon: 'calendar', note: 'Tối ưu cho khách di chuyển nhiều chặng', features: ['Đi không giới hạn theo chính sách', 'Hiệu lực theo ngày', 'Mã QR trực tuyến tiện lợi'], popular: true, available: Boolean(PASS_DAY_PRODUCT_CODE) },
  { name: 'Vé tuần', productCode: PASS_WEEK_PRODUCT_CODE, unit: '7 ngày', icon: 'card', note: 'Thuận tiện cho tuần công tác & học tập', features: ['Đi lại linh hoạt 7 ngày', 'Quản lý trong Ví vé của tôi', 'Thanh toán MoMo nhanh chóng'], available: Boolean(PASS_WEEK_PRODUCT_CODE) },
  { name: 'Vé tháng', productCode: PASS_MONTHLY_PRODUCT_CODE, unit: '30 ngày', icon: 'user', note: 'Tiết kiệm cho hành khách thường xuyên & HSSV/NCT', features: ['Hỗ trợ áp dụng hồ sơ ưu tiên', 'Quản lý lịch sử giao dịch', 'Tự động tính ưu đãi hợp lệ'], available: Boolean(PASS_MONTHLY_PRODUCT_CODE) },
];

/** /fare & /tickets — Exact Figma Make TicketsPage wired to real FareQuote, Orders, MoMo Payment & QR. */
export function FigmaTicketsPage() {
  const navigate = useNavigate();
  const user = useSessionStore((s) => s.user);
  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState(0);
  const [eligibilityGroup, setEligibilityGroup] = useState<'ORDINARY' | 'STUDENT' | 'ELDERLY' | 'CHILD_UNDER_6'>('ORDINARY');
  const [success, setSuccess] = useState(false);
  const [quote, setQuote] = useState<FareQuoteResponse | null>(null);
  const [order, setOrder] = useState<BookingResponse | null>(null);
  const [payment, setPayment] = useState<PaymentResponse | null>(null);
  const [stationsData, setStationsData] = useState<StationCatalogItem[]>([]);
  const [stationsOperator, setStationsOperator] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [serviceDate, setServiceDate] = useState(() => vietnamToday());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [qrUrl, setQrUrl] = useState('');
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    metroApi.stations({ status: 'ACTIVE' })
      .then((res) => {
        const list = res.stations ?? [];
        setStationsOperator(res.operatorCode || '');
        setStationsData(list);
        setOrigin(list[0]?.id || '');
        setDestination(list[1]?.id || '');
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const pStatus = payment?.status?.toUpperCase();
    if (pStatus !== 'PENDING') return;
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(clock);
  }, [payment?.status]);

  useEffect(() => {
    const pStatus = payment?.status?.toUpperCase();
    if (!payment || pStatus !== 'PENDING') return;
    // Backend exposes waitExpiresAt; stop polling once the payment window closes
    // instead of looping every 3s until the user leaves the page.
    const stopBy = payment.waitExpiresAt ? new Date(payment.waitExpiresAt).getTime() : null;
    const timer = window.setInterval(async () => {
      if (stopBy !== null && Date.now() > stopBy) {
        window.clearInterval(timer);
        setError('Hết thời gian chờ thanh toán. Vui lòng thử lại hoặc kiểm tra lịch sử đơn hàng.');
        return;
      }
      try {
        const next = await paymentApi.getPayment(payment.id);
        setPayment(next);
        if (next.status.toUpperCase() === 'SUCCEEDED') {
          window.clearInterval(timer);
          const issued = await metroApi.tickets();
          if (issued.items[0]) setQrUrl(await metroApi.ticketQr(issued.items[0].id));
          setSuccess(true);
        }
      } catch {
        // Keep current screen while polling.
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [payment?.id, payment?.status, payment?.waitExpiresAt]);

  const quoteTicket = async (index = selected) => {
    const ticketType = ticketTypes[index];
    if (!ticketType.available) {
      throw new Error('Loại vé này chưa được công bố trong hệ thống hiện tại.');
    }
    const isSingle = ticketType.productCode === SINGLE_PRODUCT_CODE;
    if (isSingle && (!origin || !destination || origin === destination)) {
      throw new Error('Vui lòng chọn hai ga khác nhau cho Vé lượt.');
    }
    const next = await metroApi.fareQuote({
      productCode: ticketTypes[index].productCode,
      originStationId: isSingle ? origin : undefined,
      destinationStationId: isSingle ? destination : undefined,
      travelDate: isSingle ? serviceDate : undefined,
      eligibilityGroup,
    });
    setQuote(next);
    return next;
  };

  const chooseTicket = async (index: number) => {
    setSelected(index);
    setStep(1);
    setQuote(null);
    setOrder(null);
    setPayment(null);
    setError('');
    const ticketType = ticketTypes[index];
    if (!ticketType.available) {
      setError('Loại vé này chưa được công bố trong hệ thống hiện tại.');
      return;
    }
    if (!origin && ticketTypes[index].productCode === SINGLE_PRODUCT_CODE) return;
    setBusy(true);
    try { await quoteTicket(index); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };

  const proceed = async () => {
    setBusy(true);
    setError('');
    try {
      const isSingle = ticketTypes[selected].productCode === SINGLE_PRODUCT_CODE;
      if (step === 1) {
        await quoteTicket(selected);
        setStep(2);
      } else if (step === 2) {
        if (!user) {
          navigate('/login');
          return;
        }
        if (!quote?.product?.id) {
          throw new Error('Hệ thống chưa trả về mã định danh sản phẩm (ticketProductId).');
        }
        const created = await bookingApi.createOrder({
          ticketProductId: quote.product.id,
          serviceDate: isSingle ? serviceDate : undefined,
          originStationId: isSingle ? origin : undefined,
          destinationStationId: isSingle ? destination : undefined,
          eligibilityGroup,
        }, stationsOperator);
        setOrder(created);
        setStep(3);
      } else if (step === 3 && order) {
        const confirmed = await bookingApi.confirmOrder(order.id, order.orderVersion ?? 1, order.totalMinor);
        setOrder(confirmed);
        if (confirmed.isFreeChild || confirmed.totalMinor === 0) {
          const freeIssued = await bookingApi.issueFreeChild(confirmed.id, confirmed.orderVersion ?? 1);
          if (freeIssued.ticketIds[0]) setQrUrl(await metroApi.ticketQr(freeIssued.ticketIds[0]));
          setSuccess(true);
        } else {
          const createdPayment = await paymentApi.createPayment(confirmed.id, confirmed.orderVersion);
          setPayment(createdPayment);
          if (createdPayment.checkoutUrl) window.open(createdPayment.checkoutUrl, '_blank', 'noopener,noreferrer');
        }
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRetryPayment = async () => {
    if (!payment) return;
    setBusy(true);
    setError('');
    try {
      const next = await paymentApi.retryPayment(payment.id);
      setPayment(next);
      if (next.checkoutUrl) window.open(next.checkoutUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (success) {
    return (
      <main className="page purchase-success">
        <div className="success-card">
          <div className="success-check"><Icon name="check" size={34} /></div>
          <span className="eyebrow">VÉ ĐÃ PHÁT HÀNH</span>
          <h1>Vé của bạn đã sẵn sàng</h1>
          <p>Đưa mã QR đến gần đầu đọc tại cổng soát vé. Mã QR trực tuyến không lưu đệm ngoại tuyến (no-store).</p>
          <div className="digital-ticket">
            <div className="ticket-brand"><Logo /><span>{ticketTypes[selected].name.toUpperCase()}</span></div>
            {qrUrl ? <img className="ticket-qr-image" src={qrUrl} alt="Mã QR vé Metro" /> : <div className="qr-loading">Đang tải QR...</div>}
            <b>{order?.orderCode}</b>
            <small>Trạng thái: {order?.status || 'ISSUED'}</small>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => { if (qrUrl) URL.revokeObjectURL(qrUrl); setSuccess(false); setStep(0); setQrUrl(''); }}>
            Hoàn tất
          </button>
        </div>
      </main>
    );
  }

  const todayStr = vietnamToday();
  const maxDateStr = vietnamTodayPlusDays(7);
  const isSingle = ticketTypes[selected].productCode === SINGLE_PRODUCT_CODE;

  return (
    <main className="page tickets-page">
      <PageHero eyebrow="VÉ & GIÁ VÉ" title="Một tấm vé, trọn hành trình" body="Giá vé được tính trực tiếp từ chính sách đang công bố trên hệ thống Metro." />
      <div className="container section">
        <SectionHead eyebrow="CÁC LOẠI VÉ" title="Lựa chọn dành cho bạn" body="Chọn loại vé để hệ thống tra cứu giá và điều kiện áp dụng hiện hành." />
        <div className="ticket-grid">
          {ticketTypes.map((t, i) => (
            <article className={`ticket-card ${selected === i ? 'selected' : ''}`} key={t.name} onClick={() => setSelected(i)}>
              {t.popular && <span className="popular-tag">PHỔ BIẾN</span>}
              <span className="ticket-icon"><Icon name={t.icon as IconName} /></span>
              <h3>{t.name}</h3>
              <p>{t.note}</p>
              <div className="price">
                <b>{selected === i && quote ? formatVnd(quote.totalAmountMinor) : 'Tra cứu giá'}</b>
                <small>{t.unit}</small>
              </div>
              <ul>{t.features.map((f) => <li key={f}><Icon name="check" size={16} />{f}</li>)}</ul>
              <button type="button" className={selected === i ? 'btn btn-primary full' : 'btn btn-outline full'} onClick={(e) => { e.stopPropagation(); void chooseTicket(i); }}>
                Chọn loại vé
              </button>
            </article>
          ))}
        </div>

        {step > 0 && (
          <div className="purchase-flow">
            <div className="flow-steps">
              {['Chọn vé', 'Hành trình', 'Xác nhận', 'MoMo'].map((s, i) => (
                <span className={i <= step ? 'active' : ''} key={s}><i>{i < step ? <Icon name="check" size={13} /> : i + 1}</i>{s}</span>
              ))}
            </div>
            <div className="flow-content">
              <div>
                <span className="eyebrow">BƯỚC {step + 1}/4</span>
                <h2>{step === 1 ? 'Chọn phạm vi sử dụng' : step === 2 ? 'Xác nhận thông tin vé' : 'Thanh toán MoMo'}</h2>
                <p>
                  {step === 1
                    ? 'Vé lượt yêu cầu ngày đi trong 7 ngày tới và hai ga khác nhau (Gợi ý chuyến — không giữ chỗ).'
                    : step === 2
                      ? (user ? 'Kiểm tra thông tin giá vé tham khảo trước khi tạo đơn.' : 'Bạn sẽ được chuyển tới trang Đăng nhập để tạo đơn và phát hành vé.')
                      : payment
                        ? `Giao dịch ${payment.paymentCode || payment.id} · lần thử ${payment.attemptNumber ?? 1}/3`
                        : 'Hệ thống sẽ mở cổng thanh toán MoMo Sandbox và tự động kiểm tra trạng thái.'}
                </p>

                {step === 1 && (
                  <div className="form-row">
                    {isSingle && (
                      <>
                        <label>Ngày sử dụng<input type="date" value={serviceDate} min={todayStr} max={maxDateStr} onChange={(e) => setServiceDate(e.target.value)} /></label>
                        <label>Ga đi<select value={origin} onChange={(e) => setOrigin(e.target.value)}>{stationsData.map((s) => <option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
                        <label>Ga đến<select value={destination} onChange={(e) => setDestination(e.target.value)}>{stationsData.map((s) => <option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
                      </>
                    )}
                    <label>
                      Đối tượng ưu tiên
                      <select value={eligibilityGroup} onChange={(e) => setEligibilityGroup(e.target.value as typeof eligibilityGroup)}>
                        <option value="ORDINARY">Phổ thông (ORDINARY)</option>
                        <option value="STUDENT">HSSV −10% (STUDENT)</option>
                        <option value="ELDERLY">Người cao tuổi −20% (ELDERLY)</option>
                        {isSingle && <option value="CHILD_UNDER_6">Trẻ &lt;6 tuổi Miễn phí</option>}
                      </select>
                    </label>
                  </div>
                )}

                {step === 2 && (
                  <div className="order-summary">
                    <span>Loại vé <b>{ticketTypes[selected].name}</b></span>
                    <span>Mã sản phẩm <b>{quote?.product?.code || ticketTypes[selected].productCode}</b></span>
                    <span>Nhóm áp dụng <b>{quote?.appliedEligibilityGroup || eligibilityGroup}</b></span>
                    <span className="total">Tổng cộng <b>{quote ? formatVnd(quote.totalAmountMinor) : '—'}</b></span>
                  </div>
                )}

                {step === 3 && (
                  <div className="payment-status">
                    <span className={`payment-badge status-${payment?.status?.toLowerCase() || 'ready'}`}>{payment?.status || 'SẴN SÀNG'}</span>
                    {payment && payment.waitExpiresAt && (
                      <p>
                        {payment.status.toUpperCase() === 'PENDING'
                          ? `Còn ${Math.max(0, Math.ceil((new Date(payment.waitExpiresAt).getTime() - now) / 1000))} giây`
                          : `Hạn chờ ${new Date(payment.waitExpiresAt).toLocaleTimeString('vi-VN')}`} · lần thử {payment.attemptNumber ?? 1}/3
                      </p>
                    )}
                    {payment && ['FAILED', 'EXPIRED', 'CANCELLED'].includes(payment.status.toUpperCase()) && (payment.attemptNumber ?? 1) < 3 && (
                      <button type="button" className="btn btn-outline" onClick={() => void handleRetryPayment()} disabled={busy}>
                        Thử thanh toán lại
                      </button>
                    )}
                  </div>
                )}

                {quote?.fallbackToOrdinary && (
                  <div className="eligibility-warning">Hồ sơ ưu đãi chưa được duyệt hoặc đã hết hạn. Hệ thống đang tính giá vé thường.</div>
                )}
                {error && <div className="inline-api-error">{error}</div>}
              </div>

              <div className="flow-actions">
                {step > 1 && !payment && <button type="button" className="btn btn-light" onClick={() => setStep(step - 1)}>Quay lại</button>}
                {!payment && (
                  <button type="button" className="btn btn-primary" onClick={() => void proceed()} disabled={busy}>
                    {busy ? 'Đang xử lý...' : step === 3 ? 'Thanh toán MoMo' : 'Tiếp tục'} <Icon name="arrow" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

/** /stations — Exact Figma Make StationsPage wired to real /api/v1/stations. */
export function FigmaStationsPage() {
  const [selected, setSelected] = useState(0);
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'active' | 'interchange'>('all');
  const [data, setData] = useState<StationCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    metroApi.stations()
      .then((res) => setData(res.stations ?? []))
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = data.filter((s) => {
    if (filterMode === 'active' && s.status !== 'ACTIVE') return false;
    if (filterMode === 'interchange' && !s.isInterchange) return false;
    return `${s.name} ${s.code}`.toLowerCase().includes(query.toLowerCase());
  });
  const selectedStation = filtered[selected] || filtered[0] || data[0];

  return (
    <main className="page stations-page">
      <PageHero eyebrow="DANH SÁCH NHÀ GA" title="Tìm ga, bắt đầu hành trình" body="Tra cứu vị trí, loại ga và các tuyến kết nối từ dữ liệu Metro." />
      <div className="container station-directory">
        <div className="station-list-panel">
          <div className="search-box">
            <Icon name="search" />
            <input value={query} onChange={(e) => { setQuery(e.target.value); setSelected(0); }} placeholder="Tìm tên ga, mã ga..." />
          </div>
          <div className="filter-pills">
            <button type="button" className={filterMode === 'all' ? 'active' : ''} onClick={() => setFilterMode('all')}>Tất cả</button>
            <button type="button" className={filterMode === 'active' ? 'active' : ''} onClick={() => setFilterMode('active')}>Đang khai thác</button>
            <button type="button" className={filterMode === 'interchange' ? 'active' : ''} onClick={() => setFilterMode('interchange')}>Ga chuyển tuyến</button>
          </div>
          <ApiState loading={loading} error={error} empty={!loading && !error && !filtered.length} onRetry={load} />
          <small className="result-count">{filtered.length} NHÀ GA</small>
          {filtered.map((s, i) => (
            <button type="button" key={s.id} className={`station-list-card ${selected === i ? 'active' : ''}`} onClick={() => setSelected(i)}>
              <span className="station-code">{s.code}</span>
              <span>
                <b>{s.name}</b>
                <small><Icon name="location" size={14} />{s.stationType} · {s.status}</small>
                <em>{s.lines.map((l, idx) => <i key={`${l.lineId}-${idx}`}>{l.lineCode || l.lineName || 'Metro'}</i>)}</em>
              </span>
              <span className="distance">{s.isInterchange ? 'Chuyển tuyến' : ''}<Icon name="chevron" size={15} /></span>
            </button>
          ))}
        </div>
        <div className="directory-map">
          <div className="city-roads" />
          {filtered.slice(0, 5).map((s, i) => (
            <button type="button" key={s.id} className={`map-pin pin-${i} ${selected === i ? 'active' : ''}`} onClick={() => setSelected(i)}>
              <span>{i + 1}</span>
            </button>
          ))}
          {selectedStation && (
            <div className="station-detail-float">
              <span className="line-badge">{selectedStation.lines[0]?.lineCode || 'M'}</span>
              <div>
                <small>NHÀ GA ĐANG CHỌN · {selectedStation.code}</small>
                <h3>{selectedStation.name}</h3>
                <p><Icon name="clock" size={15} /> {selectedStation.status} · {selectedStation.stationType}</p>
              </div>
              <div className="facilities">
                {selectedStation.isInterchange && <Icon name="route" />}
                <Icon name="wheelchair" />
                <Icon name="card" />
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

const editorialArticles = [
  { cat: 'Cẩm nang', date: 'Chuyên mục hành khách', title: '5 mẹo để hành trình Metro thuận tiện hơn', desc: 'Những lưu ý đơn giản giúp bạn chủ động và tiết kiệm thời gian tại nhà ga.', cls: 'news-photo-two' },
  { cat: 'Giao thông xanh', date: 'Chuyên mục đô thị', title: 'Cùng Vietnam Metro giảm dấu chân carbon mỗi ngày', desc: 'Lan toả thói quen di chuyển công cộng văn minh, hiện đại và bền vững.', cls: 'news-photo-three' },
  { cat: 'Ưu đãi', date: 'Chính sách vé', title: 'Hướng dẫn đăng ký hồ sơ ưu tiên Học sinh - Sinh viên & Người cao tuổi', desc: 'Chuẩn bị minh chứng hợp lệ để hưởng mức ưu đãi trực tiếp khi đặt vé.', cls: 'news-photo-four' },
];

/** /service-status & /news — Exact Figma Make NewsPage enriched with live /api/v1/service-status notices & incidents. */
export function FigmaNewsPage() {
  const [query, setQuery] = useState('');
  const [statusData, setStatusData] = useState<ServiceStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    metroApi.serviceStatus()
      .then(setStatusData)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const combined = useMemo(() => {
    const liveNotices = (statusData?.notices ?? []).map((n, idx) => ({
      cat: 'THÔNG BÁO VẬN HÀNH',
      date: n.validFrom ? new Date(n.validFrom).toLocaleString('vi-VN') : 'Trực tuyến',
      title: n.title,
      desc: n.content,
      cls: idx % 2 === 0 ? 'news-photo-main' : 'news-photo-five',
    }));
    const liveIncidents = (statusData?.activeIncidents ?? []).map((inc) => ({
      cat: `SỰ CỐ · ${inc.severity}`,
      date: new Date(inc.occurredAt).toLocaleString('vi-VN'),
      title: inc.title,
      desc: inc.description || `Mã sự cố ${inc.code} · Trạng thái ${inc.status}`,
      cls: 'news-photo-six',
    }));
    const base = [...liveIncidents, ...liveNotices, ...editorialArticles];
    return base.filter((a) => a.title.toLowerCase().includes(query.toLowerCase()));
  }, [statusData, query]);

  return (
    <main className="page news-page">
      <PageHero eyebrow="TÌNH TRẠNG & THÔNG BÁO" title="Chuyển động cùng thành phố"
        body={statusData ? `Trạng thái toàn mạng: ${statusData.overallStatus} · Cập nhật lúc ${new Date(statusData.dataAsOf).toLocaleString('vi-VN')}` : 'Cập nhật thông tin vận hành, sự cố và cẩm nang hành khách.'} />
      <div className="container news-tools">
        <div className="filter-pills">
          <button type="button" className="active">Tất cả ({combined.length})</button>
          {statusData && <button type="button">Trạng thái: {statusData.overallStatus}</button>}
        </div>
        <div className="search-box">
          <Icon name="search" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm thông báo, bài viết..." />
        </div>
      </div>
      <div className="container">
        <ApiState loading={loading} error={error} onRetry={load} />
      </div>
      <div className="container editorial-grid">
        {combined.map((a, i) => (
          <article className={i === 0 ? 'editorial-card lead' : 'editorial-card'} key={`${a.title}-${i}`}>
            <div className={`news-photo ${a.cls}`}><span className="news-tag">{a.cat}</span></div>
            <div>
              <small>{a.date}</small>
              <h2>{a.title}</h2>
              <p>{a.desc}</p>
            </div>
          </article>
        ))}
        {combined.length === 0 && (
          <div className="empty-state"><Icon name="search" size={36} /><h3>Chưa tìm thấy nội dung</h3><p>Thử tìm kiếm với từ khoá khác.</p></div>
        )}
      </div>
    </main>
  );
}

/** /guide — Exact Figma Make GuidePage. */
export function FigmaGuidePage() {
  const steps = [
    ['01', 'Mua hoặc chuẩn bị vé', 'Đặt vé trực tuyến qua MoMo hoặc mua vé tại quầy hỗ trợ nhà ga.', 'ticket'],
    ['02', 'Qua cổng kiểm soát', 'Đưa mã QR trực tuyến cách đầu đọc 5–10 cm và chờ tín hiệu mở cổng.', 'card'],
    ['03', 'Chờ tàu đúng khu vực', 'Theo dõi bảng chỉ dẫn, đứng sau vạch an toàn và nhường khách xuống trước.', 'train'],
    ['04', 'Kết thúc hành trình', 'Quét lại mã QR tại cổng ra để khép hành trình hợp lệ.', 'location'],
  ];

  return (
    <main className="page guide-page">
      <PageHero eyebrow="HƯỚNG DẪN HÀNH KHÁCH" title="Đi Metro, thật đơn giản" body="Từ mua vé đến xuống ga — mọi điều bạn cần biết cho hành trình đầu tiên." />
      <div className="container section">
        <SectionHead eyebrow="BẮT ĐẦU HÀNH TRÌNH" title="4 bước đi Metro" />
        <div className="guide-steps">
          {steps.map(([n, t, d, icon]) => (
            <article key={n}>
              <span className="step-number">{n}</span>
              <span className="guide-icon"><Icon name={icon as IconName} /></span>
              <h3>{t}</h3>
              <p>{d}</p>
            </article>
          ))}
        </div>
        <div className="guide-feature">
          <div className="guide-illustration"><div className="gate"><span /><span /><i>⌁</i></div></div>
          <div>
            <span className="eyebrow light">VÉ ĐIỆN TỬ</span>
            <h2>Quét QR đúng cách</h2>
            <p>Mở sẵn mã QR trực tuyến trước khi đến cổng. Tăng độ sáng màn hình và đặt điện thoại song song với mặt quét.</p>
            <ul>
              <li><Icon name="check" />Không chụp màn hình vé để chia sẻ (Cache-Control: no-store)</li>
              <li><Icon name="check" />Mỗi mã QR chỉ dành cho một hành khách</li>
              <li><Icon name="check" />Liên hệ nhân viên nhà ga nếu cổng cần hỗ trợ QR</li>
            </ul>
          </div>
        </div>
        <SectionHead eyebrow="AN TOÀN & VĂN MINH" title="Cùng tạo nên hành trình đẹp" />
        <div className="etiquette-grid">
          {['Đứng sau vạch an toàn', 'Nhường ghế ưu tiên', 'Không ăn uống trên tàu', 'Giữ trật tự, vệ sinh'].map((x, i) => (
            <div key={x}><span>0{i + 1}</span><b>{x}</b></div>
          ))}
        </div>
      </div>
    </main>
  );
}

/** /support — Exact Figma Make SupportPage layout, strictly without fake ticket submission. */
export function FigmaSupportPage() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(0);
  const faqs = [
    ['Tôi có thể mua vé Metro ở đâu?', 'Bạn có thể đặt vé lượt, vé ngày, vé tuần, vé tháng trực tuyến ngay trên cổng Vietnam Metro (thanh toán MoMo) hoặc tại quầy nhà ga.'],
    ['Vé QR có thể dùng khi không có mạng không?', 'Không. Cổng soát vé xác thực trực tuyến (Online-only) và mã QR không lưu đệm ngoại tuyến để đảm bảo an toàn chống sao chép.'],
    ['Làm gì khi điện thoại hết pin tại cổng soát vé?', 'Vui lòng gặp nhân viên nhà ga để được Tra cứu vé có kiểm toán và Hỗ trợ hiển thị/cấp lại QR sau khi xác minh danh tính.'],
    ['Trẻ em có được miễn phí vé không?', 'Trẻ em dưới 6 tuổi được miễn phí Vé lượt khi đi cùng người giám hộ có liên kết hợp lệ và quét cặp tại cổng.'],
  ];

  return (
    <main className="page support-page">
      <PageHero eyebrow="TRUNG TÂM HỖ TRỢ" title="Chúng tôi luôn sẵn sàng" body="Tìm câu trả lời nhanh hoặc liên hệ trực tiếp đội ngũ vận hành tại nhà ga Vietnam Metro." />
      <div className="container support-grid">
        <div>
          <span className="eyebrow">LIÊN HỆ NHANH</span>
          <h2>Bạn cần hỗ trợ gì?</h2>
          <div className="support-cards">
            <div><span><Icon name="phone" /></span><small>ĐƯỜNG DÂY NÓNG</small><b>1900 1296</b><p>05:00 — 23:00 hàng ngày</p></div>
            <div><span><Icon name="mail" /></span><small>EMAIL HỖ TRỢ</small><b>hotro@vietnammetro.vn</b><p>Tiếp nhận thông tin hành khách</p></div>
          </div>
          <h2>Câu hỏi thường gặp</h2>
          <div className="faq-list">
            {faqs.map(([q, a], i) => (
              <div className={open === i ? 'open' : ''} key={q}>
                <button type="button" onClick={() => setOpen(open === i ? -1 : i)}>
                  <span>{q}</span><Icon name={open === i ? 'minus' : 'plus'} />
                </button>
                {open === i && <p>{a}</p>}
              </div>
            ))}
          </div>
        </div>

        <div className="feedback-form">
          <span className="eyebrow">DỊCH VỤ TRỰC TUYẾN</span>
          <h2>Hỗ trợ vé &amp; giao dịch</h2>
          <p>Các nghiệp vụ hoàn tiền, đổi vé do sự cố và xác thực hồ sơ ưu tiên được xử lý trực tiếp trong Không gian Hành khách (có đối soát trên hệ thống).</p>
          <div style={{ display: 'grid', gap: 10, marginTop: 20 }}>
            <button type="button" className="btn btn-primary full" onClick={() => navigate('/app/refunds')}>
              Yêu cầu hoàn tiền vé <Icon name="arrow" />
            </button>
            <button type="button" className="btn btn-outline full" onClick={() => navigate('/app/ticket-changes')}>
              Đổi vé do sự cố vận hành
            </button>
            <button type="button" className="btn btn-outline full" onClick={() => navigate('/app/eligibility')}>
              Nộp hồ sơ ưu tiên HSSV / NCT
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}

type AuthMode = 'login' | 'register' | 'verify';
type AuthField = 'email' | 'password' | 'fullName' | 'birthDate' | 'code';
const AUTH_FIELDS: readonly AuthField[] = ['email', 'password', 'fullName', 'birthDate', 'code'];

/** /login — UC01–UC04 Auth flow wired to BE-03 contract, in-memory session & per-field 400 errors. */
export function FigmaLoginPage() {
  const navigate = useNavigate();
  const returnTo = (useLocation().state as { returnTo?: string } | null)?.returnTo;
  const establishSession = useSessionStore((s) => s.establishSession);
  const [mode, setMode] = useState<AuthMode>('login');
  const [form, setForm] = useState({ email: '', password: '', fullName: '', birthDate: '', code: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap<AuthField>>({});
  const [infoMsg, setInfoMsg] = useState('');
  const [showRecovery, setShowRecovery] = useState(false);

  const switchMode = (next: AuthMode) => {
    setMode(next); setError(''); setErrorCode(undefined); setFieldErrors({}); setInfoMsg(''); setShowRecovery(false);
  };
  const setVal = (field: AuthField, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(''); setErrorCode(undefined); setInfoMsg('');
    const errs: FieldErrorMap<AuthField> = {};
    const trimmedEmail = form.email.trim();
    if (!trimmedEmail) errs.email = 'Vui lòng nhập email.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail) || trimmedEmail.length > 256) errs.email = 'Email không đúng định dạng.';
    if (mode !== 'verify') {
      if (!form.password) errs.password = 'Vui lòng nhập mật khẩu.';
      else if (mode === 'register' && (form.password.length < 8 || form.password.length > 128)) errs.password = 'Mật khẩu phải từ 8 đến 128 ký tự.';
    }
    if (mode === 'register') {
      if (!form.fullName.trim()) errs.fullName = 'Vui lòng nhập họ và tên.';
      else if (form.fullName.trim().length > 200) errs.fullName = 'Họ và tên tối đa 200 ký tự.';
      const today = new Date().toISOString().slice(0, 10);
      if (!form.birthDate) errs.birthDate = 'Vui lòng chọn ngày sinh.';
      else if (form.birthDate >= today) errs.birthDate = 'Ngày sinh phải trước ngày hôm nay.';
    }
    if (mode === 'verify' && !/^\d{6}$/.test(form.code.trim())) errs.code = 'Mã xác minh phải gồm đúng 6 chữ số.';
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs); setError('Vui lòng kiểm tra lại các trường được đánh dấu.'); return;
    }
    setFieldErrors({}); setBusy(true);
    try {
      if (mode === 'register') {
        const res = await authApi.register({ email: trimmedEmail, password: form.password, fullName: form.fullName.trim(), birthDate: form.birthDate });
        setInfoMsg(res.devVerificationCode
          ? `Đăng ký thành công. Mã xác minh môi trường dev: ${res.devVerificationCode}`
          : 'Đăng ký thành công. Vui lòng nhập mã OTP 6 số đã gửi tới email của bạn.');
        setMode('verify');
      } else if (mode === 'verify') {
        await authApi.verifyEmail({ email: trimmedEmail, code: form.code.trim() });
        setForm((p) => ({ ...p, code: '' }));
        setInfoMsg('Xác minh email thành công! Bạn có thể đăng nhập ngay.');
        setMode('login');
      } else {
        const tokens = await authApi.login({ email: trimmedEmail, password: form.password });
        const me = await authApi.me(tokens.accessToken);
        const roles = (me.roles ?? ['Passenger']) as MetroRole[];
        establishSession(tokens, { ...me, roles });
        navigate(resolvePostLoginPath(roles, returnTo), { replace: true });
      }
    } catch (err) {
      const parsed = parseApiFieldErrors(err, AUTH_FIELDS);
      setFieldErrors(parsed.fieldErrors); setError(parsed.summary); setErrorCode(parsed.code);
    } finally {
      setBusy(false);
    }
  };

  const renderField = (field: AuthField, label: string, icon: IconName, props: Record<string, unknown>, hint?: string) => (
    <label key={field}>
      {label}
      <div className={`input-like${fieldErrors[field] ? ' fe-input-error' : ''}`}>
        <Icon name={icon} />
        <input {...props} value={form[field]} onChange={(e) => setVal(field, e.target.value)}
          aria-invalid={Boolean(fieldErrors[field])} aria-describedby={fieldErrors[field] ? `auth-${field}-err` : undefined} />
      </div>
      {hint && <span className="fe-field-hint">{hint}</span>}
      {fieldErrors[field] && <span id={`auth-${field}-err`} className="fe-field-error" role="alert">{fieldErrors[field]}</span>}
    </label>
  );

  return (
    <main className="auth-page">
      <div className="auth-visual">
        <div className="auth-overlay">
          <Logo inverse />
          <span className="eyebrow light">VIETNAM METRO</span>
          <h1>Hành trình của bạn,<br />theo cách riêng.</h1>
          <p>Quản lý vé QR trực tuyến, cập nhật hồ sơ hành khách và đăng ký xét duyệt thẻ ưu tiên.</p>
        </div>
      </div>
      <div className="auth-form-wrap">
        <form className="auth-form" onSubmit={submit} noValidate>
          <span className="eyebrow">{mode === 'register' ? 'TẠO TÀI KHOẢN' : mode === 'verify' ? 'KÍCH HOẠT TÀI KHOẢN' : 'CHÀO MỪNG TRỞ LẠI'}</span>
          <h1>{mode === 'register' ? 'Bắt đầu hành trình' : mode === 'verify' ? 'Xác minh email' : 'Đăng nhập'}</h1>
          <div className="fe-auth-tabs" role="tablist" aria-label="Chế độ xác thực">
            {([['login', 'Đăng nhập'], ['register', 'Đăng ký'], ['verify', 'Xác minh email']] as const).map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={mode === key}
                className={`fe-auth-tab${mode === key ? ' active' : ''}`} onClick={() => switchMode(key)}>{label}</button>
            ))}
          </div>
          {mode === 'register' && <>
            {renderField('fullName', 'Họ và tên', 'user', { placeholder: 'Nguyễn Văn An' })}
            {renderField('birthDate', 'Ngày sinh', 'calendar', { type: 'date' })}
          </>}
          {renderField('email', 'Email', 'mail', { type: 'email', placeholder: 'email@vidu.vn', autoComplete: 'email' })}
          {mode !== 'verify' && renderField('password', 'Mật khẩu', 'shield',
            { type: 'password', placeholder: '••••••••', autoComplete: mode === 'register' ? 'new-password' : 'current-password' },
            mode === 'register' ? 'Tối thiểu 8 ký tự, gồm chữ hoa, chữ thường, chữ số và ký tự đặc biệt.' : undefined)}
          {mode === 'verify' && renderField('code', 'Mã xác minh 6 chữ số', 'shield', { inputMode: 'numeric', maxLength: 6, placeholder: '123456' })}
          {error && <div className="fe-alert fe-alert-error" role="alert">
            {error}
            {errorCode === 'EMAIL_NOT_VERIFIED' && <div><button type="button" className="text-link" onClick={() => switchMode('verify')}>Nhập mã xác minh email ngay</button></div>}
          </div>}
          {infoMsg && <div className="fe-alert fe-alert-success" role="status">{infoMsg}</div>}
          <button type="submit" className="btn btn-primary full" disabled={busy}>
            {busy ? 'Đang xử lý...' : mode === 'register' ? 'Tạo tài khoản' : mode === 'verify' ? 'Xác minh email' : 'Đăng nhập'} <Icon name="arrow" />
          </button>
          {mode === 'login' && (
            <div className="remember">
              <span>Phiên lưu trong bộ nhớ ứng dụng</span>
              <button type="button" onClick={() => setShowRecovery((v) => !v)}>Quên mật khẩu?</button>
            </div>
          )}
          {showRecovery && <div className="fe-alert fe-alert-info" role="status">Chức năng tự khôi phục mật khẩu (UC04) hiện chưa mở API trong phiên bản BE-03. Vui lòng liên hệ quầy hỗ trợ nhà ga hoặc hotline 1900 1296.</div>}
        </form>
      </div>
    </main>
  );
}
