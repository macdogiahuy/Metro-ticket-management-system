import { useCallback, useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { Alert, Button, Card, Descriptions, Divider, Input, Select, Space, Tag } from 'antd';
import { message } from '../../lib/antd-feedback';
import { gateApi, metroApi, ticketChangeApi, type ApiError } from '../../api/endpoints';
import type { GateQrChallengeRequest, GateQrReceipt, GateScanResult } from '../../api/types';
import { createIdempotencyKey } from '../../lib/axios';
import { GateCamera } from './GateCamera';

const isGuid = (value: string) => /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value) &&
  value !== '00000000-0000-0000-0000-000000000000';
const uncertain = (error: Error | null) => {
  const status = (error as ApiError | null)?.status;
  return status === 0 || (status !== undefined && status >= 500);
};
const gateError = (error: Error) => {
  const { status, code } = error as ApiError;
  if (status === 401 || status === 403) return 'Phiên hết hạn hoặc tài khoản không có quyền thực hiện.';
  if (status === 429) return 'Đã yêu cầu quá nhiều lần. Vui lòng thử lại sau.';
  if (uncertain(error)) return 'Chưa xác nhận được kết quả. Kiểm tra kết nối rồi thử lại.';
  return code && /^[A-Z][A-Z0-9_]+$/.test(code) ? `Yêu cầu chưa thành công (${code}).` : 'Yêu cầu chưa thành công. Kiểm tra thông tin và thử lại.';
};
const pendingResult = (requestId: string): GateScanResult => ({
  requestId, decision: 'Pending', reasonCode: 'GATE_RESULT_UNCONFIRMED',
});

/** /staff/gate — Online-only Gate Scanner (Single & Guardian+Child Pair) + Exception Resolution. */
export function GateScannerWorkspace() {
  const stationsRes = useQuery({ queryKey: ['stations'], queryFn: () => metroApi.stations() });
  const stations = stationsRes.data?.stations ?? [];
  const [stationId, setStationId] = useState('');
  const [deviceCode, setDeviceCode] = useState('GATE-CL-01');
  const [action, setAction] = useState<'ENTRY' | 'EXIT'>('ENTRY');
  const [plannedTripId, setPlannedTripId] = useState('');
  const [direction, setDirection] = useState<number>(0);
  const [pairMode, setPairMode] = useState(false);
  const [qrToken1, setQrToken1] = useState('');
  const [qrToken2, setQrToken2] = useState('');
  const [cameraTarget, setCameraTarget] = useState<1 | 2 | null>(null);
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
  const [entryDirection, setEntryDirection] = useState(0);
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
      setQrToken1('');
      setQrToken2('');
      setResAction(result.decision === 'Allow' ? 'UNDO_SCAN' : 'ESCALATE');
    }
  }

  const scanMut = useMutation({
    gcTime: 0,
    mutationFn: (requestId: string) =>
      gateApi.scan(requestId, {
        stationId,
        deviceCode: deviceCode.trim(),
        action,
        plannedTripId: action === 'ENTRY' ? plannedTripId.trim() : undefined,
        direction: action === 'ENTRY' ? direction : undefined,
        qrTokens: pairMode ? [qrToken1.trim(), qrToken2.trim()] : [qrToken1.trim()],
        pairPresentConfirmed: pairMode,
      }),
    onSuccess: showScan,
    onError: (error, requestId) => { if (uncertain(error)) showScan(pendingResult(requestId)); },
  });

  const recoverMut = useMutation({
    mutationFn: (requestId: string) => gateApi.getScan(requestId),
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
    }),
    onSuccess: setResolution,
    onError: (error, requestId) => { if (uncertain(error)) setResolution(pendingResult(requestId)); },
  });

  const result = resolution ?? scanResult;
  const pending = result?.decision === 'Pending' ? result : null;
  const busy = scanMut.isPending || recoverMut.isPending || resolveMut.isPending;
  const locked = busy || Boolean(pending);
  const scanError = recoverMut.error ?? resolveMut.error ?? scanMut.error;
  const canScan = Boolean(stationId && deviceCode.trim() && qrToken1.trim() &&
    (action === 'EXIT' || isGuid(plannedTripId.trim())) &&
    (!pairMode || (qrToken2.trim() && qrToken1.trim() !== qrToken2.trim())));
  const canResolve = Boolean(stationId && resReason.trim() && resEvidence.trim() &&
    (resAction === 'ESCALATE' || identityVerified) &&
    (resAction !== 'UNDO_SCAN' || notTravelled) &&
    (resAction !== 'SUPPLY_ENTRY_AND_EXIT' || (provenEnteredAt && entryStationId && isGuid(entryTripId.trim()))));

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
    setEntryDirection(0);
    scanMut.mutate(createIdempotencyKey());
  }

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">NHÂN VIÊN NHÀ GA · ONLINE-ONLY VALIDATION</div>
      <h1>Soát vé tại cổng (Gate Terminal)</h1>
      <div className="vm-two-col">
        <Card title="Cấu hình cổng và quét QR">
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            {stationsRes.isError && <Alert type="error" title="Không tải được danh sách ga."
              action={<Button onClick={() => void stationsRes.refetch()}>Thử lại</Button>} />}
            <Select value={stationId || undefined} onChange={setStationId} placeholder="Chọn nhà ga *" aria-label="Nhà ga"
              loading={stationsRes.isPending} disabled={locked} options={stationOptions} />
            <div className="vm-two-col-tight">
              <Input value={deviceCode} aria-label="Mã thiết bị" disabled={locked} maxLength={80} onChange={(e) => setDeviceCode(e.target.value)} placeholder="Mã thiết bị (≤80)" />
              <Select value={action} disabled={locked} onChange={setAction} aria-label="Cổng vào hoặc ra" options={[{ value: 'ENTRY', label: 'Cổng vào (ENTRY)' }, { value: 'EXIT', label: 'Cổng ra (EXIT)' }]} />
            </div>
            {action === 'ENTRY' && (
              <div className="vm-two-col-tight">
                <Input value={plannedTripId} aria-label="Mã chuyến dự kiến cho cổng vào" disabled={locked} onChange={(e) => setPlannedTripId(e.target.value)} placeholder="Planned Trip ID (ENTRY)" />
                <Select value={direction} disabled={locked} onChange={setDirection} aria-label="Chiều chuyến" options={[{ value: 0, label: 'Chiều đi (0)' }, { value: 1, label: 'Chiều về (1)' }]} />
              </div>
            )}
            <label className="vm-checkbox">
              <input type="checkbox" checked={pairMode} disabled={locked || Boolean(cameraTarget)} onChange={(e) => {
                setPairMode(e.target.checked);
                if (!e.target.checked) setQrToken2('');
              }} />
              <span>Chế độ cặp Người giám hộ + Trẻ &lt; 6 tuổi (2 mã QR + xác nhận đi cùng)</span>
            </label>
            <Space.Compact style={{ width: '100%' }}>
              <Input value={qrToken1} aria-label="Mã QR vé chính" disabled={locked} maxLength={512} autoComplete="off" onChange={(e) => setQrToken1(e.target.value)} onPressEnter={submitScan} placeholder="Mã QR vé chính (hoặc quét bằng máy đọc)" />
              <Button disabled={locked || Boolean(cameraTarget)} onClick={() => setCameraTarget(1)}>Camera vé chính</Button>
            </Space.Compact>
            {pairMode && <Space.Compact style={{ width: '100%' }}>
              <Input value={qrToken2} aria-label="Mã QR vé trẻ dưới 6 tuổi" disabled={locked} maxLength={512} autoComplete="off" onChange={(e) => setQrToken2(e.target.value)} onPressEnter={submitScan} placeholder="Mã QR vé Trẻ < 6 tuổi" />
              <Button disabled={locked || Boolean(cameraTarget)} onClick={() => setCameraTarget(2)}>Camera vé trẻ</Button>
            </Space.Compact>}
            {cameraTarget && <GateCamera onRead={readCamera} onClose={closeCamera} />}
            <Space wrap>
              <Button type="primary" loading={scanMut.isPending} disabled={locked || !canScan || Boolean(cameraTarget)} onClick={submitScan}>
                Quét &amp; Xác thực
              </Button>
              {pending && <>
                <Button disabled={busy} loading={recoverMut.isPending} onClick={() => recoverMut.mutate(pending.requestId)}>Khôi phục kết quả</Button>
                <Button disabled={busy} onClick={() => {
                  recoverMut.reset();
                  (resolution ? resolveMut : scanMut).mutate(pending.requestId);
                }}>Gửi lại cùng yêu cầu</Button>
              </>}
            </Space>
          </Space>
        </Card>

        <Card title="Quyết định cổng và xử lý ngoại lệ">
          {scanError && (!pending || recoverMut.isError || !uncertain(scanError)) && <Alert type="error" showIcon title={gateError(scanError)} />}
          {result ? (
            <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
              <Alert
                type={result.decision === 'Allow' ? 'success' : result.decision === 'Pending' ? 'warning' : 'error'}
                showIcon
                title={`${resolution ? 'XỬ LÝ NGOẠI LỆ' : 'QUYẾT ĐỊNH'}: ${result.decision.toUpperCase()}`}
                description={pending ? 'Chưa xác nhận được kết quả. Hãy khôi phục trước khi quét tiếp.' : result.reasonCode}
              />
              {scanResult && !resolution && !pending && (
                <>
                  <Divider>Xử lý ngoại lệ</Divider>
                  <Select value={resAction} disabled={locked} onChange={setResAction} aria-label="Cách xử lý ngoại lệ" style={{ width: '100%' }} options={[
                    { value: 'ESCALATE', label: 'Chuyển quản trị viên' },
                    ...(scanResult.decision === 'Allow' ? [{ value: 'UNDO_SCAN', label: 'Hoàn tác lượt quét nhầm' }] :
                      scanResult.passages?.length ? [
                        { value: 'CLOSE_JOURNEY', label: 'Đóng hành trình' },
                        { value: 'SUPPLY_ENTRY_AND_EXIT', label: 'Bổ sung lượt vào và ra' },
                      ] : []),
                    { value: 'CLOSE_SUPPORT', label: 'Đóng hỗ trợ' },
                  ]} />
                  <Input value={resEvidence} aria-label="Mã bằng chứng xử lý ngoại lệ" disabled={locked} maxLength={1000} onChange={(e) => setResEvidence(e.target.value)} placeholder="Mã bằng chứng nội bộ (CCTV / Biên bản)" />
                  <Input.TextArea value={resReason} aria-label="Lý do xử lý ngoại lệ" disabled={locked} maxLength={1000} onChange={(e) => setResReason(e.target.value)} placeholder="Lý do xử lý (≤ 1000 ký tự)" rows={2} />
                  {resAction !== 'ESCALATE' && <label className="vm-checkbox">
                    <input type="checkbox" checked={identityVerified} disabled={locked} onChange={(e) => setIdentityVerified(e.target.checked)} />
                    <span>Đã xác minh danh tính hành khách</span>
                  </label>}
                  {resAction === 'UNDO_SCAN' && <label className="vm-checkbox">
                    <input type="checkbox" checked={notTravelled} disabled={locked} onChange={(e) => setNotTravelled(e.target.checked)} />
                    <span>Hành khách chưa thực hiện lượt đi này</span>
                  </label>}
                  {resAction === 'SUPPLY_ENTRY_AND_EXIT' && <>
                    <label>Thời điểm vào theo bằng chứng (UTC+7)
                      <Input type="datetime-local" value={provenEnteredAt} aria-label="Thời điểm vào theo bằng chứng" disabled={locked} onChange={(e) => setProvenEnteredAt(e.target.value)} />
                    </label>
                    <Select value={entryStationId || undefined} disabled={locked} onChange={setEntryStationId} placeholder="Ga vào theo bằng chứng" aria-label="Ga vào theo bằng chứng" options={stationOptions} />
                    <Input value={entryTripId} aria-label="Mã chuyến vào theo bằng chứng" disabled={locked} onChange={(e) => setEntryTripId(e.target.value)} placeholder="Mã chuyến vào theo bằng chứng" />
                    <Select value={entryDirection} disabled={locked} onChange={setEntryDirection} aria-label="Chiều chuyến vào theo bằng chứng" options={[{ value: 0, label: 'Chiều đi (0)' }, { value: 1, label: 'Chiều về (1)' }]} />
                  </>}
                  <Button type="primary" danger disabled={!canResolve || locked || Boolean(cameraTarget)} loading={resolveMut.isPending}
                    onClick={() => { recoverMut.reset(); resolveMut.mutate(createIdempotencyKey()); }}>Gửi xử lý ngoại lệ</Button>
                </>
              )}
            </Space>
          ) : (
            !scanError && <Alert type="info" showIcon title={scanMut.isPending ? 'Đang xác thực vé…' : 'Chưa có kết quả quét'} />
          )}
        </Card>
      </div>
    </section>
  );
}

/** /staff/lookup — Audited Ticket Lookup (XOR ticketCode vs phone) + Ticket Change Approval by ID. */
export function StaffLookupWorkspace() {
  const [mode, setMode] = useState<'ticketCode' | 'phone'>('ticketCode');
  const [queryVal, setQueryVal] = useState('');
  const [reason, setReason] = useState('');

  const [changeId, setChangeId] = useState('');
  const [changeReason, setChangeReason] = useState('');
  const [changeReq, setChangeReq] = useState<Awaited<ReturnType<typeof ticketChangeApi.get>> | null>(null);

  const lookupMut = useMutation({
    gcTime: 0,
    mutationFn: () => gateApi.lookup({
      ticketCode: mode === 'ticketCode' ? queryVal.trim() : undefined,
      phone: mode === 'phone' ? queryVal.trim() : undefined,
      reason: reason.trim(),
    }),
  });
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
    <section className="page-wrap workspace-page">
      <div className="eyebrow">NHÂN VIÊN NHÀ GA · TRA CỨU &amp; ĐỔI VÉ</div>
      <h1>Tra cứu vé có kiểm toán &amp; Duyệt đổi vé sự cố</h1>
      <div className="vm-two-col">
        <Card title="1. Tra cứu vé (POST /api/v1/gate/lookup)">
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            <Select value={mode} aria-label="Cách tra cứu" disabled={lookupMut.isPending}
              onChange={(value) => { setMode(value); setQueryVal(''); lookupMut.reset(); }} options={[
              { value: 'ticketCode', label: 'Tra cứu theo Mã vé (ticketCode)' },
              { value: 'phone', label: 'Tra cứu theo SĐT 9–10 số (phone)' },
            ]} />
            <Input value={queryVal} aria-label={mode === 'ticketCode' ? 'Mã vé cần tra cứu' : 'Số điện thoại hành khách cần tra cứu'} disabled={lookupMut.isPending}
              onChange={(e) => { setQueryVal(e.target.value); lookupMut.reset(); }}
              placeholder={mode === 'ticketCode' ? 'Nhập mã vé…' : 'Nhập số điện thoại…'} />
            <Input value={reason} aria-label="Lý do kiểm toán tra cứu vé" disabled={lookupMut.isPending} maxLength={1000}
              onChange={(e) => { setReason(e.target.value); lookupMut.reset(); }} placeholder="Lý do kiểm toán (bắt buộc)" />
            <Button type="primary" loading={lookupMut.isPending} disabled={!queryVal.trim() || !reason.trim()} onClick={() => lookupMut.mutate()}>
              Tra cứu (không hiển thị QR)
            </Button>
            {lookupMut.error && <Alert showIcon type={noTicket ? 'info' : 'error'}
              title={noTicket ? 'Không tìm thấy vé phù hợp.' : gateError(lookupMut.error)} />}
            {ticket && (
              <>
                <Descriptions bordered size="small" column={1}>
                  <Descriptions.Item label="Ticket ID">{ticket.ticketId}</Descriptions.Item>
                  <Descriptions.Item label="Mã vé">{ticket.ticketCode}</Descriptions.Item>
                  <Descriptions.Item label="Trạng thái"><Tag>{ticket.status}</Tag></Descriptions.Item>
                  <Descriptions.Item label="Hành khách">{ticket.passengerName || '—'}</Descriptions.Item>
                </Descriptions>
                <Link to="/staff/gate/qr-support" state={{ ticketId: ticket.ticketId }}>Hỗ trợ QR cho vé này</Link>
              </>
            )}
          </Space>
        </Card>

        <Card title="2. Duyệt yêu cầu đổi vé theo Request ID (Chỉ hỗ trợ Duyệt)">
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            <Space.Compact style={{ width: '100%' }}>
              <Input value={changeId} aria-label="Mã yêu cầu đổi vé" onChange={(e) => setChangeId(e.target.value)} placeholder="Nhập Ticket Change Request ID" />
              <Button loading={getChangeMut.isPending} onClick={() => getChangeMut.mutate()}>Tải</Button>
            </Space.Compact>
            {changeReq && (
              <>
                <Descriptions bordered size="small" column={1}>
                  <Descriptions.Item label="Mã yêu cầu">{changeReq.requestCode || changeReq.id}</Descriptions.Item>
                  <Descriptions.Item label="Trạng thái"><Tag>{changeReq.status}</Tag></Descriptions.Item>
                  <Descriptions.Item label="Ngày mới">{changeReq.requestedServiceDate}</Descriptions.Item>
                  <Descriptions.Item label="Lý do">{changeReq.reasonType}</Descriptions.Item>
                </Descriptions>
                <Input value={changeReason} aria-label="Lý do duyệt yêu cầu đổi vé" onChange={(e) => setChangeReason(e.target.value)} placeholder="Lý do duyệt (decisionReason *)" />
                <Button type="primary" loading={approveChangeMut.isPending} disabled={!changeReason.trim()} onClick={() => approveChangeMut.mutate()}>
                  Duyệt &amp; Áp dụng đổi vé
                </Button>
              </>
            )}
          </Space>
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
    <section className="page-wrap workspace-page">
      <div className="eyebrow">NHÂN VIÊN NHÀ GA · HỖ TRỢ QR</div>
      <h1>Hiển thị và cấp lại mã QR</h1>
      <Card style={{ maxWidth: 680 }}>
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Input value={ticketId} aria-label="Mã vé cần hỗ trợ QR" disabled={locked} onChange={(e) => edit(setTicketId, e.target.value)} placeholder="Ticket ID *" />
          <div className="vm-two-col-tight">
            <Select value={action} disabled={locked} aria-label="Thao tác với QR" onChange={(value) => edit(setAction, value)} options={[
              { value: 'DISPLAY', label: 'Hiển thị QR hiện tại' },
              { value: 'REPLACE', label: 'Cấp lại QR và thu hồi mã cũ' },
            ]} />
            <Select value={method} disabled={locked} aria-label="Cách xác minh QR" onChange={(value) => edit(setMethod, value)} options={[
              { value: 'EMAIL', label: 'Xác minh qua email OTP' },
              { value: 'DOCUMENT', label: 'Xác minh qua giấy tờ tùy thân' },
            ]} />
          </div>
          <div className="vm-two-col-tight">
            <Input value={fullName} aria-label="Họ tên hành khách" disabled={locked} maxLength={200} onChange={(e) => edit(setFullName, e.target.value)} placeholder="Họ tên hành khách *" />
            <Input type="date" aria-label="Ngày sinh hành khách" value={birthDate} disabled={locked} onChange={(e) => edit(setBirthDate, e.target.value)} />
          </div>
          <Input value={reason} aria-label="Lý do hỗ trợ QR" disabled={locked} maxLength={1000} onChange={(e) => edit(setReason, e.target.value)} placeholder="Lý do hỗ trợ QR *" />
          {method === 'EMAIL' ? (
            <>
              <Space wrap>
                <Button loading={chalMut.isPending} disabled={!hasIdentity || locked || ready} onClick={startChallenge}>Gửi OTP tới email khách</Button>
                <Input value={emailCode} aria-label="Mã OTP xác minh của hành khách" disabled={!challenge?.challengeId || locked || ready} onChange={(e) => setEmailCode(e.target.value)}
                  inputMode="numeric" autoComplete="off" maxLength={6} placeholder="Nhập OTP 6 số khách cung cấp" style={{ width: 240 }} />
              </Space>
              {challenge?.status === 'QUEUED' && !ready && <Alert
                type={challenge.deliveryStatus === 'FAILED' ? 'error' : 'info'}
                title={challenge.deliveryStatus === 'FAILED' ? 'Gửi OTP thất bại. Hãy gửi lại hoặc đối chiếu giấy tờ.' :
                  challenge.deliveryStatus === 'ACCEPTED' ? 'Hệ thống email đã nhận yêu cầu gửi OTP.' : 'OTP đang chờ gửi. Nhập mã khi hành khách nhận được.'}
                action={<Button disabled={locked} onClick={() => receiptMut.mutate(challenge.requestId)}>Kiểm tra gửi OTP</Button>} />}
            </>
          ) : (
            <>
              <label className="vm-checkbox">
                <input type="checkbox" checked={noEmailAccess} disabled={locked || ready} onChange={(e) => setNoEmailAccess(e.target.checked)} />
                <span>Hành khách không thể truy cập email</span>
              </label>
              <label className="vm-checkbox">
                <input type="checkbox" checked={documentMatchesProfile} disabled={locked || ready} onChange={(e) => setDocumentMatchesProfile(e.target.checked)} />
                <span>Đã đối chiếu giấy tờ với hồ sơ</span>
              </label>
              <Input value={evidenceRef} aria-label="Mã tham chiếu bằng chứng nội bộ" disabled={locked || ready} maxLength={1000}
                onChange={(e) => setEvidenceRef(e.target.value)} placeholder="Mã tham chiếu bằng chứng nội bộ" />
            </>
          )}
          <Button type="primary" loading={supMut.isPending} disabled={!hasIdentity || !canVerify || locked || ready} onClick={verify}>
            {action === 'REPLACE' ? 'Xác thực và cấp lại QR' : 'Xác thực và hiển thị QR'}
          </Button>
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
            <VerifiedQrImage key={verification.requestId} receipt={verification} />
            <Button onClick={() => edit(setTicketId, ticketId)}>Đóng ảnh QR</Button>
          </>}
        </Space>
      </Card>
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
