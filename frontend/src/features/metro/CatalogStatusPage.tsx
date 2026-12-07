import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { metroApi } from '../../api/endpoints';
import { ApiState, Icon, PageHero } from '../../components/common/MetroBrand';
import { evaluateEtaDisplay, formatCatalogError, formatCatalogTime, getStatusMeta } from './catalogHelpers';

/** /service-status & /news — UC10 live operational status, incidents, notices & manual ETA (BR-051, BR-052). */
export function CatalogStatusPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const lineId = searchParams.get('lineId') || '';
  const stationId = searchParams.get('stationId') || '';

  const linesQuery = useQuery({
    queryKey: ['catalog', 'lines', 'all'],
    queryFn: () => metroApi.lines(),
    staleTime: 60_000,
  });
  const stationsQuery = useQuery({
    queryKey: ['catalog', 'stations', lineId || 'all'],
    queryFn: () => metroApi.stations(lineId ? { lineId } : {}),
    staleTime: 60_000,
  });
  const statusQuery = useQuery({
    queryKey: ['catalog', 'service-status', lineId, stationId],
    queryFn: () => metroApi.serviceStatus({ lineId: lineId || undefined, stationId: stationId || undefined }),
    staleTime: 20_000,
  });

  const updateFilter = (nextLineId: string, nextStationId: string) => {
    const next = new URLSearchParams();
    if (nextLineId) next.set('lineId', nextLineId);
    if (nextStationId) next.set('stationId', nextStationId);
    setSearchParams(next, { replace: true });
  };

  const data = statusQuery.data;
  const keyword = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!data) return null;
    const matches = (...parts: Array<string | null | undefined>) =>
      !keyword || parts.some((p) => p?.toLowerCase().includes(keyword));
    return {
      lines: data.lines.filter((l) => matches(l.code, l.name, l.operationalState, l.status)),
      stations: data.stations.filter((s) => matches(s.code, s.name, s.operationalState, s.status)),
      incidents: data.activeIncidents.filter((i) => matches(i.code, i.summary, i.impactSummary, i.positionText, i.incidentType, i.severity)),
      notices: data.notices.filter((n) => matches(n.code, n.title, n.content, n.audience)),
      etas: data.etaUpdates.filter((e) => matches(e.tripCode, e.lineCode, e.stationCode, e.stationName, e.note)),
    };
  }, [data, keyword]);

  const noPublishedData = Boolean(
    data
    && data.lines.length === 0
    && data.stations.length === 0
    && data.activeIncidents.length === 0
    && data.notices.length === 0
    && data.etaUpdates.length === 0,
  );
  const overall = data ? getStatusMeta(data.overallStatus) : null;
  const errMsg = statusQuery.isError ? formatCatalogError(statusQuery.error, 'Không thể tải tình trạng dịch vụ Metro.') : '';
  const hasLiveEta = Boolean(data?.etaAvailable && filtered?.etas.some((e) => evaluateEtaDisplay(e, data.dataAsOf).available));

  return (
    <main className="page news-page">
      <PageHero
        eyebrow="TÌNH TRẠNG DỊCH VỤ METRO (UC10)"
        title="Trạng thái vận hành & thông báo"
        body={data && !noPublishedData
          ? `Toàn mạng: ${overall?.label} · Cập nhật lúc ${formatCatalogTime(data.dataAsOf)}`
          : 'Theo dõi tình trạng tuyến, nhà ga, sự cố, thông báo dịch vụ công bố và ETA nhập tay.'}
      />

      <div className="container section">
        <div className="fe-catalog-bar">
          <div className="fe-catalog-filters">
            <label>
              Lọc theo tuyến
              <select aria-label="Lọc theo tuyến" value={lineId} onChange={(e) => updateFilter(e.target.value, '')}>
                <option value="">Tất cả tuyến</option>
                {(linesQuery.data?.lines ?? []).map((l) => <option key={l.id} value={l.id}>{l.code} — {l.name}</option>)}
              </select>
            </label>
            <label>
              Lọc theo nhà ga
              <select aria-label="Lọc theo nhà ga" value={stationId} onChange={(e) => updateFilter(lineId, e.target.value)}>
                <option value="">Tất cả nhà ga</option>
                {(stationsQuery.data?.stations ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
              </select>
            </label>
            <div className="search-box">
              <Icon name="search" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Lọc tuyến, ga, sự cố, thông báo..." aria-label="Tìm trong tình trạng dịch vụ" />
            </div>
          </div>
          <button type="button" className="btn btn-small btn-outline" onClick={() => void statusQuery.refetch()} disabled={statusQuery.isFetching}>
            {statusQuery.isFetching ? 'Đang cập nhật...' : 'Làm mới dữ liệu'}
          </button>
        </div>

        <ApiState
          loading={statusQuery.isPending}
          error={errMsg}
          empty={!statusQuery.isPending && !errMsg && noPublishedData}
          onRetry={() => void statusQuery.refetch()}
        />
        {!statusQuery.isPending && !errMsg && noPublishedData && (
          <p className="fe-catalog-meta">Chưa có dữ liệu vận hành được công bố; hệ thống không mặc định trạng thái Bình thường.</p>
        )}

        {data && filtered && !noPublishedData && !errMsg && (
          <>
            <div className="fe-status-section fe-status-grid">
              <article className="fe-status-card">
                <small>TRẠNG THÁI CHUNG</small>
                <div className="fe-status-card-head">
                  <h3>{overall?.label}</h3>
                  <span className={`fe-status-pill fe-tone-${overall?.tone}`}>{data.overallStatus}</span>
                </div>
                <small>Cập nhật: {formatCatalogTime(data.dataAsOf)}</small>
              </article>
              <article className="fe-status-card">
                <small>GIỜ TÀU DỰ KIẾN (ETA NHẬP TAY)</small>
                <div className="fe-status-card-head">
                  <h3>{hasLiveEta ? 'Có ETA cập nhật' : 'Chưa có ETA cập nhật'}</h3>
                  <span className={`fe-status-pill fe-tone-${hasLiveEta ? 'info' : 'muted'}`}>{hasLiveEta ? 'UPDATED' : 'NO_ETA_UPDATE'}</span>
                </div>
                <small>ETA do điều độ nhập tay, tách biệt với giờ theo lịch (BR-052).</small>
              </article>
              <article className="fe-status-card">
                <small>SỰ CỐ &amp; THÔNG BÁO CÔNG BỐ</small>
                <h3>{data.activeIncidents.length} sự cố · {data.notices.length} thông báo</h3>
                <small>Đơn vị vận hành: {data.operatorCode || 'Mặc định'}</small>
              </article>
            </div>

            <section className="fe-status-section" aria-labelledby="status-lines-heading">
              <h2 id="status-lines-heading">Tình trạng các tuyến ({filtered.lines.length})</h2>
              {filtered.lines.length === 0 ? <ApiState empty /> : (
                <div className="fe-status-grid">
                  {filtered.lines.map((line) => {
                    const meta = getStatusMeta(line.operationalState);
                    return (
                      <article key={line.id} className={`fe-status-card${lineId === line.id ? ' fe-status-card-active' : ''}`}>
                        <div className="fe-status-card-head">
                          <h3>{line.code} — {line.name}</h3>
                          <span className={`fe-status-pill fe-tone-${meta.tone}`}>{meta.label}</span>
                        </div>
                        <small>Trạng thái gốc: {getStatusMeta(line.status).label} · Sự cố: {line.activeIncidentCount ?? 0}</small>
                        <small>Cập nhật: {formatCatalogTime(line.updatedAt)}</small>
                        <button type="button" className="fe-link-btn" onClick={() => updateFilter(lineId === line.id ? '' : line.id, '')}>
                          {lineId === line.id ? 'Bỏ lọc tuyến' : 'Lọc theo tuyến này'}
                        </button>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="fe-status-section" aria-labelledby="status-stations-heading">
              <h2 id="status-stations-heading">Tình trạng nhà ga ({filtered.stations.length})</h2>
              {filtered.stations.length === 0 ? <ApiState empty /> : (
                <div className="fe-status-grid">
                  {filtered.stations.map((st) => {
                    const meta = getStatusMeta(st.operationalState);
                    return (
                      <article key={st.id} className={`fe-status-card${stationId === st.id ? ' fe-status-card-active' : ''}`}>
                        <div className="fe-status-card-head">
                          <h3>{st.name} ({st.code})</h3>
                          <span className={`fe-status-pill fe-tone-${meta.tone}`}>{meta.label}</span>
                        </div>
                        <small>{st.stationType || 'Nhà ga'} · Sự cố: {st.activeIncidentCount ?? 0} · {formatCatalogTime(st.updatedAt)}</small>
                        <button type="button" className="fe-link-btn" onClick={() => updateFilter(lineId, stationId === st.id ? '' : st.id)}>
                          {stationId === st.id ? 'Bỏ lọc ga' : 'Lọc theo ga này'}
                        </button>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="fe-status-section" aria-labelledby="status-incidents-heading">
              <h2 id="status-incidents-heading">Sự cố đang ảnh hưởng ({filtered.incidents.length})</h2>
              {filtered.incidents.length === 0 ? (
                <div className="fe-alert fe-alert-success" role="status">Không có sự cố đang diễn ra trong phạm vi đã chọn.</div>
              ) : (
                <div className="fe-status-grid">
                  {filtered.incidents.map((inc) => {
                    const sev = getStatusMeta(inc.status);
                    return (
                      <article key={inc.id} className="fe-status-card">
                        <div className="fe-status-card-head">
                          <h3>{inc.summary}</h3>
                          <span className={`fe-status-pill fe-tone-${sev.tone}`}>{inc.severity} · {sev.label}</span>
                        </div>
                        {inc.impactSummary && <p><b>Ảnh hưởng:</b> {inc.impactSummary}</p>}
                        {inc.positionText && <small>Vị trí: {inc.positionText}</small>}
                        <small>Mã {inc.code} · {inc.incidentType} · Ghi nhận: {formatCatalogTime(inc.occurredAt)}</small>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="fe-status-section" aria-labelledby="status-notices-heading">
              <h2 id="status-notices-heading">Thông báo dịch vụ đã công bố ({filtered.notices.length})</h2>
              {filtered.notices.length === 0 ? (
                <div className="fe-alert fe-alert-info" role="status">Chưa có thông báo dịch vụ công bố trong phạm vi này.</div>
              ) : (
                <div className="fe-status-grid">
                  {filtered.notices.map((notice) => (
                    <article key={notice.id} className="fe-status-card">
                      <div className="fe-status-card-head">
                        <h3>{notice.title}</h3>
                        <span className={`fe-status-pill fe-tone-${notice.emergencyTemplate ? 'danger' : 'info'}`}>
                          {notice.emergencyTemplate ? 'KHẨN CẤP' : notice.audience}
                        </span>
                      </div>
                      <p>{notice.content}</p>
                      <small>
                        Hiệu lực từ {formatCatalogTime(notice.validFrom)}
                        {notice.validTo ? ` đến ${formatCatalogTime(notice.validTo)}` : ''}
                      </small>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="fe-status-section" aria-labelledby="status-eta-heading">
              <h2 id="status-eta-heading">ETA cập nhật thủ công ({filtered.etas.length})</h2>
              <p className="fe-catalog-meta">Giờ theo lịch chỉ mang tính tham khảo; khi thiếu hoặc quá giờ dự kiến, hệ thống báo Chưa có ETA cập nhật và không khẳng định tàu đã đến (BR-052).</p>
              {filtered.etas.length === 0 ? (
                <div className="fe-alert fe-alert-info" role="status">Chưa có ETA cập nhật cho phạm vi đã chọn (tham khảo giờ theo lịch).</div>
              ) : (
                <div className="fe-status-grid">
                  {filtered.etas.map((eta) => {
                    const display = evaluateEtaDisplay(eta, data.dataAsOf);
                    return (
                      <article key={`${eta.plannedTripId}-${eta.stationId}`} className="fe-status-card">
                        <div className="fe-status-card-head">
                          <h3>{eta.stationName || eta.stationCode || eta.stationId}</h3>
                          <span className={`fe-status-pill fe-tone-${display.available ? 'info' : 'muted'}`}>{display.label}</span>
                        </div>
                        <small>
                          Chuyến {eta.tripCode || eta.plannedTripId} · Tuyến {eta.lineCode || '—'} · Chiều {eta.direction === 1 ? 'về (1)' : 'đi (0)'}
                        </small>
                        {display.available && display.targetTime && <p><b>Dự kiến:</b> {display.targetTime}</p>}
                        {eta.note && <p>{eta.note}</p>}
                        <small>Nguồn: {eta.source === 'MANUAL' ? 'Điều độ nhập tay' : (eta.source || 'Theo lịch')} · Ghi nhận: {formatCatalogTime(eta.recordedAt)}</small>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
