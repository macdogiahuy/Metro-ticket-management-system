import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { authApi, bookingApi, metroApi, paymentApi } from '../../api/endpoints';
import type {
  BookingResponse, FareQuoteResponse, JourneyOption,
  PaymentResponse,
} from '../../api/types';
import { useSessionStore, type MetroRole } from '../../app/session-store';
import { parseApiFieldErrors, resolvePostLoginPath, type FieldErrorMap } from '../auth/authProblem';
import { ApiState, Icon, Logo, PageHero, SectionHead, type IconName } from '../../components/common/MetroBrand';
import {
  ELIGIBILITY_LABELS, EXPIRY_RULE_LABELS, LINE_TOKEN_COLORS, PRICING_SOURCE_LABELS,
  formatCatalogError, formatCatalogTime, formatVnd, getCatalogTicketTypes, getStatusMeta, getVietnamDateIso, orderedStopsForDirection,
  type CatalogProductType, type EligibilityGroupCode,
} from './catalogHelpers';
import { StationReferencePanel } from './StationReferencePanel';

const navItems: { label: string; to: string; match: string[] }[] = [
  { label: 'Trang chủ', to: '/', match: ['/'] },
  { label: 'Bản đồ Metro', to: '/network', match: ['/network', '/map'] },
  { label: 'Tuyến đường', to: '/routes', match: ['/routes'] },
  { label: 'Giá vé', to: '/fare', match: ['/fare', '/tickets'] },
  { label: 'Nhà ga', to: '/stations', match: ['/stations'] },
  { label: 'Tình trạng', to: '/service-status', match: ['/service-status', '/news'] },
  { label: 'Hỗ trợ', to: '/support', match: ['/support', '/guide'] },
];

function resolveTicketIndex(param: string | null): number {
  if (!param) return 0;
  const upper = param.trim().toUpperCase();
  const idx = getCatalogTicketTypes().findIndex(
    (t) => t.productCode.toUpperCase() === upper || t.productType === upper,
  );
  return idx >= 0 ? idx : 0;
}

function resolveEligibilityGroup(param: string | null): EligibilityGroupCode {
  const upper = param?.trim().toUpperCase();
  if (upper === 'STUDENT' || upper === 'ELDERLY' || upper === 'CHILD_UNDER_6') return upper;
  return 'ORDINARY';
}

function useLines(status = '') {
  const query = useQuery({
    queryKey: ['catalog', 'lines', status || 'all'],
    queryFn: () => metroApi.lines(status ? { status } : {}),
    staleTime: 60_000,
  });
  return {
    data: query.data?.lines ?? [],
    dataAsOf: query.data?.dataAsOf ?? '',
    loading: query.isPending,
    error: query.isError ? formatCatalogError(query.error, 'Không thể tải danh sách tuyến Metro.') : '',
    reload: () => { void query.refetch(); },
  };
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

  const workspacePath = user ? resolvePostLoginPath(user.roles) : '/login';

  const handleLogout = async () => {
    clearSession();
    go('/');
    try {
      if (refreshToken) await authApi.logout(refreshToken);
    } catch {
      // Clear local in-memory session even if network call fails.
    }
  };

  const isLoginRoute = pathname === '/login';

  return (
    <div className="app">
      <a className="skip-link" href="#public-main">Bỏ qua điều hướng</a>
      <header className="header">
        <div className="nav-wrap">
          <button type="button" className="brand-button" onClick={() => go('/')}>
            <Logo />
          </button>
          <nav id="public-navigation" className={open ? 'nav open' : 'nav'} aria-label="Điều hướng chính">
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
            <button type="button" className="menu-button" onClick={() => setOpen(!open)} aria-label={open ? 'Đóng trình đơn' : 'Mở trình đơn'} aria-expanded={open} aria-controls="public-navigation">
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

export type JourneySearchSnapshot = {
  options: JourneyOption[];
  origin: { id: string; code: string; name: string };
  destination: { id: string; code: string; name: string };
  dataAsOf: string;
  date: string;
  productCode: string;
  productType: CatalogProductType;
  productAvailable: boolean;
  eligibilityGroup: EligibilityGroupCode;
  quote: FareQuoteResponse | null;
  quoteError: string;
};

/** UC08 JourneyForm aligned to BE-05 /api/v1/journeys & BE-06 /api/v1/fares/quote. */
export function JourneyForm({
  compact = false,
  onResults,
  onError,
}: {
  compact?: boolean;
  onResults?: (options: JourneyOption[], snapshot: JourneySearchSnapshot) => void;
  onError?: () => void;
}) {
  const [searchParams] = useSearchParams();
  const [from, setFrom] = useState(() => searchParams.get('origin') || '');
  const [to, setTo] = useState(() => searchParams.get('destination') || '');
  const [date, setDate] = useState(() => searchParams.get('date') || getVietnamDateIso(0));
  const [productIdx, setProductIdx] = useState(() => resolveTicketIndex(searchParams.get('product')));
  const [eligibilityGroup, setEligibilityGroup] = useState<EligibilityGroupCode>(() => resolveEligibilityGroup(searchParams.get('group')));
  const [result, setResult] = useState<JourneyOption | null>(null);
  const [optionsCount, setOptionsCount] = useState(0);
  const [quote, setQuote] = useState<FareQuoteResponse | null>(null);
  const [quoteError, setQuoteError] = useState('');
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  const stationsQuery = useQuery({
    queryKey: ['catalog', 'stations', 'ACTIVE'],
    queryFn: () => metroApi.stations({ status: 'ACTIVE' }),
    staleTime: 60_000,
  });

  const ticketTypes = getCatalogTicketTypes();
  const stationOptions = stationsQuery.data?.stations ?? [];
  const effectiveFrom = from || stationOptions[0]?.id || '';
  const effectiveTo = to || stationOptions.find((s) => s.id !== effectiveFrom)?.id || stationOptions[1]?.id || '';
  const selectedSpec = ticketTypes[productIdx] ?? ticketTypes[0];
  const isSingle = selectedSpec.productType === 'SINGLE_TRIP';
  const stationsErr = stationsQuery.isError ? formatCatalogError(stationsQuery.error, 'Không thể tải danh sách nhà ga đang phục vụ.') : '';

  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (!effectiveFrom || !effectiveTo) {
      setError('Vui lòng chọn đầy đủ ga đi và ga đến.');
      onError?.();
      return;
    }
    if (effectiveFrom === effectiveTo) {
      setError('Ga đi và ga đến phải khác nhau. Vui lòng chọn lại.');
      onError?.();
      return;
    }
    setSearching(true);
    setError('');
    setResult(null);
    setOptionsCount(0);
    setQuote(null);
    setQuoteError('');
    try {
      const journeys = await metroApi.journeys(effectiveFrom, effectiveTo);
      const best = journeys.options[0] || null;
      const quoteOriginId = best?.legs[0]?.fromStationId || effectiveFrom;
      const quoteDestId = best?.legs.at(-1)?.toStationId || effectiveTo;
      setResult(best);
      setOptionsCount(journeys.options.length);
      let nextQuote: FareQuoteResponse | null = null;
      let nextQuoteError = '';
      if (!selectedSpec.available) {
        nextQuoteError = 'Loại vé này chưa được công bố trong hệ thống hiện tại.';
        setQuoteError(nextQuoteError);
      } else {
        try {
          nextQuote = await metroApi.fareQuote({
            productCode: selectedSpec.productCode,
            originStationId: isSingle ? quoteOriginId : undefined,
            destinationStationId: isSingle ? quoteDestId : undefined,
            travelDate: isSingle ? date : undefined,
            eligibilityGroup,
          });
          setQuote(nextQuote);
        } catch (qErr) {
          nextQuoteError = formatCatalogError(qErr, 'Chưa thể tra cứu giá tham khảo.');
          setQuoteError(nextQuoteError);
        }
      }
      onResults?.(journeys.options, {
        options: journeys.options,
        origin: journeys.origin,
        destination: journeys.destination,
        dataAsOf: journeys.dataAsOf,
        date,
        productCode: selectedSpec.productCode,
        productType: selectedSpec.productType,
        productAvailable: selectedSpec.available,
        eligibilityGroup,
        quote: nextQuote,
        quoteError: nextQuoteError,
      });
    } catch (err) {
      setError(formatCatalogError(err, 'Không thể tìm hành trình.'));
      onError?.();
    } finally {
      setSearching(false);
    }
  };

  const fromStation = stationOptions.find((s) => s.id === effectiveFrom);
  const toStation = stationOptions.find((s) => s.id === effectiveTo);
  const todayStr = getVietnamDateIso(0);
  const maxDateStr = getVietnamDateIso(7);

  return (
    <div className={`journey-widget ${compact ? 'compact' : ''}`}>
      <div className="journey-title">
        <span className="icon-tile"><Icon name="route" /></span>
        <div><span>LẬP KẾ HOẠCH</span><h3>Hành trình của bạn</h3></div>
        <span className="demo-pill">KHÔNG GIỮ CHỖ</span>
      </div>
      <ApiState
        loading={stationsQuery.isPending}
        error={stationsErr}
        empty={!stationsQuery.isPending && !stationsErr && !stationOptions.length}
        onRetry={() => void stationsQuery.refetch()}
      />
      <form className="journey-form" onSubmit={search}>
        <label>
          <span>Ga đi</span>
          <div className="select-like">
            <i className="station-dot red" />
            <select aria-label="Ga đi" value={effectiveFrom} onChange={(e) => setFrom(e.target.value)} disabled={stationsQuery.isPending}>
              {stationOptions.map((s) => <option value={s.id} key={s.id}>{s.name} ({s.code})</option>)}
            </select>
          </div>
        </label>
        <button type="button" className="swap-button" onClick={() => { setFrom(effectiveTo); setTo(effectiveFrom); }} aria-label="Đổi ga đi và ga đến">
          <Icon name="swap" size={18} />
        </button>
        <label>
          <span>Ga đến</span>
          <div className="select-like">
            <i className="station-dot green" />
            <select aria-label="Ga đến" value={effectiveTo} onChange={(e) => setTo(e.target.value)} disabled={stationsQuery.isPending}>
              {stationOptions.map((s) => <option value={s.id} key={s.id}>{s.name} ({s.code})</option>)}
            </select>
          </div>
        </label>
        <label>
          <span>Ngày đi</span>
          <div className="input-like">
            <Icon name="calendar" size={18} />
            <input type="date" aria-label="Ngày đi" value={date} min={todayStr} max={maxDateStr} onChange={(e) => setDate(e.target.value)} />
          </div>
        </label>
        <label>
          <span>Loại vé</span>
          <div className="input-like">
            <Icon name="ticket" size={18} />
            <select aria-label="Loại vé" value={productIdx} onChange={(e) => setProductIdx(Number(e.target.value))}>
              {ticketTypes.map((t, idx) => <option value={idx} key={t.productType}>{t.name}</option>)}
            </select>
          </div>
        </label>
        <label>
          <span>Đối tượng</span>
          <div className="input-like">
            <Icon name="user" size={18} />
            <select aria-label="Đối tượng" value={eligibilityGroup} onChange={(e) => setEligibilityGroup(e.target.value as EligibilityGroupCode)}>
              <option value="ORDINARY">Phổ thông</option>
              <option value="STUDENT">HSSV −10%</option>
              <option value="ELDERLY">NCT −20%</option>
              <option value="CHILD_UNDER_6">Trẻ &lt;6 tuổi</option>
            </select>
          </div>
        </label>
        <button type="submit" className="btn btn-primary journey-submit" disabled={searching || stationsQuery.isPending || !stationOptions.length}>
          <Icon name="search" size={18} /> {searching ? 'Đang tìm...' : 'Tìm hành trình'}
        </button>
      </form>
      {error && <div className="inline-api-error" role="alert">{error}</div>}
      {result && !onResults && (
        <div className="quick-result">
          <div className="result-route">
            <span className="line-badge">{result.optionIndex}</span>
            <div>
              <b>{fromStation?.name} → {toStation?.name}</b>
              <small>
                Phương án {result.optionIndex}{optionsCount > 1 ? ` / ${optionsCount} gợi ý tối ưu` : ''} · giá theo cặp ga đi–đến (không giữ chỗ)
              </small>
            </div>
          </div>
          <div><small>Thời gian</small><b>{result.estimatedDurationMinutes} phút</b></div>
          <div><small>Chặng</small><b>{result.segmentCount} chặng</b></div>
          <div><small>Chuyển tuyến</small><b>{result.transferCount ? `${result.transferCount} lần` : 'Đi thẳng'}</b></div>
          <div><small>Giá tham khảo</small><b>{quote ? (quote.isFreeTicket ? 'Miễn phí (0 ₫)' : formatVnd(quote.totalAmountMinor, quote.currency)) : 'Xem chi tiết giá'}</b></div>
        </div>
      )}
      {!onResults && quoteError && <div className="fe-alert fe-alert-error" role="alert">{quoteError}</div>}
      {!onResults && quote?.fallbackToOrdinary && (
        <div className="eligibility-warning">{quote.eligibilityNote || 'Hồ sơ ưu đãi chưa hợp lệ hoặc hết hạn; hệ thống đang tạm tính theo giá vé thường.'}</div>
      )}
    </div>
  );
}

/** / — Exact Figma Make Home Page. */
export function FigmaHomePage() {
  const navigate = useNavigate();
  const liveLines = useLines();
  const activeLines = liveLines.data.filter((l) => l.status === 'ACTIVE');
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
          {liveLines.data.slice(0, 3).map((route, index) => {
            const tokenColor = LINE_TOKEN_COLORS[index % LINE_TOKEN_COLORS.length];
            const statusMeta = getStatusMeta(route.status);
            return (
              <article className="route-card" key={route.id}>
                <div className="route-top">
                  <span className="route-number" style={{ background: tokenColor }}>{route.code}</span>
                  <span className={`fe-status-pill fe-tone-${statusMeta.tone}`}>{statusMeta.label}</span>
                </div>
                <h3>Tuyến {route.code}</h3>
                <p>{route.name}</p>
                <div className="mini-line">
                  <i style={{ background: tokenColor }} />
                  <span style={{ background: tokenColor }} />
                  <i style={{ background: tokenColor }} />
                </div>
                <div className="route-meta">
                  <span><small>SỐ NHÀ GA</small><b>{route.stationCount} ga</b></span>
                  <span><small>CẬP NHẬT</small><b>{formatCatalogTime(route.updatedAt)}</b></span>
                </div>
                <button type="button" onClick={() => go('/routes')}>Xem chi tiết tuyến <Icon name="arrow" size={17} /></button>
              </article>
            );
          })}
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
  const mapQuery = useQuery({
    queryKey: ['public', 'map-page'],
    queryFn: async () => {
      const [map, stationResponse] = await Promise.all([metroApi.map(), metroApi.stations()]);
      return { map, stations: stationResponse.stations ?? [] };
    },
  });
  const mapData = mapQuery.data?.map ?? null;
  const stationData = mapQuery.data?.stations ?? [];
  const mapError = mapQuery.isError ? formatCatalogError(mapQuery.error, 'Không thể tải bản đồ Metro.') : '';
  const loading = mapQuery.isLoading;

  const lines = mapData?.lines ?? [];
  const stationDetail = stationData.find((s) => s.id === selectedId) || stationData[0];

  return (
    <main className="page map-page">
      <PageHero eyebrow="BẢN ĐỒ MẠNG LƯỚI" title="Khám phá Metro Việt Nam" body="Bản đồ trực tuyến đồng bộ tuyến, nhà ga, tọa độ và điểm chuyển tuyến từ dữ liệu Metro." />
      <div className="container map-toolbar">
        <div className="search-box">
          <Icon name="search" />
          <input list="metro-stations" placeholder="Tìm tên nhà ga..." aria-label="Tìm nhà ga trên bản đồ" onChange={(e) => {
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
        <ApiState loading={loading} error={mapError} empty={!loading && !mapError && lines.length === 0 && stationData.length === 0}
          onRetry={() => void mapQuery.refetch()} />
      </div>

      {(loading || (!mapError && (mapData !== null || stationData.length > 0))) && <div className="container metro-map-layout">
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
            <button type="button" className="btn btn-primary full"
              onClick={() => navigate(stationDetail ? `/journeys?origin=${stationDetail.id}` : '/journeys')}>
              Bắt đầu từ ga này <Icon name="arrow" />
            </button>
          </div>
        </aside>
      </div>}
    </main>
  );
}

/** /journeys & /planner — UC08 route search with legs, transfers, tied-option selection & fare preview. */
export function FigmaPlannerPage() {
  const navigate = useNavigate();
  const [snapshot, setSnapshot] = useState<JourneySearchSnapshot | null>(null);
  const [searched, setSearched] = useState(false);
  const [selectedOptionIdx, setSelectedOptionIdx] = useState(1);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const quoteReqRef = useRef(0);

  const handleResults = (_options: JourneyOption[], next: JourneySearchSnapshot) => {
    quoteReqRef.current += 1;
    setQuoteLoading(false);
    setSnapshot(next);
    setSearched(true);
    setSelectedOptionIdx(next.options[0]?.optionIndex ?? 1);
  };

  const selectOption = async (opt: JourneyOption) => {
    setSelectedOptionIdx(opt.optionIndex);
    if (!snapshot) return;
    const reqId = ++quoteReqRef.current;
    if (!snapshot.productAvailable) {
      setQuoteLoading(false);
      setSnapshot((cur) => (cur ? { ...cur, quote: null, quoteError: 'Loại vé này chưa được công bố trong hệ thống hiện tại.' } : cur));
      return;
    }
    const isSingle = snapshot.productType === 'SINGLE_TRIP';
    const optOriginId = opt.legs[0]?.fromStationId || snapshot.origin.id;
    const optDestId = opt.legs.at(-1)?.toStationId || snapshot.destination.id;
    setQuoteLoading(true);
    try {
      const nextQuote = await metroApi.fareQuote({
        productCode: snapshot.productCode,
        originStationId: isSingle ? optOriginId : undefined,
        destinationStationId: isSingle ? optDestId : undefined,
        travelDate: isSingle ? snapshot.date : undefined,
        eligibilityGroup: snapshot.eligibilityGroup,
      });
      if (quoteReqRef.current === reqId) {
        setSnapshot((cur) => (cur ? { ...cur, quote: nextQuote, quoteError: '' } : cur));
      }
    } catch (qErr) {
      if (quoteReqRef.current === reqId) {
        setSnapshot((cur) => (cur ? { ...cur, quote: null, quoteError: formatCatalogError(qErr, 'Chưa thể tra cứu giá tham khảo.') } : cur));
      }
    } finally {
      if (quoteReqRef.current === reqId) setQuoteLoading(false);
    }
  };

  const options = snapshot?.options ?? [];
  const goToFare = (opt: JourneyOption) => {
    if (!snapshot) return;
    const params = new URLSearchParams({
      origin: opt.legs[0]?.fromStationId || snapshot.origin.id,
      destination: opt.legs.at(-1)?.toStationId || snapshot.destination.id,
      date: snapshot.date,
      product: snapshot.productCode,
      group: snapshot.eligibilityGroup,
    });
    navigate(`/fare?${params.toString()}`);
  };

  return (
    <main className="page planner-page">
      <PageHero eyebrow="LẬP KẾ HOẠCH HÀNH TRÌNH (UC08)" title="Đi đâu cũng dễ dàng" body="Chọn ga đi, ga đến để xem phương án ít chặng nhất, điểm chuyển tuyến và giá vé tham khảo." />
      <div className="container planner-page-wrap">
        <JourneyForm compact onResults={handleResults} onError={() => { setSnapshot(null); setSearched(false); }} />
        {searched && snapshot && options.length > 0 && (
          <div className="journey-results">
            <div className="results-head">
              <div>
                <span className="eyebrow">{String(options.length).padStart(2, '0')} GỢI Ý TỐI ƯU</span>
                <h2>{snapshot.origin.name} → {snapshot.destination.name}</h2>
                <p className="fe-catalog-meta">Cập nhật: {formatCatalogTime(snapshot.dataAsOf)} · Ưu tiên ít chặng nhất, sau đó ít chuyển tuyến nhất (BR-050)</p>
              </div>
              <span className="demo-pill">KHÔNG GIỮ CHỖ · CHƯA TẠO ĐƠN</span>
            </div>
            {options.length > 1 && (
              <p className="fe-catalog-meta">
                Có {options.length} phương án tối ưu tương đương — chọn phương án để cập nhật giá tham khảo (BE-06 <code>/api/v1/fares/quote</code> tính giá theo cặp ga đi–đến của hành trình tối ưu).
              </p>
            )}
            {snapshot.quote?.fallbackToOrdinary && (
              <div className="fe-alert fe-alert-error" role="status">
                {snapshot.quote.eligibilityNote || 'Hồ sơ ưu đãi chưa hợp lệ hoặc đã hết hạn; hệ thống tạm tính theo giá vé phổ thông.'}
              </div>
            )}
            {!snapshot.quote?.fallbackToOrdinary && snapshot.quote?.verificationRequired && (
              <div className="fe-alert fe-alert-info" role="status">
                {snapshot.quote.eligibilityNote || 'Giá tham khảo cho nhóm ưu tiên; khi thanh toán thật cần hồ sơ ưu đãi đã xác thực.'}
              </div>
            )}
            {snapshot.quoteError && <div className="fe-alert fe-alert-error" role="alert">{snapshot.quoteError}</div>}

            {options.map((opt) => {
              const isSelected = opt.optionIndex === selectedOptionIdx;
              return (
                <article key={opt.optionIndex} className={`route-option ${isSelected ? 'recommended' : ''}`}>
                  {isSelected && <span className="recommend-tag">{options.length > 1 ? 'ĐANG CHỌN' : 'ĐỀ XUẤT'}</span>}
                  <div className="route-time">
                    <b>Phương án {opt.optionIndex}</b>
                    <span>{opt.estimatedDurationMinutes} phút</span>
                    <b>{(opt.totalDistanceMeters / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km</b>
                  </div>
                  <div className="route-visual">
                    <span className="station-node" /><i className="walk-line" />
                    <span className="line-badge">{opt.legs[0]?.lineCode || opt.segmentCount}</span><i className="travel-line" />
                    {opt.transferCount > 0 && <><span className="line-badge green-bg">{opt.legs[1]?.lineCode || opt.transferCount}</span><i className="travel-line green-bg" /></>}
                    <span className="station-node end" />
                  </div>
                  <div className="option-meta">
                    <span><small>SỐ CHẶNG</small><b>{opt.segmentCount} chặng</b></span>
                    <span><small>THỜI GIAN</small><b>{opt.estimatedDurationMinutes} phút</b></span>
                    <span><small>CHUYỂN TUYẾN</small><b>{opt.transferCount ? `${opt.transferCount} lần` : 'Đi thẳng'}</b></span>
                    <span><small>KHOẢNG CÁCH</small><b>{opt.totalDistanceMeters.toLocaleString('vi-VN')} m</b></span>
                  </div>
                  <div className="fe-leg-list">
                    {opt.legs.map((leg, idx) => (
                      <div key={`${opt.optionIndex}-${leg.lineId}-${idx}`} className="fe-leg-row">
                        <span className="fe-status-pill fe-tone-info">{leg.lineCode}</span>
                        <b>{leg.lineName}</b>
                        <span>{leg.fromStationName} → {leg.toStationName}</span>
                        <span className="fe-catalog-meta">
                          {leg.segmentCount} chặng · {Math.max(1, Math.round(leg.travelTimeSeconds / 60))} phút
                        </span>
                        {leg.stations && leg.stations.length > 0 && (
                          <div className="fe-leg-stops">Qua ga: {leg.stations.map((st) => st.name).join(' → ')}</div>
                        )}
                      </div>
                    ))}
                    {opt.transfers.map((tr) => (
                      <div key={`${opt.optionIndex}-tr-${tr.stationId}`} className="fe-transfer-note">
                        Chuyển tuyến tại <b>{tr.stationName}</b>
                        {tr.fromLineCode && tr.toLineCode ? ` (${tr.fromLineCode} → ${tr.toLineCode})` : ''}
                        {' '}· tối thiểu {Math.max(1, Math.ceil(tr.minTransferSeconds / 60))} phút ({tr.minTransferSeconds}s)
                      </div>
                    ))}
                  </div>
                  <div className="fe-option-actions">
                    <span className="fe-catalog-meta">
                      {!isSelected
                        ? 'Chọn phương án này để tra cứu giá tham khảo'
                        : quoteLoading
                          ? 'Đang cập nhật giá tham khảo...'
                          : snapshot.quote
                            ? <>Giá tham khảo (Phương án {opt.optionIndex}): <b>{snapshot.quote.isFreeTicket ? 'Miễn phí (0 ₫)' : formatVnd(snapshot.quote.totalAmountMinor, snapshot.quote.currency)}</b> · theo cặp ga đi–đến, chưa tạo đơn</>
                            : 'Tra cứu hành trình chưa tạo đơn đặt vé'}
                    </span>
                    <div className="fe-stop-actions">
                      {options.length > 1 && (
                        <button type="button" className="fe-link-btn" aria-pressed={isSelected} disabled={quoteLoading && isSelected} onClick={() => void selectOption(opt)}>
                          {isSelected ? 'Đã chọn phương án' : 'Chọn phương án này'}
                        </button>
                      )}
                      <button type="button" className="btn btn-small btn-primary" onClick={() => goToFare(opt)}>
                        Tiếp tục mua vé <Icon name="arrow" size={16} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {!searched && (
          <div className="planner-empty">
            <span className="crane-illustration">⌁</span>
            <h3>Hành trình mới đang chờ bạn</h3>
            <p>Chọn ga đi và ga đến đang phục vụ để xem các phương án di chuyển tối ưu.</p>
          </div>
        )}
        {searched && !options.length && <ApiState empty />}
      </div>
    </main>
  );
}

/** /routes — UC07 lines catalog with status filter, direction-ordered stops & interchange badges. */
export function FigmaRoutesPage() {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState('');
  const [expandedLineId, setExpandedLineId] = useState<string | null>(null);
  const [directionByLine, setDirectionByLine] = useState<Record<string, number>>({});
  const liveLines = useLines(statusFilter);

  const statusFilters = [
    ['', 'Tất cả'],
    ['ACTIVE', 'Đang phục vụ'],
    ['PLANNED', 'Kế hoạch'],
    ['SUSPENDED', 'Tạm ngừng'],
    ['CLOSED', 'Tạm đóng'],
  ] as const;

  return (
    <main className="page routes-page">
      <PageHero eyebrow="MẠNG LƯỚI TUYẾN (UC07)" title="Kết nối mọi phía thành phố" body="Tra cứu tuyến Metro, trạng thái khai thác, thứ tự nhà ga theo chiều đi/về và ga chuyển tuyến." />
      <div className="container section">
        <div className="fe-catalog-bar">
          <div className="filter-pills" role="group" aria-label="Lọc tuyến theo trạng thái">
            {statusFilters.map(([code, label]) => (
              <button type="button" key={code || 'all'} className={statusFilter === code ? 'active' : ''} onClick={() => setStatusFilter(code)}>
                {label}
              </button>
            ))}
          </div>
          <div className="fe-stop-actions">
            {liveLines.dataAsOf && <span className="fe-catalog-meta">Cập nhật: {formatCatalogTime(liveLines.dataAsOf)}</span>}
            <button type="button" className="btn btn-small btn-outline" onClick={liveLines.reload}>Làm mới</button>
          </div>
        </div>
        <ApiState loading={liveLines.loading} error={liveLines.error} empty={!liveLines.loading && !liveLines.error && !liveLines.data.length} onRetry={liveLines.reload} />
        <div className="route-list">
          {liveLines.data.map((r, i) => {
            const color = LINE_TOKEN_COLORS[i % LINE_TOKEN_COLORS.length];
            const statusMeta = getStatusMeta(r.status);
            const dirInfo = orderedStopsForDirection(r.stops, directionByLine[r.id]);
            const isExpanded = expandedLineId === r.id;
            return (
              <article className="route-row" key={r.id}>
                <div className="big-route-number" style={{ background: color }}>{r.code}</div>
                <div className="route-row-main">
                  <span className={`fe-status-pill fe-tone-${statusMeta.tone}`}>{statusMeta.label}</span>
                  <h2>{r.name}</h2>
                  <div className="route-direction">
                    <b>{dirInfo.stops[0]?.stationName || 'Điểm đầu'}</b>
                    <div><i style={{ background: color }} /><span style={{ background: color }} /><i style={{ background: color }} /></div>
                    <b>{dirInfo.stops.at(-1)?.stationName || 'Điểm cuối'}</b>
                  </div>
                  <div className="fe-stop-actions" style={{ marginTop: 10 }}>
                    <button type="button" className="fe-link-btn" onClick={() => setExpandedLineId(isExpanded ? null : r.id)}>
                      {isExpanded ? 'Ẩn danh sách ga' : `Xem danh sách ga (${dirInfo.stops.length})`}
                    </button>
                    <button type="button" className="fe-link-btn" onClick={() => navigate(`/service-status?lineId=${r.id}`)}>
                      Tình trạng tuyến
                    </button>
                  </div>
                </div>
                <div className="route-row-data">
                  <span><Icon name="location" /><b>{r.stationCount}</b><small>nhà ga</small></span>
                  <span><Icon name="clock" /><b>{r.openedOn ? new Date(r.openedOn).toLocaleDateString('vi-VN') : '—'}</b><small>ngày khai thác</small></span>
                </div>
                <button type="button" className="circle-button" onClick={() => navigate('/network')} aria-label={`Xem tuyến ${r.code} trên bản đồ`}>
                  <Icon name="arrow" />
                </button>
                {isExpanded && (
                  <div className="fe-route-stops">
                    {dirInfo.directions.length > 1 && (
                      <div className="filter-pills">
                        {dirInfo.directions.map((dir) => (
                          <button type="button" key={dir} className={dirInfo.activeDirection === dir ? 'active' : ''}
                            onClick={() => setDirectionByLine((prev) => ({ ...prev, [r.id]: dir }))}>
                            {dir === 1 ? 'Chiều về (1)' : 'Chiều đi (0)'}
                          </button>
                        ))}
                      </div>
                    )}
                    {dirInfo.stops.length === 0 ? (
                      <p className="fe-catalog-meta">Tuyến chưa có danh sách ga công bố.</p>
                    ) : (
                      <ol className="fe-stop-timeline">
                        {dirInfo.stops.map((st) => {
                          const stopMeta = getStatusMeta(st.stationStatus);
                          const sellable = r.status === 'ACTIVE' && st.stationStatus === 'ACTIVE';
                          return (
                            <li key={`${r.id}-${st.direction}-${st.stationId}`} className="fe-stop-item">
                              <div>
                                <b>#{st.sequenceNo} {st.stationName} ({st.stationCode})</b>
                                <div className="fe-catalog-meta">
                                  {st.stationType} · {Math.round(st.travelTimeSeconds / 60)} phút · {(st.distanceFromOriginM / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km
                                </div>
                              </div>
                              <div className="fe-stop-actions">
                                <span className={`fe-status-pill fe-tone-${stopMeta.tone}`}>{stopMeta.label}</span>
                                {st.isInterchange && <span className="fe-status-pill fe-tone-info">Ga chuyển tuyến</span>}
                                {sellable ? (
                                  <button type="button" className="fe-link-btn" onClick={() => navigate(`/journeys?origin=${st.stationId}`)}>
                                    Tìm hành trình
                                  </button>
                                ) : (
                                  <span className="fe-catalog-meta">Không phục vụ mua mới</span>
                                )}
                                <button type="button" className="fe-link-btn" onClick={() => navigate(`/service-status?stationId=${st.stationId}`)}>
                                  Tình trạng ga
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </main>
  );
}

/** /fare & /tickets — UC09 reference fare quote (4 ticket types, BE-06 source of truth) + checkout bridge. */
export function FigmaTicketsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const user = useSessionStore((s) => s.user);
  const [step, setStep] = useState(() => (searchParams.get('origin') || searchParams.get('product') ? 1 : 0));
  const [selected, setSelected] = useState(() => resolveTicketIndex(searchParams.get('product')));
  const [eligibilityGroup, setEligibilityGroup] = useState<EligibilityGroupCode>(() => resolveEligibilityGroup(searchParams.get('group')));
  const [success, setSuccess] = useState(false);
  const [quote, setQuote] = useState<FareQuoteResponse | null>(null);
  const [order, setOrder] = useState<BookingResponse | null>(null);
  const [payment, setPayment] = useState<PaymentResponse | null>(null);
  const [origin, setOrigin] = useState(() => searchParams.get('origin') || '');
  const [destination, setDestination] = useState(() => searchParams.get('destination') || '');
  const [serviceDate, setServiceDate] = useState(() => searchParams.get('date') || getVietnamDateIso(0));
  const [birthDate, setBirthDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [qrUrl, setQrUrl] = useState('');
  const [now, setNow] = useState(() => Date.now());

  const stationsQuery = useQuery({
    queryKey: ['catalog', 'stations', 'ACTIVE'],
    queryFn: () => metroApi.stations({ status: 'ACTIVE' }),
    staleTime: 60_000,
  });
  const stationsData = stationsQuery.data?.stations ?? [];
  const stationsOperator = stationsQuery.data?.operatorCode || '';
  const effectiveOrigin = origin || stationsData[0]?.id || '';
  const effectiveDestination = destination || stationsData.find((s) => s.id !== effectiveOrigin)?.id || stationsData[1]?.id || '';
  const stationsErr = stationsQuery.isError ? formatCatalogError(stationsQuery.error, 'Không thể tải danh sách nhà ga đang phục vụ.') : '';

  const paymentId = payment?.id;
  const paymentStatus = payment?.status;
  const paymentWaitExpiresAt = payment?.waitExpiresAt;

  useEffect(() => {
    if (paymentStatus?.toUpperCase() !== 'PENDING') return;
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(clock);
  }, [paymentStatus]);

  useEffect(() => {
    if (!paymentId || paymentStatus?.toUpperCase() !== 'PENDING') return;
    const stopBy = paymentWaitExpiresAt ? new Date(paymentWaitExpiresAt).getTime() : null;
    const timer = window.setInterval(async () => {
      if (stopBy !== null && Date.now() > stopBy) {
        window.clearInterval(timer);
        setError('Hết thời gian chờ thanh toán. Vui lòng thử lại hoặc kiểm tra lịch sử đơn hàng.');
        return;
      }
      try {
        const next = await paymentApi.getPayment(paymentId);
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
  }, [paymentId, paymentStatus, paymentWaitExpiresAt]);

  const ticketTypes = getCatalogTicketTypes();

  const passPrices = useQueries({
    queries: ticketTypes.map((ticket) => ({
      queryKey: ['catalog', 'pass-price', ticket.productCode],
      queryFn: () => metroApi.fareQuote({ productCode: ticket.productCode, eligibilityGroup: 'ORDINARY' }),
      enabled: ticket.available && ticket.productType !== 'SINGLE_TRIP',
      staleTime: 60_000,
    })),
  });

  const ticketPriceLabel = (index: number) => {
    const ticket = ticketTypes[index];
    if (selected === index && quote?.product?.code === ticket.productCode) {
      return quote.isFreeTicket ? 'Miễn phí' : formatVnd(quote.totalAmountMinor, quote.currency);
    }
    if (!ticket.available) return 'Chưa công bố';
    if (ticket.productType === 'SINGLE_TRIP') return 'Tra cứu giá';
    const price = passPrices[index];
    if (price.data) return formatVnd(price.data.totalAmountMinor, price.data.currency);
    return price.isError ? 'Chưa tải được giá' : 'Đang tải giá…';
  };

  const quoteTicket = async (index = selected) => {
    const spec = ticketTypes[index] ?? ticketTypes[0];
    if (!spec.available) {
      throw new Error('Loại vé này chưa được công bố trong hệ thống hiện tại.');
    }
    const specIsSingle = spec.productType === 'SINGLE_TRIP';
    if (specIsSingle && (!effectiveOrigin || !effectiveDestination || effectiveOrigin === effectiveDestination)) {
      throw new Error('Vui lòng chọn hai ga khác nhau cho Vé lượt.');
    }
    const next = await metroApi.fareQuote({
      productCode: spec.productCode,
      originStationId: specIsSingle ? effectiveOrigin : undefined,
      destinationStationId: specIsSingle ? effectiveDestination : undefined,
      travelDate: specIsSingle ? serviceDate : undefined,
      eligibilityGroup,
      birthDate: !user && birthDate ? birthDate : undefined,
    });
    setQuote(next);
    return next;
  };

  const runQuote = async (index = selected) => {
    setBusy(true);
    setError('');
    try {
      await quoteTicket(index);
    } catch (err) {
      setQuote(null);
      setError(formatCatalogError(err, 'Không thể tra cứu giá vé.'));
    } finally {
      setBusy(false);
    }
  };

  const chooseTicket = async (index: number) => {
    setSelected(index);
    setStep(1);
    setQuote(null);
    setOrder(null);
    setPayment(null);
    setError('');
    const spec = ticketTypes[index] ?? ticketTypes[0];
    if (!spec.available) {
      setError('Loại vé này chưa được công bố trong hệ thống hiện tại.');
      return;
    }
    if (!effectiveOrigin && spec.productType === 'SINGLE_TRIP') return;
    await runQuote(index);
  };

  const proceed = async () => {
    setBusy(true);
    setError('');
    try {
      const spec = ticketTypes[selected] ?? ticketTypes[0];
      const specIsSingle = spec.productType === 'SINGLE_TRIP';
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
          serviceDate: specIsSingle ? serviceDate : undefined,
          originStationId: specIsSingle ? effectiveOrigin : undefined,
          destinationStationId: specIsSingle ? effectiveDestination : undefined,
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
      setError(formatCatalogError(err, 'Không thể xử lý yêu cầu giá vé.'));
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
      setError(formatCatalogError(err, 'Không thể thử thanh toán lại.'));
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

  const todayStr = getVietnamDateIso(0);
  const maxDateStr = getVietnamDateIso(7);
  const currentSpec = ticketTypes[selected] ?? ticketTypes[0];
  const isSingle = currentSpec.productType === 'SINGLE_TRIP';
  const showGuestBirthDate = !user && (eligibilityGroup === 'ELDERLY' || eligibilityGroup === 'CHILD_UNDER_6');

  return (
    <main className="page tickets-page">
      <PageHero eyebrow="VÉ & GIÁ VÉ (UC09)" title="Một tấm vé, trọn hành trình" body="Tra cứu giá vé tham khảo trực tiếp từ chính sách giá đang hiệu lực trên hệ thống Metro (không tính giá trên trình duyệt)." />
      <div className="container section">
        <SectionHead eyebrow="4 LOẠI VÉ CHÍNH THỨC" title="Lựa chọn dành cho bạn" body="Vé lượt, Vé ngày, Vé tuần và Vé tháng — áp dụng chính sách ưu đãi không cộng dồn (BR-002, BR-019)." />
        {isSingle && (
          <ApiState
            loading={stationsQuery.isPending}
            error={stationsErr}
            empty={!stationsQuery.isPending && !stationsErr && !stationsData.length}
            onRetry={() => void stationsQuery.refetch()}
          />
        )}
        <div className="ticket-grid">
          {ticketTypes.map((t, i) => (
            <article className={`ticket-card ${selected === i ? 'selected' : ''}`} key={t.productType} onClick={() => setSelected(i)}>
              {t.popular && <span className="popular-tag">PHỔ BIẾN</span>}
              <span className="ticket-icon"><Icon name={t.icon} /></span>
              <h3>{t.name}</h3>
              <p>{t.note}</p>
              <div className="price">
                <b>{ticketPriceLabel(i)}</b>
                <small>{t.unit}</small>
              </div>
              <ul>{t.features.map((f) => <li key={f}><Icon name="check" size={16} />{f}</li>)}</ul>
              <button type="button" className={selected === i ? 'btn btn-primary full' : 'btn btn-outline full'} onClick={(e) => { e.stopPropagation(); void chooseTicket(i); }}>
                Tra cứu loại vé này
              </button>
            </article>
          ))}
        </div>

        {step > 0 && (
          <div className="purchase-flow">
            <div className="flow-steps">
              {['Chọn vé', 'Tra cứu giá', 'Xác nhận', 'MoMo'].map((s, i) => (
                <span className={i <= step ? 'active' : ''} key={s}><i>{i < step ? <Icon name="check" size={13} /> : i + 1}</i>{s}</span>
              ))}
            </div>
            <div className="flow-content">
              <div>
                <span className="eyebrow">BƯỚC {step + 1}/4</span>
                <h2>{step === 1 ? 'Tra cứu giá tham khảo' : step === 2 ? 'Xác nhận thông tin vé' : 'Thanh toán MoMo'}</h2>
                <p>
                  {step === 1
                    ? 'Tra cứu giá chưa tạo đơn đặt vé hay giao dịch thanh toán. Vé lượt yêu cầu ngày đi trong 7 ngày tới (UTC+7) và hai ga khác nhau.'
                    : step === 2
                      ? (user ? 'Kiểm tra giá vé tham khảo trước khi tạo đơn thật (giá chốt sẽ được backend tính lại ở checkout).' : 'Bạn sẽ được chuyển tới trang Đăng nhập để tạo đơn và phát hành vé.')
                      : payment
                        ? `Giao dịch ${payment.paymentCode || payment.id} · lần thử ${payment.attemptNumber ?? 1}/3`
                        : 'Hệ thống sẽ mở cổng thanh toán MoMo Sandbox và tự động kiểm tra trạng thái.'}
                </p>

                {step === 1 && (
                  <>
                    <div className="form-row">
                      {isSingle && (
                        <>
                          <label>Ngày sử dụng<input type="date" aria-label="Ngày sử dụng" value={serviceDate} min={todayStr} max={maxDateStr} onChange={(e) => setServiceDate(e.target.value)} /></label>
                          <label>Ga đi<select aria-label="Ga đi" value={effectiveOrigin} onChange={(e) => setOrigin(e.target.value)}>{stationsData.map((s) => <option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
                          <label>Ga đến<select aria-label="Ga đến" value={effectiveDestination} onChange={(e) => setDestination(e.target.value)}>{stationsData.map((s) => <option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
                        </>
                      )}
                      <label>
                        Đối tượng ưu tiên
                        <select aria-label="Đối tượng ưu tiên" value={eligibilityGroup} onChange={(e) => setEligibilityGroup(e.target.value as EligibilityGroupCode)}>
                          <option value="ORDINARY">Phổ thông (ORDINARY)</option>
                          <option value="STUDENT">HSSV −10% (STUDENT)</option>
                          <option value="ELDERLY">Người cao tuổi ≥ 60 −20% (ELDERLY)</option>
                          <option value="CHILD_UNDER_6">Trẻ &lt;6 tuổi Miễn phí (CHILD_UNDER_6)</option>
                        </select>
                      </label>
                      {showGuestBirthDate && (
                        <label>
                          Ngày sinh tham khảo (khách)
                          <input type="date" aria-label="Ngày sinh tham khảo" value={birthDate} max={todayStr} onChange={(e) => setBirthDate(e.target.value)} />
                        </label>
                      )}
                    </div>
                    <div className="fe-stop-actions" style={{ marginTop: 12 }}>
                      <button type="button" className="btn btn-small btn-outline" onClick={() => void runQuote(selected)} disabled={busy}>
                        {busy ? 'Đang tra cứu...' : 'Tra cứu giá tham khảo'}
                      </button>
                      <button type="button" className="fe-link-btn" onClick={() => navigate('/booking')}>Mở trang đặt vé đầy đủ</button>
                    </div>
                  </>
                )}

                {(step === 1 || step === 2) && (
                  <div className="fe-quote-panel" aria-live="polite">
                    <div className="fe-status-card-head">
                      <b>Chi tiết báo giá tham khảo</b>
                      <span className="fe-status-pill fe-tone-info">GIÁ THAM KHẢO — KHÔNG PHẢI GIÁ CHỐT</span>
                    </div>
                    <ApiState
                      loading={busy && !quote}
                      error={error}
                      empty={!busy && !error && !quote}
                      onRetry={() => void runQuote(selected)}
                    />
                    {quote && (
                      <>
                        <div className="fe-quote-row"><span>Loại vé</span><strong>{quote.product?.name || currentSpec.name} ({quote.product?.code || currentSpec.productCode})</strong></div>
                        <div className="fe-quote-row"><span>Hiệu lực</span><strong>{EXPIRY_RULE_LABELS[quote.product?.expiryRule ?? ''] || currentSpec.unit}</strong></div>
                        {quote.journey && (
                          <div className="fe-quote-row">
                            <span>Hành trình</span>
                            <strong>{quote.journey.originStationName} → {quote.journey.destinationStationName} ({quote.journey.segmentCount} chặng · {quote.journey.transferCount} chuyển tuyến)</strong>
                          </div>
                        )}
                        <div className="fe-quote-row"><span>Giá gốc</span><strong>{formatVnd(quote.baseAmountMinor, quote.currency)}</strong></div>
                        <div className="fe-quote-row"><span>Ưu đãi / Giảm giá</span><strong>{quote.discountAmountMinor > 0 ? `−${formatVnd(quote.discountAmountMinor, quote.currency)}` : '0 ₫'}</strong></div>
                        <div className="fe-quote-row fe-quote-total">
                          <span>Tổng cộng tham khảo</span>
                          <strong>{quote.isFreeTicket ? 'Miễn phí (0 ₫)' : formatVnd(quote.totalAmountMinor, quote.currency)}</strong>
                        </div>
                        <div className="fe-quote-row">
                          <span>Đối tượng áp dụng</span>
                          <strong>{ELIGIBILITY_LABELS[quote.appliedEligibilityGroup] || quote.appliedEligibilityGroup}</strong>
                        </div>
                        <div className="fe-quote-row">
                          <span>Nguồn tính giá</span>
                          <strong>{PRICING_SOURCE_LABELS[quote.pricingSource] || quote.pricingSource}</strong>
                        </div>
                        {quote.farePolicy && (
                          <div className="fe-quote-row">
                            <span>Chính sách giá</span>
                            <strong>Phiên bản {quote.farePolicy.version} · Áp dụng từ {formatCatalogTime(quote.farePolicy.effectiveFrom)}</strong>
                          </div>
                        )}
                        {quote.ageReferenceDate && (
                          <div className="fe-quote-row"><span>Ngày tham chiếu tuổi</span><strong>{quote.ageReferenceDate}</strong></div>
                        )}
                        {quote.isFreeTicket && (
                          <div className="fe-alert fe-alert-success" role="status">
                            Vé miễn phí cho trẻ dưới 6 tuổi (BR-021). Cần đi cùng người giám hộ có liên kết hợp lệ khi xuất vé.
                          </div>
                        )}
                        {quote.fallbackToOrdinary && (
                          <div className="fe-alert fe-alert-error" role="status">
                            {quote.eligibilityNote || 'Hồ sơ ưu đãi chưa được xác thực hoặc đã hết hạn; hệ thống áp dụng giá vé phổ thông (ORDINARY).'}
                          </div>
                        )}
                        {!quote.fallbackToOrdinary && quote.verificationRequired && (
                          <div className="fe-alert fe-alert-info" role="status">
                            {quote.eligibilityNote || 'Giá tham khảo cho nhóm ưu tiên; khi thanh toán thật hệ thống sẽ kiểm tra hồ sơ ưu đãi đã xác thực.'}
                          </div>
                        )}
                        <small className="fe-catalog-meta">Tra cứu giá chỉ mang tính tham khảo — chưa tạo đơn đặt vé hay giao dịch thanh toán.</small>
                      </>
                    )}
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
                    {error && <div className="inline-api-error" role="alert">{error}</div>}
                  </div>
                )}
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

/** /stations — UC07 stations directory with server-side line/status/search filters & interchange detail. */
export function FigmaStationsPage() {
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState('');
  const [query, setQuery] = useState('');
  const [lineFilter, setLineFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [interchangeOnly, setInterchangeOnly] = useState(false);

  const linesQuery = useQuery({
    queryKey: ['catalog', 'lines', 'all'],
    queryFn: () => metroApi.lines(),
    staleTime: 60_000,
  });
  const stationsQuery = useQuery({
    queryKey: ['catalog', 'stations', lineFilter, statusFilter, query.trim()],
    queryFn: () => metroApi.stations({
      lineId: lineFilter || undefined,
      status: statusFilter || undefined,
      search: query.trim() || undefined,
    }),
    staleTime: 60_000,
  });

  const allStations = stationsQuery.data?.stations ?? [];
  const filtered = allStations.filter((s) => !interchangeOnly || s.isInterchange);
  const selectedStation = filtered.find((s) => s.id === selectedId) || filtered[0];
  const errMsg = stationsQuery.isError ? formatCatalogError(stationsQuery.error, 'Không thể tải danh sách nhà ga.') : '';
  const linesErrMsg = linesQuery.isError ? formatCatalogError(linesQuery.error, 'Không thể tải danh sách tuyến.') : '';
  const selectedStatusMeta = selectedStation ? getStatusMeta(selectedStation.status) : null;

  return (
    <main className="page stations-page">
      <PageHero eyebrow="DANH SÁCH NHÀ GA (UC07)" title="Tìm ga, bắt đầu hành trình" body="Tra cứu nhà ga theo tuyến, trạng thái khai thác, điểm chuyển tuyến và tọa độ trên mạng lưới Metro." />
      <div className="container station-directory">
        <div className="station-list-panel">
          <div className="search-box">
            <Icon name="search" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm tên ga, mã ga..." aria-label="Tìm nhà ga" />
          </div>
          <div className="fe-catalog-filters" style={{ marginTop: 10 }}>
            <label>
              Tuyến
              <select aria-label="Lọc theo tuyến" value={lineFilter} onChange={(e) => setLineFilter(e.target.value)}>
                <option value="">Tất cả tuyến</option>
                {(linesQuery.data?.lines ?? []).map((l) => <option key={l.id} value={l.id}>{l.code} — {l.name}</option>)}
              </select>
            </label>
            <label>
              Trạng thái
              <select aria-label="Lọc theo trạng thái" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="">Tất cả</option>
                <option value="ACTIVE">Đang phục vụ</option>
                <option value="PLANNED">Kế hoạch</option>
                <option value="SUSPENDED">Tạm ngừng</option>
                <option value="CLOSED">Tạm đóng</option>
              </select>
            </label>
          </div>
          {linesErrMsg && <ApiState error={linesErrMsg} onRetry={() => void linesQuery.refetch()} />}
          <div className="filter-pills">
            <button type="button" className={!interchangeOnly ? 'active' : ''} onClick={() => setInterchangeOnly(false)}>Tất cả ga</button>
            <button type="button" className={interchangeOnly ? 'active' : ''} onClick={() => setInterchangeOnly(true)}>Chỉ ga chuyển tuyến</button>
          </div>
          <ApiState
            loading={stationsQuery.isPending}
            error={errMsg}
            empty={!stationsQuery.isPending && !errMsg && !filtered.length}
            onRetry={() => void stationsQuery.refetch()}
          />
          <small className="result-count">
            {filtered.length} NHÀ GA{stationsQuery.data?.dataAsOf ? ` · ${formatCatalogTime(stationsQuery.data.dataAsOf)}` : ''}
          </small>
          {filtered.map((s) => {
            const stMeta = getStatusMeta(s.status);
            return (
              <button type="button" key={s.id} className={`station-list-card ${selectedStation?.id === s.id ? 'active' : ''}`} onClick={() => setSelectedId(s.id)}>
                <span className="station-code">{s.code}</span>
                <span>
                  <b>{s.name}</b>
                  <small><Icon name="location" size={14} />{s.stationType} · {stMeta.label}</small>
                  <em>{s.lines.map((l, idx) => <i key={`${l.lineId}-${idx}`}>{l.lineCode || l.lineName}</i>)}</em>
                </span>
                <span className="distance">{s.isInterchange ? 'Chuyển tuyến' : ''}<Icon name="chevron" size={15} /></span>
              </button>
            );
          })}
        </div>
        <div className="directory-map">
          <div className="city-roads" />
          {filtered.slice(0, 5).map((s, i) => (
            <button type="button" key={s.id} className={`map-pin pin-${i} ${selectedStation?.id === s.id ? 'active' : ''}`} onClick={() => setSelectedId(s.id)}>
              <span>{i + 1}</span>
            </button>
          ))}
          {selectedStation && selectedStatusMeta && (
            <div className="station-detail-float">
              <span className="line-badge">{selectedStation.lines[0]?.lineCode || 'M'}</span>
              <div>
                <div className="fe-status-card-head">
                  <small>NHÀ GA ĐANG CHỌN · {selectedStation.code}</small>
                  <span className={`fe-status-pill fe-tone-${selectedStatusMeta.tone}`}>{selectedStatusMeta.label}</span>
                </div>
                <h3>{selectedStation.name}</h3>
                <p>
                  <Icon name="location" size={15} /> {selectedStation.stationType} ·{' '}
                  {selectedStation.latitude != null && selectedStation.longitude != null
                    ? `${selectedStation.latitude}, ${selectedStation.longitude}`
                    : 'Chưa cập nhật tọa độ'}
                </p>
                <p>
                  <Icon name="clock" size={15} /> {selectedStation.isInterchange ? 'Ga chuyển tuyến' : 'Ga thường'} · Chuyển tuyến tối thiểu {Math.max(1, Math.ceil(selectedStation.minTransferSeconds / 60))} phút ({selectedStation.minTransferSeconds}s)
                </p>
                {selectedStation.lines.length > 0 && (
                  <p className="fe-catalog-meta">
                    Tuyến kết nối: {selectedStation.lines.map((l) => `${l.lineCode} (#${l.sequenceNo} · ${getStatusMeta(l.lineStatus).label})`).join(', ')}
                  </p>
                )}
                {selectedStation.status !== 'ACTIVE' && (
                  <div className="fe-alert fe-alert-error" role="status">
                    Ga hiện không ở trạng thái Đang phục vụ — không hỗ trợ chọn mua vé mới.
                  </div>
                )}
                <div className="fe-stop-actions" style={{ marginTop: 10 }}>
                  {selectedStation.status === 'ACTIVE' && (
                    <>
                      <button type="button" className="fe-link-btn" onClick={() => navigate(`/journeys?origin=${selectedStation.id}`)}>Đi từ ga này</button>
                      <button type="button" className="fe-link-btn" onClick={() => navigate(`/journeys?destination=${selectedStation.id}`)}>Đến ga này</button>
                    </>
                  )}
                  <button type="button" className="fe-link-btn" onClick={() => navigate(`/service-status?stationId=${selectedStation.id}`)}>Xem tình trạng ga</button>
                </div>
              </div>
            </div>
          )}
        </div>
        <StationReferencePanel stationId={selectedStation?.id} />
      </div>
    </main>
  );
}

export { CatalogStatusPage as FigmaNewsPage } from './CatalogStatusPage';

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
    const sessionVersion = useSessionStore.getState().sessionVersion;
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
        if (useSessionStore.getState().sessionVersion !== sessionVersion) return;
        const roles = (me.roles ?? []) as MetroRole[];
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
