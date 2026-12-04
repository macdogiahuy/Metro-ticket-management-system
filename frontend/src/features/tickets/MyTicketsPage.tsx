import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Modal } from 'antd';
import { metroApi } from '../../api/endpoints';
import type { TicketItem } from '../../api/types';
import { useSessionStore } from '../../app/session-store';
import { ResourceState } from '../../shared/ui/ResourceState';
import { LoadError, Pager, StatusBadge } from './shared';
import { dateTime, errorMessage, productLabel, serviceDate } from './model';

function QrImage({ ticket }: { ticket: TicketItem }) {
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let objectUrl: string | undefined;
    void metroApi.ticketQrBlob(ticket.id, controller.signal).then((blob) => {
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setImage(objectUrl);
    }).catch((reason: unknown) => { if (active) setError(reason); });
    return () => { active = false; controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [ticket.id, attempt]);

  if (error) return <div role="alert" className="fe05-error"><p>{errorMessage(error)}</p>
    <button type="button" className="button button-secondary" onClick={() => { setError(null); setAttempt((value) => value + 1); }}>Thử tải QR lại</button>
  </div>;
  if (!image) return <ResourceState status="loading" title="Đang tải QR hiện hành" />;
  return <div className="fe05-ticket-qr">
    <h3>QR vé {ticket.code}</h3>
    <img width={256} height={256} src={image} alt={`QR của vé ${ticket.code}`} />
    <p>Mã QR riêng tư. Chỉ xuất trình khi đi Metro.</p>
    <div className="fe05-actions fe05-qr-actions">
      <a className="button button-primary" href={image} download={`${ticket.code.replace(/[^\w-]/g, '-')}.png`}>Tải PNG</a>
      <button type="button" className="button button-secondary" onClick={() => window.print()}>In QR</button>
    </div>
  </div>;
}

function TicketDetails({ id, showQr }: { id: string; showQr: boolean }) {
  const userId = useSessionStore((state) => state.user?.userId);
  const [qrRequested, setQrRequested] = useState(showQr);
  const detail = useQuery({
    queryKey: ['fe05', userId, 'ticket', id],
    queryFn: ({ signal }) => metroApi.ticketDetail(id, signal),
    enabled: Boolean(userId), staleTime: 0, gcTime: 0,
  });
  if (detail.isPending) return <ResourceState status="loading" title="Đang tải chi tiết vé" />;
  if (detail.isError) return <LoadError error={detail.error} retry={() => { void detail.refetch(); }} />;
  const { ticket, tripSuggestions } = detail.data;
  return <div className="fe05-ticket-detail">
    <h2>{ticket.code}</h2>
    <dl className="fe05-description">
      <dt>Loại vé</dt><dd>{productLabel(ticket.productType)}</dd>
      <dt>Trạng thái</dt><dd><StatusBadge value={ticket.status} /></dd>
      <dt>Phát hành</dt><dd><StatusBadge value={ticket.issuanceStatus} /></dd>
      <dt>Ngày đi</dt><dd>{serviceDate(ticket.serviceDate)}</dd>
      <dt>Hiệu lực từ</dt><dd>{dateTime(ticket.effectiveFrom)}</dd>
      <dt>Hết hiệu lực trước</dt><dd>{dateTime(ticket.endExclusive)}</dd>
      <dt>Nhóm ưu tiên</dt><dd>{ticket.eligibilityGroup ?? '—'}</dd>
    </dl>
    <h3>Chuyến gợi ý</h3>
    <p>Gợi ý từ hệ thống, không giữ chỗ hoặc sức chứa.</p>
    {tripSuggestions.length ? <ul>{tripSuggestions.map((trip, index) => <li key={`${trip.updatedAt}-${index}`}>
      {dateTime(trip.departureAt)} · <StatusBadge value={trip.status} />
    </li>)}</ul> : <p>Chưa có chuyến gợi ý.</p>}
    <div className="fe05-actions">
      <button type="button" className="button button-primary" disabled={!ticket.qrAvailable || qrRequested} onClick={() => setQrRequested(true)}>Xem QR</button>
      <button type="button" className="button button-secondary" disabled={detail.isFetching} onClick={() => { setQrRequested(false); void detail.refetch(); }}>Cập nhật trạng thái vé</button>
    </div>
    {!ticket.qrAvailable && <p role="status">QR chưa khả dụng theo trạng thái hiện tại của vé. Nếu vé đang chờ cấp, hãy cập nhật lại; không thanh toán lần nữa.</p>}
    {ticket.qrAvailable && qrRequested && !detail.isFetching && <QrImage ticket={ticket} />}
  </div>;
}

export function MyTicketsPage() {
  const userId = useSessionStore((state) => state.user?.userId);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<{ id: string; showQr: boolean } | null>(null);
  const tickets = useQuery({
    queryKey: ['fe05', userId, 'tickets', page], queryFn: ({ signal }) => metroApi.tickets(page, signal),
    enabled: Boolean(userId), staleTime: 0,
  });
  return <section className="page-wrap workspace-page fe05-page">
    <div className="eyebrow">VÉ CỦA TÔI</div>
    <div className="fe05-heading"><h1>Vé điện tử</h1>
      <button type="button" className="button button-secondary" disabled={tickets.isFetching} onClick={() => { setSelected(null); void tickets.refetch(); }}>Làm mới</button>
    </div>
    {tickets.isPending ? <ResourceState status="loading" title="Đang tải vé" />
      : tickets.isError ? <LoadError error={tickets.error} retry={() => { void tickets.refetch(); }} />
      : tickets.data.items.length === 0 ? <ResourceState status="empty" title="Chưa có vé" description="Vé được cấp thành công sẽ xuất hiện tại đây." />
      : <div className="metro-station-grid">{tickets.data.items.map((ticket) => <article key={ticket.id} className="metro-card">
        <h2>{ticket.code}</h2><p>{productLabel(ticket.productType)} · <StatusBadge value={ticket.status} /></p>
        <p>Phát hành: <StatusBadge value={ticket.issuanceStatus} /></p>
        <p>Ngày đi: {serviceDate(ticket.serviceDate)}</p>
        <p>{dateTime(ticket.effectiveFrom)} → {dateTime(ticket.endExclusive)} (UTC+7)</p>
        <div className="fe05-actions">
          <button type="button" className="button button-secondary" onClick={() => setSelected({ id: ticket.id, showQr: false })}>Chi tiết vé {ticket.code}</button>
          <button type="button" className="button button-primary" disabled={!ticket.qrAvailable} onClick={() => setSelected({ id: ticket.id, showQr: true })}>Xem QR vé {ticket.code}</button>
        </div>
        {!ticket.qrAvailable && <small>QR chưa sẵn sàng. Trạng thái được xác định bởi hệ thống.</small>}
      </article>)}</div>}
    {tickets.isSuccess && <Pager page={tickets.data.page} pageSize={tickets.data.pageSize} total={tickets.data.total} onChange={setPage} busy={tickets.isFetching} />}
    {selected && <Modal open title="Chi tiết vé điện tử" onCancel={() => setSelected(null)} footer={null} destroyOnHidden>
      <TicketDetails key={selected.id} id={selected.id} showQr={selected.showQr} />
    </Modal>}
  </section>;
}
