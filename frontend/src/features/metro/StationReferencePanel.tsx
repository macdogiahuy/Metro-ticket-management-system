import { useQuery } from '@tanstack/react-query';
import { metroApi } from '../../api/endpoints';
import { ApiState, Icon } from '../../components/common/MetroBrand';
import { formatCatalogError, formatCatalogTime } from './catalogHelpers';

/**
 * Published station reference content for /stations: facilities, exits, images,
 * connecting city bus routes and nearby points of interest (migration 019).
 * Every section is rendered only when the operator published data for it; nothing
 * is synthesised client-side.
 */
export function StationReferencePanel({ stationId }: { stationId?: string }) {
  const query = useQuery({
    queryKey: ['metro', 'station-reference', stationId],
    queryFn: () => metroApi.stationReference(stationId!),
    enabled: Boolean(stationId),
    staleTime: 60_000,
  });

  if (!stationId) return null;

  const data = query.data;
  const amenities = (data?.amenities ?? []).filter((item) => item.isAvailable);
  const exits = data?.exits ?? [];
  const images = data?.images ?? [];
  const busRoutes = data?.busRoutes ?? [];
  const pois = data?.pois ?? [];
  const hasContent = amenities.length + exits.length + images.length + busRoutes.length + pois.length > 0;
  const error = query.isError ? formatCatalogError(query.error, 'Không thể tải thông tin tiện ích của nhà ga.') : '';

  return (
    <section className="station-reference" aria-labelledby="station-reference-title">
      <div className="station-reference-head">
        <div>
          <span className="eyebrow">THÔNG TIN NHÀ GA</span>
          <h2 id="station-reference-title">{data ? data.stationName : 'Tiện ích &amp; kết nối'}</h2>
          <p className="fe-catalog-meta">
            {data
              ? `${data.stationCode} · Nguồn dữ liệu cập nhật ${formatCatalogTime(data.dataAsOf)}`
              : 'Chọn một nhà ga để xem tiện ích, lối ra, tuyến buýt và điểm gần ga.'}
          </p>
        </div>
        {data && (
          <div className="station-reference-summary">
            <span><b>{amenities.length}</b> tiện ích</span>
            <span><b>{exits.length}</b> lối ra</span>
            <span><b>{busRoutes.length}</b> tuyến buýt</span>
            <span><b>{pois.length}</b> điểm gần ga</span>
          </div>
        )}
      </div>

      <ApiState
        loading={query.isPending}
        error={error}
        empty={!query.isPending && !error && !hasContent}
        onRetry={() => void query.refetch()}
      />

      {data && !error && hasContent && (
        <div className="station-reference-grid">
          {images.length > 0 && (
            <article className="station-ref-card station-ref-card-wide">
              <h3>Hình ảnh nhà ga</h3>
              <div className="station-ref-gallery">
                {images.map((image) => (
                  <figure key={image.url}>
                    <img src={image.url} alt={image.altText ?? ''} loading="lazy" decoding="async" />
                    {image.altText && <figcaption>{image.altText}</figcaption>}
                  </figure>
                ))}
              </div>
            </article>
          )}

          {amenities.length > 0 && (
            <article className="station-ref-card">
              <h3>Tiện ích đang phục vụ</h3>
              <ul className="station-ref-chips">
                {amenities.map((amenity) => (
                  <li key={amenity.code}>
                    <Icon name="check" size={14} />
                    <b>{amenity.name}</b>
                    {amenity.note && <small>{amenity.note}</small>}
                  </li>
                ))}
              </ul>
            </article>
          )}

          {exits.length > 0 && (
            <article className="station-ref-card">
              <h3>Lối ra</h3>
              <ul className="station-ref-exits">
                {exits.map((exit) => (
                  <li key={exit.exitCode}>
                    <span className="station-ref-exit-code">{exit.exitCode}</span>
                    <span>{exit.name}</span>
                  </li>
                ))}
              </ul>
            </article>
          )}

          {busRoutes.length > 0 && (
            <article className="station-ref-card">
              <h3><Icon name="route" size={16} /> Tuyến buýt kết nối</h3>
              <ul className="station-ref-buses">
                {busRoutes.map((route) => (
                  <li key={route.code}>
                    <b>{route.code}</b>
                    <span>
                      {route.name}
                      {route.directionNote && <small>{route.directionNote}</small>}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          )}

          {pois.length > 0 && (
            <article className="station-ref-card station-ref-card-wide">
              <h3><Icon name="compass" size={16} /> Điểm gần ga</h3>
              <ul className="station-ref-pois">
                {pois.map((poi) => (
                  <li key={poi.slug}>
                    {poi.thumbnailUrl
                      ? <img className="station-ref-poi-thumb" src={poi.thumbnailUrl} alt="" loading="lazy" decoding="async" />
                      : <span className="station-ref-poi-icon"><Icon name="location" size={18} /></span>}
                    <div>
                      <b>{poi.name}</b>
                      {(poi.categoryName || poi.address) && (
                        <small>{[poi.categoryName, poi.address].filter(Boolean).join(' · ')}</small>
                      )}
                      {poi.openingHours.length > 0 && <small>Giờ mở cửa: {poi.openingHours.join(' · ')}</small>}
                    </div>
                  </li>
                ))}
              </ul>
            </article>
          )}
        </div>
      )}
    </section>
  );
}
