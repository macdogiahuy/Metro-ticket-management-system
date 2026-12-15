import { useCallback, useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { Alert, Button, Card, Descriptions, Divider, Form, Input, Select, Space, Tag } from 'antd';
import { QrcodeOutlined } from '@ant-design/icons';
import { message } from '../../lib/antd-feedback';
import { gateApi, metroApi, ticketChangeApi, type ApiError } from '../../api/endpoints';
import type { GateEntryContext, GateQrChallengeRequest, GateQrReceipt, GateScanResult } from '../../api/types';
import { createIdempotencyKey } from '../../lib/axios';
import { GateCamera } from './GateCamera';
import { GateQrImagePicker } from './GateQrImagePicker';
import './staff-gate.css';

const isGuid = (value: string) => /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value) &&
  value !== '00000000-0000-0000-0000-000000000000';
const uncertain = (error: Error | null) => {
  const status = (error as ApiError | null)?.status;
  return status === 0 || (status !== undefined && status >= 500);
};
const gateError = (error: Error) => {
  const { status, code } = error as ApiError;
  const deviceErrors: Record<string, string> = {
    GATE_DEVICE_NOT_FOUND: 'Thiết bị chưa được đăng ký. Hãy tải lại danh sách thiết bị.',
    GATE_DEVICE_STATION_MISMATCH: 'Thiết bị không thuộc nhà ga đã chọn. Hãy chọn lại thiết bị.',
    GATE_DEVICE_UNAVAILABLE: 'Thiết bị đã ngừng hoạt động hoặc đang bảo trì. Hãy chọn thiết bị khác.',
    GATE_DEVICE_ACTION_MISMATCH: 'Thiết bị không phục vụ loại cổng đã chọn. Hãy chọn lại thiết bị.',
    GATE_DEVICES_UNAVAILABLE: 'Chưa tải được danh sách thiết bị. Vui lòng thử lại.',
    GATE_TRIPS_UNAVAILABLE: 'Chưa tải được chuyến đang phục vụ. Vui lòng thử lại.',
    QR_INVALID: 'Mã QR không hợp lệ hoặc không thuộc đơn vị đang tra cứu. Hãy quét lại QR của vé.',
    QR_REVOKED: 'Mã QR đã bị thu hồi hoặc được thay thế. Hãy dùng QR hiện tại của vé.',
  };
  if (code && deviceErrors[code]) return deviceErrors[code];
  if (status === 401 || status === 403) return 'Phiên hết hạn hoặc tài khoản không có quyền thực hiện.';
  if (status === 429) return 'Đã yêu cầu quá nhiều lần. Vui lòng thử lại sau.';
  if (uncertain(error)) return 'Chưa xác nhận được kết quả. Kiểm tra kết nối rồi thử lại.';
  return code && /^[A-Z][A-Z0-9_]+$/.test(code) ? `Yêu cầu chưa thành công (${code}).` : 'Yêu cầu chưa thành công. Kiểm tra thông tin và thử lại.';
};
const pendingResult = (requestId: string): GateScanResult => ({
  requestId, decision: 'Pending', reasonCode: 'GATE_RESULT_UNCONFIRMED',
});

function entryDefaultsOf(result: GateScanResult): GateEntryContext | null {
  const entries = result.passages?.map((passage) => passage.entryContext) ?? [];
  const first = entries[0];
  return first && entries.every((entry) => entry && entry.stationId === first.stationId &&
    entry.plannedTripId === first.plannedTripId && entry.direction === first.direction &&
    entry.enteredAt === first.enteredAt && entry.source === first.source) ? first : null;
}

function utc7InputValue(iso?: string | null): string {
  const timestamp = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(timestamp) ? new Date(timestamp + 7 * 60 * 60 * 1000).toISOString().slice(0, 19) : '';
}

/** /staff/gate — Online-only Gate Scanner (Single & Guardian+Child Pair) + Exception Resolution. */
export function GateScannerWorkspace() {
  const stationsRes = useQuery({ queryKey: ['stations'], queryFn: () => metroApi.stations() });
  const stations = stationsRes.data?.stations ?? [];
  const [stationId, setStationId] = useState('');
  const [deviceCode, setDeviceCode] = useState('');
  const [action, setAction] = useState<'ENTRY' | 'EXIT'>('ENTRY');
  const gateOperatorCode = stationsRes.data?.operatorCode;
  const devicesRes = useQuery({
    queryKey: ['gate-devices', gateOperatorCode, stationId, action],
    queryFn: () => gateApi.devices(stationId, action, gateOperatorCode),
    enabled: Boolean(stationId && gateOperatorCode),
    retry: false,
  });
  const devices = devicesRes.data?.items ?? [];
  const selectedDevice = devices.find((device) => device.code === deviceCode && device.stationId === stationId &&
    (device.gateAction === 'BOTH' || device.gateAction === action));
  const [plannedTripId, setPlannedTripId] = useState('');
  const tripsRes = useQuery({
    queryKey: ['gate-boarding-trips', gateOperatorCode, stationId],
    queryFn: () => gateApi.boardingTrips(stationId, gateOperatorCode),
    enabled: Boolean(stationId && gateOperatorCode && action === 'ENTRY'),
    refetchInterval: 15_000,
    retry: false,
  });
  const trips = tripsRes.data?.items ?? [];
  const selectedTrip = trips.find((trip) => trip.id === plannedTripId && trip.stationId === stationId);
  const direction = selectedTrip?.direction;
  const [pairMode, setPairMode] = useState(false);
  const [qrToken1, setQrToken1] = useState('');
  const [qrToken2, setQrToken2] = useState('');
  const [cameraTarget, setCameraTarget] = useState<1 | 2 | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [scanResult, setScanResult] = useState<GateScanResult | null>(null);
  const [resolution, setResolution] = useState<GateScanResult | null>(null);

  // Exception Resolution
  const [resAction, setResAction] = useState('ESCALATE');
  const [resReason, setResReason] = useState('');
  const [resEvidence, setResEvidence] = useState('');
  const [identityVerified, setIdentityVerified] = useState(false);
  const [notTravelled, setNotTravelled] = useState(false);
  const [provenEnteredAt, setProvenEnteredAt] = useState('');
  const [entryStationId, setEntryStationId] = useState('');
  const [entryTripId, setEntryTripId] = useState('');
  const [entryDirection, setEntryDirection] = useState<number | undefined>(undefined);
  const stationOptions = stations.map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }));

  const closeCamera = useCallback(() => setCameraTarget(null), []);
  const readCamera = useCallback((token: string) => {
    if (cameraTarget === 2) setQrToken2(token);
    else setQrToken1(token);
    closeCamera();
  }, [cameraTarget, closeCamera]);

  function showScan(result: GateScanResult) {
    setScanResult(result);
    if (result.decision !== 'Pending') {
      const entry = entryDefaultsOf(result);
      setProvenEnteredAt(utc7InputValue(entry?.enteredAt));
      setEntryStationId(entry?.stationId ?? '');
      setEntryTripId(entry?.plannedTripId ?? '');
      setEntryDirection(entry?.direction ?? undefined);
      setQrToken1('');
      setQrToken2('');
      setResAction(result.decision === 'Allow' ? 'UNDO_SCAN' : 'ESCALATE');
    }
  }

  const scanMut = useMutation({
    gcTime: 0,
    mutationFn: (request: { requestId: string; body: Record<string, unknown>; operatorCode?: string }) =>
      gateApi.scan(request.requestId, request.body, request.operatorCode),
    onSuccess: showScan,
    onError: (error, request) => { if (uncertain(error)) showScan(pendingResult(request.requestId)); },
  });

  const recoverMut = useMutation({
    mutationFn: (requestId: string) => gateApi.getScan(requestId, gateOperatorCode),
    onSuccess: (result) => {
      if (resolution) {
        if (result.decision !== 'Pending') resolveMut.reset();
        setResolution(result);
      } else {
        if (result.decision !== 'Pending') scanMut.reset();
        showScan(result);
      }
    },
  });

  const resolveMut = useMutation({
    mutationFn: (requestId: string) => gateApi.resolve(requestId, {
      sourceRequestId: scanResult?.requestId,
      action: resAction,
      stationId,
      reason: resReason.trim(),
      evidenceReference: resEvidence.trim(),
      identityVerified,
      pairPresentConfirmed: pairMode,
      passengerHasNotTravelled: resAction === 'UNDO_SCAN' && notTravelled,
      ...(resAction === 'SUPPLY_ENTRY_AND_EXIT' && {
        provenEnteredAt: new Date(`${provenEnteredAt}+07:00`).toISOString(),
        entryStationId,
        entryPlannedTripId: entryTripId.trim(),
        entryDirection,
      }),
    }, gateOperatorCode),
    onSuccess: setResolution,
    onError: (error, requestId) => { if (uncertain(error)) setResolution(pendingResult(requestId)); },
  });

  const result = resolution ?? scanResult;
  const entryDefaults = scanResult ? entryDefaultsOf(scanResult) : null;
  const pending = result?.decision === 'Pending' ? result : null;
  const busy = scanMut.isPending || recoverMut.isPending || resolveMut.isPending;
  const locked = busy || Boolean(pending) || imageBusy;
  const scanError = recoverMut.error ?? resolveMut.error ?? scanMut.error;
  const canScan = Boolean(stationId && selectedDevice && !devicesRes.isFetching && !devicesRes.isError && qrToken1.trim() &&
    (action === 'EXIT' || (selectedTrip?.loadStatus === 'AVAILABLE' && !tripsRes.isError)) &&
    (!pairMode || (qrToken2.trim() && qrToken1.trim() !== qrToken2.trim())));
  const canResolve = Boolean(stationId && resReason.trim() && resEvidence.trim() &&
    (resAction === 'ESCALATE' || identityVerified) &&
    (resAction !== 'UNDO_SCAN' || notTravelled) &&
    (resAction !== 'SUPPLY_ENTRY_AND_EXIT' || (provenEnteredAt && entryStationId && isGuid(entryTripId.trim()) &&
      (entryDirection === 0 || entryDirection === 1))));

  function submitScan() {
    if (!canScan || locked || cameraTarget) return;
    recoverMut.reset();
    resolveMut.reset();
    setScanResult(null);
    setResolution(null);
    setIdentityVerified(false);
    setNotTravelled(false);
    setResEvidence('');
    setResReason('');
    setProvenEnteredAt('');
    setEntryStationId('');
    setEntryTripId('');
    setEntryDirection(undefined);
    scanMut.mutate({ requestId: createIdempotencyKey(), operatorCode: gateOperatorCode, body: {
      stationId, deviceCode: deviceCode.trim(), action,
      plannedTripId: action === 'ENTRY' ? plannedTripId : undefined,
      direction: action === 'ENTRY' ? direction : undefined,
      qrTokens: pairMode ? [qrToken1.trim(), qrToken2.trim()] : [qrToken1.trim()],
      pairPresentConfirmed: pairMode,
    } });
  }

  return (
    <section className="page-wrap workspace-page staff-gate-page">
      <header className="staff-gate-heading">
        <div className="eyebrow">NHÂN VIÊN NHÀ GA</div>
        <h1>Soát vé tại cổng</h1>
        <p>Chọn cổng và chuyến đang phục vụ, sau đó quét mã QR để kiểm tra vé.</p>
      </header>
      <div className="staff-gate-layout">
        <Card className="staff-gate-panel" title={<h2>Cấu hình cổng và quét QR</h2>}>
          <Form layout="vertical" component="div" className="staff-gate-form">
            {stationsRes.isError && <Alert type="error" title="Không tải được danh sách ga."
              action={<Button onClick={() => void stationsRes.refetch()}>Thử lại</Button>} />}
            <section className="staff-gate-section" aria-labelledby="gate-config-title">
              <h3 id="gate-config-title"><span>01</span> Cấu hình cổng</h3>
              <div className="staff-gate-fields staff-gate-config">
                <Form.Item label="Nhà ga" htmlFor="gate-station" required>
                  <Select id="gate-station" value={stationId || undefined} onChange={(value) => { setStationId(value); setDeviceCode(''); setPlannedTripId(''); }} placeholder="Chọn nhà ga *" aria-label="Nhà ga"
                    loading={stationsRes.isPending} disabled={locked} options={stationOptions} />
                </Form.Item>
                <Form.Item label="Thiết bị soát vé" htmlFor="gate-device" required
                  extra={!stationId ? 'Chọn nhà ga để xem thiết bị.' : selectedDevice?.isSimulated ? 'Thiết bị mô phỏng dùng để kiểm thử, chưa kết nối cổng vật lý.' : 'Chỉ hiển thị thiết bị đang hoạt động, đúng ga và loại cổng.'}>
                  <Select id="gate-device" value={selectedDevice?.code} aria-label="Mã thiết bị" disabled={locked || !stationId || devicesRes.isError}
                    loading={Boolean(stationId) && devicesRes.isFetching} placeholder="Chọn thiết bị" onChange={setDeviceCode}
                    notFoundContent={devicesRes.isFetching ? 'Đang tải thiết bị…' : 'Chưa có thiết bị phù hợp'}
                    options={devices.map((device) => ({ value: device.code, label: `${device.name} (${device.code})${device.isSimulated ? ' · Mô phỏng' : ''}` }))} />
                </Form.Item>
                <Form.Item label="Loại cổng" htmlFor="gate-action">
                  <Select id="gate-action" value={action} disabled={locked} onChange={(value) => { setAction(value); setDeviceCode(''); setPlannedTripId(''); }} aria-label="Cổng vào hoặc ra" options={[{ value: 'ENTRY', label: 'Cổng vào (ENTRY)' }, { value: 'EXIT', label: 'Cổng ra (EXIT)' }]} />
                </Form.Item>
              </div>
              {stationId && devicesRes.isError && <Alert type="error" showIcon title={gateError(devicesRes.error)}
                action={<Button disabled={locked} onClick={() => void devicesRes.refetch()}>Tải lại thiết bị</Button>} />}
              {stationId && devicesRes.isSuccess && devices.length === 0 && <Alert type="info" showIcon title="Ga này chưa có thiết bị đang hoạt động phù hợp với loại cổng đã chọn."
                action={<Button disabled={locked || devicesRes.isFetching} onClick={() => void devicesRes.refetch()}>Tải lại thiết bị</Button>} />}
            </section>
            {action === 'ENTRY' && (
              <section className="staff-gate-section" aria-labelledby="gate-trip-title">
                <h3 id="gate-trip-title"><span>02</span> Thông tin chuyến</h3>
                <div className="staff-gate-fields staff-gate-trip">
                  <Form.Item label="Chuyến đang đón khách" htmlFor="gate-trip" required extra="Lấy từ lịch vận hành và tình trạng tàu tại ga, tự cập nhật mỗi 15 giây.">
                    <Select id="gate-trip" value={selectedTrip?.id} aria-label="Chuyến đang đón khách" disabled={locked || !stationId || tripsRes.isError}
                      optionLabelProp="title" classNames={{ popup: { root: 'staff-gate-trip-popup' } }}
                      loading={Boolean(stationId) && tripsRes.isFetching} placeholder="Chọn chuyến đang phục vụ" onChange={setPlannedTripId}
                      options={trips.map((trip) => ({ value: trip.id, title: trip.tripCode, disabled: trip.loadStatus !== 'AVAILABLE',
                        label: `${trip.tripCode} · ${trip.lineCode} → ${trip.destinationStationName} · ${new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' }).format(new Date(trip.plannedDepartureAt))}${trip.isSimulated ? ' · Mô phỏng' : ''}${trip.loadStatus === 'FULL' ? ' · Đầy tải' : trip.loadStatus !== 'AVAILABLE' ? ' · Chưa đủ dữ liệu tải' : ''}` }))}
                      notFoundContent={tripsRes.isFetching ? 'Đang tải chuyến…' : 'Chưa có chuyến đang đón khách'} />
                  </Form.Item>
                  <Form.Item label="Chiều chuyến" htmlFor="gate-direction">
                    <Input id="gate-direction" value={direction === undefined ? '' : direction === 0 ? 'Chiều đi (0)' : 'Chiều về (1)'} aria-label="Chiều chuyến" readOnly placeholder="Tự điền theo chuyến" />
                  </Form.Item>
                </div>
                {selectedTrip && <p className="staff-tool-note">{selectedTrip.lineCode} → {selectedTrip.destinationStationName} · {direction === 0 ? 'Chiều đi' : 'Chiều về'}{selectedTrip.isSimulated ? ' · Chuyến mô phỏng' : ''}</p>}
                {stationId && tripsRes.isError && <Alert type="error" showIcon title={gateError(tripsRes.error)}
                  action={<Button disabled={locked} onClick={() => void tripsRes.refetch()}>Tải lại chuyến</Button>} />}
                {stationId && tripsRes.isSuccess && trips.length === 0 && <Alert type="info" showIcon
                  title="Chưa có chuyến đang đón khách tại ga này."
                  description="Bộ phận vận hành cần cập nhật chuyến, tàu đã tới ga và trạng thái mở lên tàu."
                  action={<Button disabled={locked || tripsRes.isFetching} onClick={() => void tripsRes.refetch()}>Tải lại chuyến</Button>} />}
              </section>
            )}
            <section className="staff-gate-section" aria-labelledby="gate-qr-title">
              <h3 id="gate-qr-title"><span>{action === 'ENTRY' ? '03' : '02'}</span> Quét mã QR</h3>
              <label className="staff-gate-pair">
                <input type="checkbox" checked={pairMode} disabled={locked || Boolean(cameraTarget)} onChange={(e) => {
                  setPairMode(e.target.checked);
                  if (!e.target.checked) setQrToken2('');
                }} />
                <span><strong>Người giám hộ đi cùng trẻ dưới 6 tuổi</strong><small>Chọn khi cả hai cùng qua cổng. Cần quét 2 mã QR.</small></span>
              </label>
              <Form.Item label={pairMode ? 'Mã QR người giám hộ' : 'Mã QR vé chính'} htmlFor="gate-qr-primary" required>
                <div className="staff-gate-qr-row">
                  <Input id="gate-qr-primary" value={qrToken1} aria-label="Mã QR vé chính" disabled={locked} maxLength={512} autoComplete="off" onChange={(e) => setQrToken1(e.target.value)} onPressEnter={submitScan} placeholder="Mã QR vé chính (hoặc quét bằng máy đọc)" />
                  <Button disabled={locked || Boolean(cameraTarget)} onClick={() => { setQrToken1(''); setCameraTarget(1); }}>Camera vé chính</Button>
                  <GateQrImagePicker label="Chọn ảnh vé chính" disabled={locked || Boolean(cameraTarget)} onRead={setQrToken1} onBusyChange={setImageBusy} />
                </div>
              </Form.Item>
              {pairMode && <Form.Item label="Mã QR vé trẻ dưới 6 tuổi" htmlFor="gate-qr-child" required>
                <div className="staff-gate-qr-row">
                  <Input id="gate-qr-child" value={qrToken2} aria-label="Mã QR vé trẻ dưới 6 tuổi" disabled={locked} maxLength={512} autoComplete="off" onChange={(e) => setQrToken2(e.target.value)} onPressEnter={submitScan} placeholder="Mã QR vé Trẻ < 6 tuổi" />
                  <Button disabled={locked || Boolean(cameraTarget)} onClick={() => { setQrToken2(''); setCameraTarget(2); }}>Camera vé trẻ</Button>
                  <GateQrImagePicker label="Chọn ảnh vé trẻ" disabled={locked || Boolean(cameraTarget)} onRead={setQrToken2} onBusyChange={setImageBusy} />
                </div>
              </Form.Item>}
              {cameraTarget && <div className="staff-gate-camera"><GateCamera onRead={readCamera} onClose={closeCamera} /></div>}
            </section>
            <div className="staff-gate-actions">
              <Button className="staff-gate-submit" type="primary" loading={scanMut.isPending} disabled={locked || !canScan || Boolean(cameraTarget)} onClick={submitScan}>
                Quét &amp; Xác thực
              </Button>
              {!canScan && !locked && <p>Điền đủ thông tin bắt buộc và mã QR để xác thực vé.</p>}
              {pending && <>
                <Button disabled={busy} loading={recoverMut.isPending} onClick={() => recoverMut.mutate(pending.requestId)}>Khôi phục kết quả</Button>
                <Button disabled={busy} onClick={() => {
                  recoverMut.reset();
                  if (resolution) resolveMut.mutate(pending.requestId);
                  else if (scanMut.variables) scanMut.mutate(scanMut.variables);
                }}>Gửi lại cùng yêu cầu</Button>
              </>}
            </div>
          </Form>
        </Card>

        <Card className="staff-gate-panel staff-gate-result" title={<h2>Quyết định cổng và xử lý ngoại lệ</h2>}>
          {scanError && (!pending || recoverMut.isError || !uncertain(scanError)) && <Alert type="error" showIcon title={gateError(scanError)} />}
          {result ? (
            <Form layout="vertical" component="div" className="staff-gate-result-content" aria-live="polite">
              <Alert
                type={result.decision === 'Allow' ? 'success' : result.decision === 'Pending' ? 'warning' : 'error'}
                showIcon
                title={`${resolution ? 'XỬ LÝ NGOẠI LỆ' : 'QUYẾT ĐỊNH'}: ${result.decision.toUpperCase()}`}
                description={pending ? 'Chưa xác nhận được kết quả. Hãy khôi phục trước khi quét tiếp.' : result.reasonCode}
              />
              {scanResult && !resolution && !pending && (
                <>
                  <Divider>Xử lý ngoại lệ</Divider>
                  <Form.Item label="Cách xử lý" htmlFor="gate-resolution-action">
                  <Select id="gate-resolution-action" value={resAction} disabled={locked} onChange={setResAction} aria-label="Cách xử lý ngoại lệ" style={{ width: '100%' }} options={[
                    { value: 'ESCALATE', label: 'Chuyển quản trị viên' },
                    ...(scanResult.decision === 'Allow' ? [{ value: 'UNDO_SCAN', label: 'Hoàn tác lượt quét nhầm' }] :
                      scanResult.passages?.length ? [
                        { value: 'CLOSE_JOURNEY', label: 'Đóng hành trình' },
                        { value: 'SUPPLY_ENTRY_AND_EXIT', label: 'Bổ sung lượt vào và ra' },
                      ] : []),
                    { value: 'CLOSE_SUPPORT', label: 'Đóng hỗ trợ' },
                  ]} />
                  </Form.Item>
                  <Form.Item label="Mã bằng chứng" htmlFor="gate-resolution-evidence" required>
                    <Input id="gate-resolution-evidence" value={resEvidence} aria-label="Mã bằng chứng xử lý ngoại lệ" disabled={locked} maxLength={1000} onChange={(e) => setResEvidence(e.target.value)} placeholder="Mã bằng chứng nội bộ (CCTV / Biên bản)" />
                  </Form.Item>
                  <Form.Item label="Lý do xử lý" htmlFor="gate-resolution-reason" required>
                    <Input.TextArea id="gate-resolution-reason" value={resReason} aria-label="Lý do xử lý ngoại lệ" disabled={locked} maxLength={1000} onChange={(e) => setResReason(e.target.value)} placeholder="Lý do xử lý (≤ 1000 ký tự)" rows={3} />
                  </Form.Item>
                  {resAction !== 'ESCALATE' && <label className="vm-checkbox">
                    <input type="checkbox" checked={identityVerified} disabled={locked} onChange={(e) => setIdentityVerified(e.target.checked)} />
                    <span>Đã xác minh danh tính hành khách</span>
                  </label>}
                  {resAction === 'UNDO_SCAN' && <label className="vm-checkbox">
                    <input type="checkbox" checked={notTravelled} disabled={locked} onChange={(e) => setNotTravelled(e.target.checked)} />
                    <span>Hành khách chưa thực hiện lượt đi này</span>
                  </label>}
                  {resAction === 'SUPPLY_ENTRY_AND_EXIT' && <>
                    <Alert type="info" showIcon
                      title={entryDefaults ? 'Đã điền thông tin có sẵn từ vé đã quét.' : 'Vé chưa có dữ liệu thống nhất để tự điền.'}
                      description={entryDefaults?.source === 'TICKET_ORIGIN'
                        ? 'Ga vào được gợi ý theo ga đi của vé. Chuyến, chiều và thời điểm thực tế cần bổ sung theo bằng chứng.'
                        : 'Đối chiếu lại thông tin với bằng chứng thực tế. Có thể chỉnh sửa các ô trước khi gửi xử lý.'} />
                    <label>Thời điểm vào theo bằng chứng (UTC+7)
                      <Input type="datetime-local" step="1" value={provenEnteredAt} aria-label="Thời điểm vào theo bằng chứng" disabled={locked} onChange={(e) => setProvenEnteredAt(e.target.value)} />
                    </label>
                    <Form.Item label="Ga vào theo bằng chứng" htmlFor="gate-evidence-station" required>
                      <Select id="gate-evidence-station" value={entryStationId || undefined} disabled={locked} onChange={setEntryStationId} placeholder="Ga vào theo bằng chứng" aria-label="Ga vào theo bằng chứng" options={stationOptions} />
                    </Form.Item>
                    <Form.Item label="Mã chuyến vào theo bằng chứng" htmlFor="gate-evidence-trip" required>
                      <Input id="gate-evidence-trip" value={entryTripId} aria-label="Mã chuyến vào theo bằng chứng" disabled={locked} onChange={(e) => setEntryTripId(e.target.value)} placeholder="Mã chuyến vào theo bằng chứng" />
                    </Form.Item>
                    <Form.Item label="Chiều chuyến vào theo bằng chứng" htmlFor="gate-evidence-direction">
                      <Select id="gate-evidence-direction" value={entryDirection} disabled={locked} onChange={setEntryDirection} placeholder="Chọn chiều theo bằng chứng" aria-label="Chiều chuyến vào theo bằng chứng" options={[{ value: 0, label: 'Chiều đi (0)' }, { value: 1, label: 'Chiều về (1)' }]} />
                    </Form.Item>
                  </>}
                  <Button type="primary" danger disabled={!canResolve || locked || Boolean(cameraTarget)} loading={resolveMut.isPending}
                    onClick={() => { recoverMut.reset(); resolveMut.mutate(createIdempotencyKey()); }}>Gửi xử lý ngoại lệ</Button>
                </>
              )}
            </Form>
          ) : (
            !scanError && <div className="staff-gate-empty" role="status">
              <span className="staff-gate-empty-symbol" aria-hidden="true"><QrcodeOutlined /></span>
              <h3>{scanMut.isPending ? 'Đang xác thực vé…' : 'Chưa có kết quả quét'}</h3>
              <p>Kết quả kiểm tra vé và thao tác xử lý sẽ hiển thị tại đây sau khi xác thực.</p>
            </div>
          )}
        </Card>
      </div>
    </section>
  );
}

/** /staff/lookup — Audited Ticket Lookup + Ticket Change Approval by ID. */
export function StaffLookupWorkspace() {
  const lookupStations = useQuery({ queryKey: ['stations'], queryFn: () => metroApi.stations() });
  const lookupOperator = lookupStations.data?.operatorCode;
  const [mode, setMode] = useState<'ticketCode' | 'phone' | 'qrToken'>('ticketCode');
  const [queryVal, setQueryVal] = useState('');
  const [reason, setReason] = useState('');
  const [lookupCamera, setLookupCamera] = useState(false);
  const [lookupImageBusy, setLookupImageBusy] = useState(false);

  const [changeId, setChangeId] = useState('');
  const [changeReason, setChangeReason] = useState('');
  const [changeReq, setChangeReq] = useState<Awaited<ReturnType<typeof ticketChangeApi.get>> | null>(null);

  const lookupMut = useMutation({
    gcTime: 0,
    mutationFn: () => gateApi.lookup({
      ticketCode: mode === 'ticketCode' && !queryVal.trim().startsWith('M1.') ? queryVal.trim() : undefined,
      phone: mode === 'phone' ? queryVal.trim() : undefined,
      qrToken: mode === 'qrToken' || (mode === 'ticketCode' && queryVal.trim().startsWith('M1.')) ? queryVal.trim() : undefined,
      reason: reason.trim(),
    }, lookupOperator),
  });
  const resetLookup = lookupMut.reset;
  const readLookupQr = useCallback((token: string) => {
    setQueryVal(token); setMode('qrToken'); setLookupCamera(false); resetLookup();
  }, [resetLookup]);
  const lookupLocked = lookupMut.isPending || lookupImageBusy || lookupCamera;
  const ticket = lookupMut.data;
  const noTicket = (lookupMut.error as ApiError | null)?.code === 'TICKET_NOT_FOUND';

  const getChangeMut = useMutation({
    mutationFn: () => ticketChangeApi.get(changeId.trim()),
    onSuccess: setChangeReq,
    onError: (err: Error) => message.error(err.message),
  });

  const approveChangeMut = useMutation({
    mutationFn: () => ticketChangeApi.approve(changeId.trim(), changeReason.trim()),
    onSuccess: (res) => { setChangeReq(res); message.success('Đã duyệt & áp dụng đổi vé (mã QR cũ đã thu hồi).'); },
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <section className="page-wrap workspace-page staff-gate-page staff-lookup-page">
      <header className="staff-gate-heading">
        <div className="eyebrow">NHÂN VIÊN NHÀ GA</div>
        <h1>Tra cứu và đổi vé</h1>
        <p>Tra cứu thông tin hành khách hoặc kiểm tra yêu cầu đổi vé do sự cố. Mỗi thao tác cần ghi rõ lý do.</p>
      </header>
      <div className="staff-tools-layout">
        <Card className="staff-gate-panel" title={<h2>Tra cứu vé</h2>}>
          <Form layout="vertical" component="div" className="staff-gate-form">
            <Form.Item label="Cách tra cứu" htmlFor="staff-lookup-mode">
            <Select id="staff-lookup-mode" value={mode} aria-label="Cách tra cứu" disabled={lookupLocked}
              onChange={(value) => { setMode(value); setQueryVal(''); lookupMut.reset(); }} options={[
              { value: 'ticketCode', label: 'Mã vé' },
              { value: 'qrToken', label: 'Mã QR' },
              { value: 'phone', label: 'Số điện thoại' },
            ]} />
            </Form.Item>
            <Form.Item label={mode === 'phone' ? 'Số điện thoại hành khách' : mode === 'qrToken' ? 'Mã QR vé' : 'Mã vé'} htmlFor="staff-lookup-query" required>
            <div className="staff-gate-qr-row">
            <Input id="staff-lookup-query" value={queryVal} aria-label={mode === 'phone' ? 'Số điện thoại hành khách cần tra cứu' : mode === 'qrToken' ? 'Mã QR vé cần tra cứu' : 'Mã vé cần tra cứu'} disabled={lookupLocked}
              maxLength={mode === 'phone' ? 30 : 512} autoComplete="off"
              onChange={(e) => { setQueryVal(e.target.value); lookupMut.reset(); }}
              placeholder={mode === 'phone' ? 'Nhập số điện thoại…' : mode === 'qrToken' ? 'Quét hoặc nhập mã QR vé…' : 'Nhập mã vé…'} />
            {mode !== 'phone' && <>
              <Button disabled={lookupLocked} onClick={() => { setQueryVal(''); lookupMut.reset(); setLookupCamera(true); }}>Camera tra cứu vé</Button>
              <GateQrImagePicker label="Chọn ảnh QR tra cứu" disabled={lookupLocked} onRead={readLookupQr} onBusyChange={setLookupImageBusy} />
            </>}
            </div>
            </Form.Item>
            {lookupCamera && <div className="staff-gate-camera"><GateCamera onRead={readLookupQr} onClose={() => setLookupCamera(false)} /></div>}
            <Form.Item label="Lý do tra cứu" htmlFor="staff-lookup-reason" required extra="Lý do được lưu vào nhật ký để kiểm tra khi cần.">
            <Input.TextArea id="staff-lookup-reason" rows={3} value={reason} aria-label="Lý do kiểm toán tra cứu vé" disabled={lookupMut.isPending} maxLength={1000}
              onChange={(e) => { setReason(e.target.value); lookupMut.reset(); }} placeholder="Lý do kiểm toán (bắt buộc)" />
            </Form.Item>
            <div className="staff-gate-actions">
            <Button type="primary" loading={lookupMut.isPending} disabled={lookupLocked || !lookupOperator || !queryVal.trim() || !reason.trim()} onClick={() => lookupMut.mutate()}>
              Tra cứu vé
            </Button>
            <p>Quét QR hoặc nhập mã, điền lý do rồi bấm tra cứu. Thao tác này không ghi nhận lượt vào/ra.</p>
            </div>
            {!lookupOperator && <Alert showIcon type={lookupStations.isError ? 'warning' : 'info'}
              title={lookupStations.isPending ? 'Đang tải đơn vị vận hành…' : 'Chưa xác định được đơn vị vận hành. Vui lòng tải lại.'}
              action={!lookupStations.isPending && <Button onClick={() => void lookupStations.refetch()}>Tải lại đơn vị</Button>} />}
            {lookupMut.error && <Alert showIcon type={noTicket ? 'info' : 'error'}
              title={noTicket ? 'Không tìm thấy vé phù hợp.' : gateError(lookupMut.error)} />}
            {ticket && (
              <section className="staff-tool-result" aria-label="Kết quả tra cứu vé" aria-live="polite">
                <h3>Thông tin vé</h3>
                <Descriptions bordered size="small" column={1}>
                  <Descriptions.Item label="Mã định danh vé">{ticket.ticketId}</Descriptions.Item>
                  <Descriptions.Item label="Mã vé">{ticket.ticketCode}</Descriptions.Item>
                  <Descriptions.Item label="Trạng thái"><Tag>{ticket.status}</Tag></Descriptions.Item>
                  <Descriptions.Item label="Hành khách">{ticket.passengerName || '—'}</Descriptions.Item>
                </Descriptions>
                <Link className="button button-primary" to="/staff/gate/qr-support" state={{ ticketId: ticket.ticketId }}>Hỗ trợ QR cho vé này</Link>
              </section>
            )}
          </Form>
        </Card>

        <Card className="staff-gate-panel" title={<h2>Duyệt yêu cầu đổi vé</h2>}>
          <Form layout="vertical" component="div" className="staff-gate-form">
            <p className="staff-tool-note">Nhập mã định danh của yêu cầu đổi vé để xem thông tin trước khi duyệt.</p>
            <Form.Item label="Mã yêu cầu đổi vé" htmlFor="staff-change-id" required>
            <div className="staff-gate-qr-row">
              <Input id="staff-change-id" value={changeId} aria-label="Mã yêu cầu đổi vé" onChange={(e) => setChangeId(e.target.value)} placeholder="Nhập mã định danh yêu cầu" />
              <Button disabled={!changeId.trim()} loading={getChangeMut.isPending} onClick={() => getChangeMut.mutate()}>Xem yêu cầu</Button>
            </div>
            </Form.Item>
            {changeReq && (
              <section className="staff-tool-result" aria-label="Thông tin yêu cầu đổi vé" aria-live="polite">
                <h3>Thông tin yêu cầu</h3>
                <Descriptions bordered size="small" column={1}>
                  <Descriptions.Item label="Mã yêu cầu">{changeReq.requestCode || changeReq.id}</Descriptions.Item>
                  <Descriptions.Item label="Trạng thái"><Tag>{changeReq.status}</Tag></Descriptions.Item>
                  <Descriptions.Item label="Ngày mới">{changeReq.requestedServiceDate}</Descriptions.Item>
                  <Descriptions.Item label="Lý do">{changeReq.reasonType}</Descriptions.Item>
                </Descriptions>
                <Form.Item label="Lý do duyệt" htmlFor="staff-change-reason" required>
                  <Input.TextArea id="staff-change-reason" rows={3} value={changeReason} aria-label="Lý do duyệt yêu cầu đổi vé" onChange={(e) => setChangeReason(e.target.value)} placeholder="Nhập lý do duyệt yêu cầu" />
                </Form.Item>
                <Button type="primary" loading={approveChangeMut.isPending} disabled={!changeReason.trim()} onClick={() => approveChangeMut.mutate()}>
                  Duyệt &amp; Áp dụng đổi vé
                </Button>
              </section>
            )}
          </Form>
        </Card>
      </div>
    </section>
  );
}

/** /staff/gate/qr-support — Verified QR Support (DISPLAY / REPLACE via EMAIL or DOCUMENT). */
export function StaffQrSupportWorkspace() {
  const location = useLocation();
  const lookupTicketId = (location.state as { ticketId?: string } | null)?.ticketId;
  const [ticketId, setTicketId] = useState(() => lookupTicketId && isGuid(lookupTicketId) ? lookupTicketId : '');
  const [action, setAction] = useState<GateQrChallengeRequest['action']>('DISPLAY');
  const [method, setMethod] = useState<'EMAIL' | 'DOCUMENT'>('EMAIL');
  const [fullName, setFullName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [reason, setReason] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [evidenceRef, setEvidenceRef] = useState('');
  const [noEmailAccess, setNoEmailAccess] = useState(false);
  const [documentMatchesProfile, setDocumentMatchesProfile] = useState(false);
  const [challenge, setChallenge] = useState<GateQrReceipt | null>(null);
  const [verification, setVerification] = useState<GateQrReceipt | null>(null);

  type Attempt = Pick<GateQrChallengeRequest, 'requestId' | 'operationId'>;
  const identity = { action, fullName: fullName.trim(), birthDate, reason: reason.trim() };
  const newAttempt = (operationId = createIdempotencyKey()): Attempt => ({ operationId, requestId: createIdempotencyKey() });
  const chalMut = useMutation({
    gcTime: 0,
    mutationFn: (attempt: Attempt) => gateApi.createQrChallenge(ticketId.trim(), { ...identity, ...attempt }),
    onSuccess: setChallenge,
    onError: (error) => { if (!uncertain(error)) setChallenge(null); },
  });
  function showVerification(receipt: GateQrReceipt) {
    setVerification(receipt);
    if (receipt.status !== 'Pending') setEmailCode('');
  }
  const supMut = useMutation({
    gcTime: 0,
    mutationFn: (attempt: Attempt) => gateApi.requestQrSupport(ticketId.trim(), {
      ...identity, ...attempt,
      ...(method === 'EMAIL'
        ? { verificationMethod: 'EMAIL', challengeId: challenge?.challengeId ?? '', emailCode: emailCode.trim() }
        : { verificationMethod: 'DOCUMENT', noEmailAccess, documentMatchesProfile, evidenceReference: evidenceRef.trim() }),
    }),
    onSuccess: showVerification,
    onError: (error) => {
      if (uncertain(error)) return;
      setVerification(null);
      setEmailCode('');
    },
  });
  const receiptMut = useMutation({
    gcTime: 0,
    mutationFn: gateApi.getQrReceipt,
    onSuccess: (receipt) => {
      if (receipt.status === 'Pending') return;
      if (receipt.requestId === supMut.variables?.requestId) {
        supMut.reset();
        showVerification(receipt);
      } else {
        chalMut.reset();
        setChallenge(receipt);
      }
    },
  });

  const awaitingAccess = verification?.status === 'Pending' || uncertain(supMut.error);
  const awaitingChallenge = challenge?.status === 'Pending' || uncertain(chalMut.error);
  const pending = awaitingAccess ? supMut.variables : awaitingChallenge ? chalMut.variables : undefined;
  const busy = chalMut.isPending || supMut.isPending || receiptMut.isPending;
  const locked = busy || Boolean(pending);
  const ready = verification?.status === 'READY';
  const hasIdentity = Boolean(isGuid(ticketId.trim()) && identity.fullName && birthDate && identity.reason);
  const canVerify = method === 'EMAIL'
    ? Boolean(challenge?.challengeId && challenge.deliveryStatus !== 'FAILED' && /^\d{6}$/.test(emailCode.trim()))
    : Boolean(noEmailAccess && documentMatchesProfile && evidenceRef.trim());
  const qrError = receiptMut.error ?? supMut.error ?? chalMut.error;

  function edit<T>(setter: (value: T) => void, value: T) {
    setter(value);
    setChallenge(null);
    setVerification(null);
    setEmailCode('');
    setEvidenceRef('');
    setNoEmailAccess(false);
    setDocumentMatchesProfile(false);
    chalMut.reset();
    supMut.reset();
    receiptMut.reset();
  }
  function startChallenge() {
    receiptMut.reset();
    supMut.reset();
    setChallenge(null);
    setVerification(null);
    setEmailCode('');
    chalMut.mutate(newAttempt());
  }
  function verify() {
    receiptMut.reset();
    setVerification(null);
    supMut.mutate(newAttempt(method === 'EMAIL' ? challenge?.operationId : undefined));
  }

  return (
    <section className="page-wrap workspace-page staff-gate-page staff-qr-page">
      <header className="staff-gate-heading">
        <div className="eyebrow">NHÂN VIÊN NHÀ GA</div>
        <h1>Hỗ trợ mã QR</h1>
        <p>Kiểm tra thông tin hành khách và xác minh danh tính trước khi hiển thị hoặc cấp lại mã QR.</p>
      </header>
      <div className="staff-gate-layout">
      <Card className="staff-gate-panel" title={<h2>Thông tin và xác minh</h2>}>
        <Form layout="vertical" component="div" className="staff-gate-form">
          <section className="staff-gate-section" aria-labelledby="staff-qr-ticket-title">
            <h3 id="staff-qr-ticket-title"><span>01</span> Vé cần hỗ trợ</h3>
            <Form.Item label="Mã định danh vé" htmlFor="staff-qr-ticket" required extra="Mã được điền sẵn khi chuyển từ kết quả tra cứu vé.">
              <Input id="staff-qr-ticket" value={ticketId} aria-label="Mã vé cần hỗ trợ QR" disabled={locked} onChange={(e) => edit(setTicketId, e.target.value)} placeholder="Nhập mã định danh vé" />
            </Form.Item>
            <Form.Item label="Thao tác hỗ trợ" htmlFor="staff-qr-action">
            <Select id="staff-qr-action" value={action} disabled={locked} aria-label="Thao tác với QR" onChange={(value) => edit(setAction, value)} options={[
              { value: 'DISPLAY', label: 'Hiển thị QR hiện tại' },
              { value: 'REPLACE', label: 'Cấp lại QR và thu hồi mã cũ' },
            ]} />
            </Form.Item>
            {action === 'REPLACE' && <Alert type="warning" showIcon title="Mã QR cũ sẽ hết hiệu lực sau khi cấp lại thành công." />}
          </section>
          <section className="staff-gate-section" aria-labelledby="staff-qr-passenger-title">
            <h3 id="staff-qr-passenger-title"><span>02</span> Thông tin hành khách</h3>
            <div className="staff-gate-fields">
              <Form.Item label="Họ tên hành khách" htmlFor="staff-qr-name" required>
                <Input id="staff-qr-name" value={fullName} aria-label="Họ tên hành khách" disabled={locked} maxLength={200} onChange={(e) => edit(setFullName, e.target.value)} placeholder="Họ tên hành khách *" />
              </Form.Item>
              <Form.Item label="Ngày sinh" htmlFor="staff-qr-birth-date" required>
                <Input id="staff-qr-birth-date" type="date" aria-label="Ngày sinh hành khách" value={birthDate} disabled={locked} onChange={(e) => edit(setBirthDate, e.target.value)} />
              </Form.Item>
            </div>
            <Form.Item label="Lý do hỗ trợ" htmlFor="staff-qr-reason" required>
              <Input.TextArea id="staff-qr-reason" rows={3} value={reason} aria-label="Lý do hỗ trợ QR" disabled={locked} maxLength={1000} onChange={(e) => edit(setReason, e.target.value)} placeholder="Lý do hỗ trợ QR *" />
            </Form.Item>
          </section>
          <section className="staff-gate-section" aria-labelledby="staff-qr-verification-title">
          <h3 id="staff-qr-verification-title"><span>03</span> Xác minh danh tính</h3>
          <Form.Item label="Phương thức xác minh" htmlFor="staff-qr-method">
            <Select id="staff-qr-method" value={method} disabled={locked} aria-label="Cách xác minh QR" onChange={(value) => edit(setMethod, value)} options={[
              { value: 'EMAIL', label: 'Xác minh qua email OTP' },
              { value: 'DOCUMENT', label: 'Xác minh qua giấy tờ tùy thân' },
            ]} />
          </Form.Item>
          {method === 'EMAIL' ? (
            <>
              <div className="staff-qr-otp-send">
                <p className="staff-tool-note">Gửi mã đến email đã đăng ký của hành khách, sau đó nhập mã họ cung cấp.</p>
                <Button loading={chalMut.isPending} disabled={!hasIdentity || locked || ready} onClick={startChallenge}>Gửi OTP tới email khách</Button>
              </div>
              <Form.Item label="Mã OTP 6 số" htmlFor="staff-qr-otp" required>
                <Input id="staff-qr-otp" value={emailCode} aria-label="Mã OTP xác minh của hành khách" disabled={!challenge?.challengeId || locked || ready} onChange={(e) => setEmailCode(e.target.value)}
                  inputMode="numeric" autoComplete="off" maxLength={6} placeholder="Nhập OTP 6 số khách cung cấp" />
              </Form.Item>
              {challenge?.status === 'QUEUED' && !ready && <Alert
                type={challenge.deliveryStatus === 'FAILED' ? 'error' : 'info'}
                title={challenge.deliveryStatus === 'FAILED' ? 'Gửi OTP thất bại. Hãy gửi lại hoặc đối chiếu giấy tờ.' :
                  challenge.deliveryStatus === 'ACCEPTED' ? 'Hệ thống email đã nhận yêu cầu gửi OTP.' : 'OTP đang chờ gửi. Nhập mã khi hành khách nhận được.'}
                action={<Button disabled={locked} onClick={() => receiptMut.mutate(challenge.requestId)}>Kiểm tra gửi OTP</Button>} />}
            </>
          ) : (
            <>
              <label className="staff-tool-checkbox">
                <input type="checkbox" checked={noEmailAccess} disabled={locked || ready} onChange={(e) => setNoEmailAccess(e.target.checked)} />
                <span>Hành khách không thể truy cập email</span>
              </label>
              <label className="staff-tool-checkbox">
                <input type="checkbox" checked={documentMatchesProfile} disabled={locked || ready} onChange={(e) => setDocumentMatchesProfile(e.target.checked)} />
                <span>Đã đối chiếu giấy tờ với hồ sơ</span>
              </label>
              <Form.Item label="Mã tham chiếu bằng chứng" htmlFor="staff-qr-evidence" required>
              <Input id="staff-qr-evidence" value={evidenceRef} aria-label="Mã tham chiếu bằng chứng nội bộ" disabled={locked || ready} maxLength={1000}
                onChange={(e) => setEvidenceRef(e.target.value)} placeholder="Mã tham chiếu bằng chứng nội bộ" />
              </Form.Item>
            </>
          )}
          </section>
          <div className="staff-gate-actions">
          <Button type="primary" loading={supMut.isPending} disabled={!hasIdentity || !canVerify || locked || ready} onClick={verify}>
            {action === 'REPLACE' ? 'Xác thực và cấp lại QR' : 'Xác thực và hiển thị QR'}
          </Button>
          </div>
        </Form>
      </Card>
      <Card className="staff-gate-panel" title={<h2>Kết quả hỗ trợ QR</h2>}>
        <div className="staff-tool-result-stack" aria-live="polite">
          {!pending && !qrError && !verification && <div className="staff-gate-empty">
            <span className="staff-gate-empty-symbol" aria-hidden="true"><QrcodeOutlined /></span>
            <h3>Chưa có mã QR</h3>
            <p>Hoàn tất thông tin và xác minh danh tính. Mã QR được phép hiển thị sẽ xuất hiện tại đây.</p>
          </div>}
          {pending && <Alert type="warning" title="Chưa xác nhận được kết quả hỗ trợ QR."
            action={<Space wrap>
              <Button loading={receiptMut.isPending} disabled={busy} onClick={() => receiptMut.mutate(pending.requestId)}>Tra kết quả</Button>
              <Button disabled={busy} onClick={() => {
                receiptMut.reset();
                (awaitingAccess ? supMut : chalMut).mutate(pending);
              }}>Gửi lại cùng yêu cầu</Button>
            </Space>} />}
          {qrError && (!pending || receiptMut.isError) && <Alert type="error" showIcon
            title={pending && (qrError as ApiError).status === 404 ? 'Chưa có kết quả. Hãy gửi lại cùng yêu cầu.' : gateError(qrError)} />}
          {verification?.status === 'DENIED' && <Alert type="error" title="Xác minh thất bại. Kiểm tra lại thông tin khách cung cấp." />}
          {ready && <>
            <div className="staff-qr-image"><VerifiedQrImage key={verification.requestId} receipt={verification} /></div>
            <Button onClick={() => edit(setTicketId, ticketId)}>Đóng ảnh QR</Button>
          </>}
        </div>
      </Card>
      </div>
    </section>
  );
}
function VerifiedQrImage({ receipt }: { receipt: GateQrReceipt }) {
  const [image, setImage] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    void gateApi.getQrImage(receipt.requestId, controller.signal).then((blob) => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setImage(objectUrl);
      if (receipt.expiresAt) expiryTimer = setTimeout(() => {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = undefined;
        setImage('');
        setError('Phiên xem QR đã hết hạn.');
      }, Math.max(0, Date.parse(receipt.expiresAt) - Date.now()));
    }).catch(() => {
      if (!controller.signal.aborted) setError('Không tải được ảnh QR đã xác thực.');
    });
    return () => {
      controller.abort();
      clearTimeout(expiryTimer);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [receipt.requestId, receipt.expiresAt, attempt]);

  return <>
    <Alert type="success" title={receipt.code === 'QR_REPLACED' ? 'Đã cấp lại QR. Mã cũ hết hiệu lực.' : 'Đã xác minh vé.'} />
    {image && <img className="metro-qr" src={image} alt="Mã QR xác thực" />}
    {error && <Alert type="error" title={error} action={<Button onClick={() => {
      setError('');
      setAttempt((value) => value + 1);
    }}>Tải lại ảnh QR</Button>} />}
    {!image && !error && <span role="status">Đang tải ảnh QR…</span>}
  </>;
}
