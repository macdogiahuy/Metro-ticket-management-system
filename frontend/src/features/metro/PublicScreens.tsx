import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authApi, metroApi } from '../../api/endpoints';
import type { MeResult, MetroMapStation, TokenResult } from '../../api/types';
import { useMetroResource } from '../../hooks/useMetroResource';
import { useSessionStore } from '../../app/session-store';
import { ResourceState } from '../../shared/ui/ResourceState';

function Page({ title, eyebrow, description, children }: { title: string; eyebrow: string; description: string; children: React.ReactNode }) {
  return <section className="page-wrap metro-screen"><header className="metro-screen-header"><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p className="lead">{description}</p></header>{children}</section>;
}

function Status({ resource }: { resource: { status: 'loading' | 'empty' | 'error' | 'success'; error: string | null } }) {
  if (resource.status === 'success') return null;
  return <ResourceState status={resource.status} title={resource.status === 'error' ? 'Không thể tải dữ liệu Metro' : undefined}
    description={resource.error ?? undefined} />;
}

export function LiveSummary() {
  const lines = useMetroResource(() => metroApi.lines(), []);
  const stations = useMetroResource(() => metroApi.stations({ status: 'ACTIVE' }), []);
  if (lines.status === 'loading' || stations.status === 'loading') return <ResourceState status="loading" title="Đang đồng bộ mạng lưới Metro" />;
  if (lines.status === 'error' || stations.status === 'error') return <ResourceState status="error" description={lines.error ?? stations.error ?? undefined} />;
  return <div className="metro-stats">
    <div><b>{lines.data?.lines.length ?? 0}</b><span>tuyến Metro</span></div>
    <div><b>{stations.data?.stations.length ?? 0}</b><span>nhà ga hoạt động</span></div>
    <div><b>{stations.data?.stations.filter((s) => s.isInterchange).length ?? 0}</b><span>ga chuyển tuyến</span></div>
  </div>;
}

export function NetworkMapPage() {
  const overview = useMetroResource(() => metroApi.map(), []);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<MetroMapStation | null>(null);
  const results = useMetroResource(() => query.trim().length >= 2 ? metroApi.searchStations(query.trim()) : Promise.resolve(null), [query]);

  const map = overview.data;
  const selectedLive = map && selected ? map.stations.find((s) => s.id === selected.id) ?? selected : selected;
  return <Page eyebrow="BẢN ĐỒ MẠNG LƯỚI" title="Khám phá Metro Việt Nam"
    description="Dữ liệu ga, tuyến và tọa độ được lấy từ hệ thống Metro. Không hardcode lên bản đồ.">
    <Status resource={overview} />
    {map && <>
      <div className="metro-map-toolbar">
        <label>Tìm nhà ga<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tên hoặc mã ga (tối thiểu 2 ký tự)" aria-label="Tìm nhà ga" /></label>
        {query.trim().length >= 2 && <div className="metro-search-results">
          <Status resource={results} />
          {results.data?.items.map((s) => <button type="button" key={s.id} onClick={() => setSelected(s)}>{s.name} <small>{s.code}</small></button>)}
          {results.data?.total === 0 && <span>Không tìm thấy ga phù hợp.</span>}
        </div>}
      </div>
      <div className="metro-map-grid">
        <div className="metro-card"><h2>Tuyến Metro</h2>
          {map.lines.length === 0 && <ResourceState status="empty" title="Chưa có tuyến được công bố" />}
          {map.lines.map((line) => <article key={line.id} className="metro-line-row">
            <span className="metro-line-dot" style={{ background: line.color ?? 'var(--color-brand)' }} aria-hidden="true" />
            <div><b>{line.code} — {line.name}</b><small>{line.stops.length} ga · {line.status} · {line.hasGeometry ? 'có geometry' : 'chưa có geometry'}</small></div>
          </article>)}
        </div>
        <div className="metro-card"><h2>Nhà ga</h2>
          {map.stationsWithoutCoordinates > 0 && <ResourceState status="empty" title={`${map.stationsWithoutCoordinates} ga chưa có tọa độ`}
            description="Các ga này không thể hiển thị trên bản đồ cho đến khi được cập nhật từ hệ thống." />}
          <ul className="metro-station-list">{map.stations.map((s) => <li key={s.id}>
            <button type="button" onClick={() => setSelected(s)} className={selectedLive?.id === s.id ? 'selected' : ''}>
              <b>{s.name}</b><small>{s.code} · {s.latitude == null || s.longitude == null ? 'chưa có tọa độ' : `${s.latitude}, ${s.longitude}`}</small>
            </button>
          </li>)}</ul>
        </div>
      </div>
      {selectedLive && <div className="metro-card metro-station-detail">
        <div className="eyebrow">THÔNG TIN NHÀ GA</div><h2>{selectedLive.name}</h2>
        <dl><dt>Mã ga</dt><dd>{selectedLive.code}</dd><dt>Loại</dt><dd>{selectedLive.stationType}</dd>
          <dt>Trạng thái</dt><dd>{selectedLive.status}</dd><dt>Chuyển tuyến</dt><dd>{selectedLive.isInterchange ? 'Có' : 'Không'}</dd>
          <dt>Tọa độ</dt><dd>{selectedLive.latitude == null || selectedLive.longitude == null ? 'Đang cập nhật' : `${selectedLive.latitude}, ${selectedLive.longitude}`}</dd>
          <dt>Tuyến phục vụ</dt><dd>{selectedLive.lines.map((l) => l.lineCode || l.lineName).join(' · ') || '—'}</dd></dl>
        <p className="metro-note">Hiển thịGeoJSON/VietMap GL JS sẽ dùng tọa độ từ API này; không dùng mảng ga cứng.</p>
      </div>}
    </>}
  </Page>;
}

export function LinesPage() {
  const lines = useMetroResource(() => metroApi.lines(), []);
  return <Page eyebrow="MẠNG LƯỚI TUYẾN" title="Tuyến Metro" description="Danh sách tuyến và thứ tự ga được lấy trực tiếp từ Backend.">
    <Status resource={lines} />
    {lines.data?.lines.map((line) => <article key={line.id} className="metro-card metro-line-detail">
      <h2>{line.code} — {line.name}</h2><p>Trạng thái: {line.status} · {line.stationCount} ga · {line.openedOn ?? 'chưa có ngày khai thác'}</p>
      <ol className="metro-stop-list">{line.stops.map((stop) => <li key={`${stop.stationId}-${stop.direction}-${stop.sequenceNo}`}>
        {stop.stationName} <small>{stop.isInterchange ? 'ga chuyển tuyến' : ''}</small>
      </li>)}</ol>
    </article>)}
  </Page>;
}

export function StationsPage() {
  const [search, setSearch] = useState('');
  const [lineId, setLineId] = useState('');
  const lines = useMetroResource(() => metroApi.lines(), []);
  const stations = useMetroResource(() => metroApi.stations({ search: search || undefined, lineId: lineId || undefined, status: 'ACTIVE' }), [search, lineId]);
  return <Page eyebrow="DANH SÁCH NHÀ GA" title="Ga Metro" description="Tìm kiếm theo tên hoặc mã ga; lọc theo tuyến.">
    <div className="metro-map-toolbar"><label>Tìm ga<input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tên hoặc mã ga" /></label>
      <label>Tuyến<select value={lineId} onChange={(e) => setLineId(e.target.value)}><option value="">Tất cả</option>
        {lines.data?.lines.map((l) => <option key={l.id} value={l.id}>{l.code} — {l.name}</option>)}</select></label></div>
    <Status resource={stations} />
    <div className="metro-station-grid">{stations.data?.stations.map((s) => <article key={s.id} className="metro-card">
      <h2>{s.name}</h2><p>{s.code} · {s.stationType} · {s.status}</p>
      <small>{s.latitude == null ? 'Chưa có tọa độ' : `${s.latitude}, ${s.longitude}`} · {s.lines.map((l) => l.lineCode).join(', ') || 'chưa có tuyến'}</small>
    </article>)}</div>
  </Page>;
}

export function JourneyPlannerPage() {
  const stations = useMetroResource(() => metroApi.stations({ status: 'ACTIVE' }), []);
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof metroApi.journeys>> | null>(null);
  const [quote, setQuote] = useState<Awaited<ReturnType<typeof metroApi.fareQuote>> | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const productCode = import.meta.env.VITE_PRODUCT_CODE_SINGLE?.trim();
  const from = origin || stations.data?.stations[0]?.id || '';
  const to = destination || stations.data?.stations[1]?.id || '';
  const search = async () => {
    if (!from || !to || from === to) { setError('Ga đi và ga đến phải khác nhau.'); return; }
    setBusy(true); setError(''); setQuote(null); setResult(null);
    try {
      const journeys = await metroApi.journeys(from, to);
      setResult(journeys);
      setQuote(null);
      // Fare quote requires a real published product code from configuration.
      // Never guess a code and never compute a price in the frontend.
      if (productCode) {
        try {
          setQuote(await metroApi.fareQuote({ productCode, originStationId: from, destinationStationId: to, eligibilityGroup: 'ORDINARY' }));
        } catch { setQuote(null); }
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Không thể tìm hành trình.'); }
    finally { setBusy(false); }
  };
  return <Page eyebrow="LẬP KẾ HOẠCH" title="Hành trình của bạn" description="Tìm tuyến và giá vé từ dữ liệu thực của hệ thống.">
    <Status resource={stations} />
    <div className="metro-planner-form">
      <label>Ga đi<select value={from} onChange={(e) => setOrigin(e.target.value)}>{stations.data?.stations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>Ga đến<select value={to} onChange={(e) => setDestination(e.target.value)}>{stations.data?.stations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <button type="button" className="button button-primary" onClick={() => void search()} disabled={busy || stations.status !== 'success'}>{busy ? 'Đang tìm...' : 'Tìm hành trình'}</button>
    </div>
    {error && <ResourceState status="error" description={error} />}
    {result && <div className="metro-card"><h2>{result.origin.name} → {result.destination.name}</h2>
      <p>{result.options.length} phương án · cập nhật {result.dataAsOf}</p>
      {result.options.map((option) => <article key={option.optionIndex} className="metro-line-row">
        <b>Phương án {option.optionIndex}</b><span>{option.estimatedDurationMinutes} phút · {option.segmentCount} chặng · {option.transferCount} chuyển tuyến</span>
        <small>{option.legs.map((l) => `${l.lineCode}: ${l.fromStationName} → ${l.toStationName}`).join(' | ')}</small>
      </article>)}
      {quote ? <p><b>Giá từ Backend:</b> {new Intl.NumberFormat('vi-VN', { style: 'currency', currency: quote.currency }).format(quote.totalAmountMinor / 100)}</p>
        : <ResourceState status="empty" title="Chưa có báo giá" description={productCode ? 'Không có sản phẩm vé phù hợp cho hành trình này.' : 'Chưa cấu hình VITE_PRODUCT_CODE_SINGLE; không tự tính giá vé.'} />}
      {quote?.fallbackToOrdinary && <p className="metro-note">Hồ sơ ưu đãi chưa hợp lệ; hệ thống dùng giá vé thường.</p>}
    </div>}
  </Page>;
}

export function ServiceStatusPage() {
  const status = useMetroResource(() => metroApi.serviceStatus(), []);
  return <Page eyebrow="VẬN HÀNH" title="Tình trạng dịch vụ" description="Trạng thái tuyến, ga, sự cố và thông báo từ Backend.">
    <Status resource={status} />
    {status.data && <div className="metro-station-grid">
      <div className="metro-card"><h2>Tổng thể</h2><p>{status.data.overallStatus} · cập nhật {status.data.dataAsOf}</p><p>ETA: {status.data.etaAvailable ? 'có' : 'không'}</p></div>
      <div className="metro-card"><h2>Sự cố</h2>{status.data.activeIncidents.length === 0 ? <ResourceState status="empty" title="Không có sự cố" /> :
        status.data.activeIncidents.map((i) => <p key={i.id}>{i.code}: {i.title} ({i.status})</p>)}</div>
      <div className="metro-card"><h2>Thông báo</h2>{status.data.notices.length === 0 ? <ResourceState status="empty" title="Không có thông báo" /> :
        status.data.notices.map((n) => <article key={n.id}><h3>{n.title}</h3><p>{n.content}</p></article>)}</div>
    </div>}
  </Page>;
}

export function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState(''); const [birthDate, setBirthDate] = useState('');
  const [code, setCode] = useState(''); const [message, setMessage] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const establishSession = useSessionStore((s) => s.establishSession);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      if (mode === 'register') {
        const result = await authApi.register({ email, password, fullName, birthDate });
        setMessage(result.devVerificationCode ? `Đăng ký thành công. Mã xác minh dev: ${result.devVerificationCode}` : 'Đăng ký thành công. Kiểm tra email để xác minh.');
      } else {
        const tokens: TokenResult = await authApi.login({ email, password });
        const profile: MeResult = await authApi.me(tokens.accessToken);
        establishSession(tokens, { userId: profile.userId, email: profile.email, fullName: profile.fullName,
          roles: profile.roles as ('Passenger' | 'StationStaff' | 'Admin')[], profileStatus: profile.profileStatus });
        navigate(profile.roles.includes('Admin') ? '/admin' : profile.roles.includes('StationStaff') ? '/staff' : '/app');
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Đăng nhập thất bại.'); }
    finally { setBusy(false); }
  };
  const verify = async () => {
    setBusy(true); setError('');
    try { await authApi.verifyEmail({ email, code }); setMessage('Xác minh email thành công.'); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Xác minh thất bại.'); }
    finally { setBusy(false); }
  };
  return <section className="page-wrap metro-screen auth-screen">
    <div className="eyebrow">TÀI KHOẢN METRO</div><h1>{mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}</h1>
    <form className="metro-form" onSubmit={(e) => void submit(e)}>
      {mode === 'register' && <><label>Họ tên<input required value={fullName} onChange={(e) => setFullName(e.target.value)} /></label>
        <label>Ngày sinh<input required type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} /></label></>}
      <label>Email<input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label>Mật khẩu<input required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <button className="button button-primary" disabled={busy}>{busy ? 'Đang xử lý...' : mode === 'login' ? 'Đăng nhập' : 'Đăng ký'}</button>
    </form>
    {mode === 'register' && <div className="metro-form"><label>Mã xác minh<input value={code} onChange={(e) => setCode(e.target.value)} /></label>
      <button type="button" className="button button-secondary" onClick={() => void verify()} disabled={busy}>Xác minh email</button></div>}
    {error && <ResourceState status="error" description={error} />}
    {message && <ResourceState status="success" title={message} />}
    <button type="button" className="button button-secondary" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); setMessage(''); }}>
      {mode === 'login' ? 'Chưa có tài khoản? Đăng ký' : 'Đã có tài khoản? Đăng nhập'}</button>
  </section>;
}

export function MyTicketsPage() {
  const tickets = useMetroResource(() => metroApi.tickets(1), []);
  const [qr, setQr] = useState<Record<string, string>>({});
  const loadQr = async (id: string) => { const url = await metroApi.ticketQr(id); setQr((current) => ({ ...current, [id]: url })); };
  return <section className="page-wrap workspace-page"><div className="eyebrow">VÉ CỦA TÔI</div><h1>Vé điện tử</h1>
    <Status resource={tickets} />
    <div className="metro-station-grid">{tickets.data?.items.map((t) => <article key={t.id} className="metro-card">
      <h2>{t.ticketCode ?? t.id}</h2><p>{t.productName ?? '—'} · {t.status ?? '—'}</p>
      <button type="button" className="button button-secondary" onClick={() => void loadQr(t.id)}>Xem QR</button>
      {qr[t.id] && <img className="metro-qr" src={qr[t.id]} alt={`QR của vé ${t.ticketCode ?? t.id}`} />}
    </article>)}</div>
  </section>;
}

export function MissingFeaturePage({ title }: { title: string }) {
  return <Page eyebrow="CHƯA HỖ TRỢ" title={title} description="Không có API tương ứng từ Backend; giao diện không hiển thị dữ liệu giả.">
    <ResourceState status="empty" title="Tính năng chưa được hỗ trợ" description="Vui lòng liên hệ quản trị hệ thống để biết lộ trình triển khai." />
    <Link className="button button-secondary" to="/">Về trang chủ</Link>
  </Page>;
}
