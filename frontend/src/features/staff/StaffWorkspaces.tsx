import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Descriptions, Divider, Input, Select, Space, Tag } from 'antd';
import { message } from '../../lib/antd-feedback';
import { gateApi, metroApi, ticketChangeApi } from '../../api/endpoints';
import { createIdempotencyKey } from '../../lib/axios';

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
  const [lastRequestId, setLastRequestId] = useState('');
  const [scanResult, setScanResult] = useState<Awaited<ReturnType<typeof gateApi.scan>> | null>(null);

  // Exception Resolution
  const [resAction, setResAction] = useState('CLOSE_JOURNEY');
  const [resReason, setResReason] = useState('');
  const [resEvidence, setResEvidence] = useState('');
  const [identityVerified, setIdentityVerified] = useState(true);

  const scanMut = useMutation({
    mutationFn: () => {
      const reqId = createIdempotencyKey();
      setLastRequestId(reqId);
      const qrTokens = pairMode ? [qrToken1.trim(), qrToken2.trim()].filter(Boolean) : [qrToken1.trim()].filter(Boolean);
      return gateApi.scan(reqId, {
        stationId,
        deviceCode: deviceCode.trim(),
        action,
        plannedTripId: action === 'ENTRY' ? plannedTripId.trim() || undefined : undefined,
        direction: action === 'ENTRY' ? direction : undefined,
        qrTokens,
        pairPresentConfirmed: pairMode,
      });
    },
    onSuccess: (res) => {
      setScanResult(res);
      if (res.decision === 'Allow') message.success('Mở cổng — Hợp lệ');
      else if (res.decision === 'Pending') message.warning('Kết quả đang chờ (HTTP 202) — cần khôi phục trước khi quét tiếp.');
      else message.error(`Từ chối qua cổng: ${res.reasonCode || 'DENY'}`);
    },
    onError: (err: Error) => message.error(err.message),
  });

  const recoverMut = useMutation({
    mutationFn: () => gateApi.getScan(lastRequestId),
    onSuccess: (res) => { setScanResult(res); message.info(`Đã khôi phục kết quả: ${res.decision}`); },
    onError: (err: Error) => message.error(err.message),
  });

  const resolveMut = useMutation({
    mutationFn: () => gateApi.resolve(createIdempotencyKey(), {
      sourceRequestId: scanResult?.requestId || lastRequestId,
      action: resAction,
      stationId,
      reason: resReason.trim(),
      evidenceReference: resEvidence.trim(),
      identityVerified,
      pairPresentConfirmed: pairMode,
    }),
    onSuccess: (res) => { setScanResult(res); message.success(`Đã xử lý ngoại lệ: ${res.decision}`); },
    onError: (err: Error) => message.error(err.message),
  });

  const isPendingLock = scanResult?.decision === 'Pending';

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">NHÂN VIÊN NHÀ GA · ONLINE-ONLY VALIDATION</div>
      <h1>Soát vé tại cổng (Gate Terminal)</h1>
      <div className="vm-two-col">
        <Card title="1. Cấu hình cổng &amp; Quét QR (POST /api/v1/gate/scans)">
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            <Select value={stationId || undefined} onChange={setStationId} placeholder="Chọn nhà ga *"
              options={stations.map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))} />
            <div className="vm-two-col-tight">
              <Input value={deviceCode} onChange={(e) => setDeviceCode(e.target.value)} placeholder="Mã thiết bị (≤80)" />
              <Select value={action} onChange={setAction} options={[{ value: 'ENTRY', label: 'Cổng vào (ENTRY)' }, { value: 'EXIT', label: 'Cổng ra (EXIT)' }]} />
            </div>
            {action === 'ENTRY' && (
              <div className="vm-two-col-tight">
                <Input value={plannedTripId} onChange={(e) => setPlannedTripId(e.target.value)} placeholder="Planned Trip ID (ENTRY)" />
                <Select value={direction} onChange={setDirection} options={[{ value: 0, label: 'Chiều đi (0)' }, { value: 1, label: 'Chiều về (1)' }]} />
              </div>
            )}
            <label className="vm-checkbox">
              <input type="checkbox" checked={pairMode} onChange={(e) => setPairMode(e.target.checked)} />
              <span>Chế độ cặp Người giám hộ + Trẻ &lt; 6 tuổi (2 mã QR + xác nhận đi cùng)</span>
            </label>
            <Input value={qrToken1} onChange={(e) => setQrToken1(e.target.value)} placeholder="Mã QR vé chính (hoặc quét bằng máy đọc)" />
            {pairMode && <Input value={qrToken2} onChange={(e) => setQrToken2(e.target.value)} placeholder="Mã QR vé Trẻ < 6 tuổi" />}
            <Space>
              <Button type="primary" loading={scanMut.isPending} disabled={isPendingLock || !stationId || !qrToken1.trim()} onClick={() => scanMut.mutate()}>
                Quét &amp; Xác thực
              </Button>
              {isPendingLock && (
                <Button loading={recoverMut.isPending} onClick={() => recoverMut.mutate()}>Khôi phục kết quả (202)</Button>
              )}
            </Space>
          </Space>
        </Card>

        <Card title="2. Quyết định cổng &amp; Xử lý ngoại lệ">
          {scanResult ? (
            <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
              <Alert
                type={scanResult.decision === 'Allow' ? 'success' : scanResult.decision === 'Pending' ? 'warning' : 'error'}
                showIcon
                message={`QUYẾT ĐỊNH: ${scanResult.decision.toUpperCase()}`}
                description={`RequestId: ${scanResult.requestId} · ReasonCode: ${scanResult.reasonCode || 'OK'}`}
              />
              {scanResult.decision === 'Deny' && (
                <>
                  <Divider>Xử lý ngoại lệ (POST /api/v1/gate/resolutions)</Divider>
                  <Select value={resAction} onChange={setResAction} style={{ width: '100%' }} options={[
                    { value: 'CLOSE_JOURNEY', label: 'CLOSE_JOURNEY — Đóng hành trình' },
                    { value: 'SUPPLY_ENTRY_AND_EXIT', label: 'SUPPLY_ENTRY_AND_EXIT — Bổ sung vào & ra' },
                    { value: 'UNDO_SCAN', label: 'UNDO_SCAN — Hoàn tác quét' },
                    { value: 'ESCALATE', label: 'ESCALATE — Chuyển Admin (A-08)' },
                    { value: 'CLOSE_SUPPORT', label: 'CLOSE_SUPPORT — Đóng hỗ trợ' },
                  ]} />
                  <Input value={resEvidence} onChange={(e) => setResEvidence(e.target.value)} placeholder="Mã bằng chứng nội bộ (CCTV / Biên bản)" />
                  <Input.TextArea value={resReason} onChange={(e) => setResReason(e.target.value)} placeholder="Lý do xử lý (≤ 1000 ký tự)" rows={2} />
                  <label className="vm-checkbox">
                    <input type="checkbox" checked={identityVerified} onChange={(e) => setIdentityVerified(e.target.checked)} />
                    <span>Đã xác minh danh tính hành khách (identityVerified)</span>
                  </label>
                  <Button type="primary" danger loading={resolveMut.isPending} onClick={() => resolveMut.mutate()}>Gửi xử lý ngoại lệ</Button>
                </>
              )}
            </Space>
          ) : (
            <Alert type="info" showIcon title="Sẵn sàng quét cổng" description="Chế độ xác thực trực tuyến (Online-only). Quét mã QR bên trái để nhận quyết định ALLOW / DENY / PENDING." />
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
  const [ticket, setTicket] = useState<Awaited<ReturnType<typeof gateApi.lookup>> | null>(null);

  const [changeId, setChangeId] = useState('');
  const [changeReason, setChangeReason] = useState('');
  const [changeReq, setChangeReq] = useState<Awaited<ReturnType<typeof ticketChangeApi.get>> | null>(null);

  const lookupMut = useMutation({
    mutationFn: () => gateApi.lookup({
      ticketCode: mode === 'ticketCode' ? queryVal.trim() : undefined,
      phone: mode === 'phone' ? queryVal.trim() : undefined,
      reason: reason.trim(),
    }),
    onSuccess: setTicket,
    onError: (err: Error) => message.error(err.message),
  });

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
            <Select value={mode} onChange={setMode} options={[
              { value: 'ticketCode', label: 'Tra cứu theo Mã vé (ticketCode)' },
              { value: 'phone', label: 'Tra cứu theo SĐT 9–10 số (phone)' },
            ]} />
            <Input value={queryVal} onChange={(e) => setQueryVal(e.target.value)} placeholder={mode === 'ticketCode' ? 'Nhập mã vé...' : 'Nhập SĐT 9–10 chữ số...'} />
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Lý do kiểm toán (bắt buộc)" />
            <Button type="primary" loading={lookupMut.isPending} disabled={!queryVal.trim() || !reason.trim()} onClick={() => lookupMut.mutate()}>
              Tra cứu (không hiển thị QR)
            </Button>
            {ticket && (
              <Descriptions bordered size="small" column={1}>
                <Descriptions.Item label="Ticket ID">{ticket.ticketId}</Descriptions.Item>
                <Descriptions.Item label="Mã vé">{ticket.ticketCode}</Descriptions.Item>
                <Descriptions.Item label="Trạng thái"><Tag>{ticket.status}</Tag></Descriptions.Item>
                <Descriptions.Item label="Hành khách">{ticket.passengerName || '—'}</Descriptions.Item>
              </Descriptions>
            )}
          </Space>
        </Card>

        <Card title="2. Duyệt yêu cầu đổi vé theo Request ID (Chỉ hỗ trợ Duyệt)">
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            <Space.Compact style={{ width: '100%' }}>
              <Input value={changeId} onChange={(e) => setChangeId(e.target.value)} placeholder="Nhập Ticket Change Request ID" />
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
                <Input value={changeReason} onChange={(e) => setChangeReason(e.target.value)} placeholder="Lý do duyệt (decisionReason *)" />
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

/** /staff/gate/qr-support — Verified QR Support (DISPLAY / REPLACE via EMAIL OTP or DOCUMENT proof). */
export function StaffQrSupportWorkspace() {
  const [ticketId, setTicketId] = useState('');
  const [action, setAction] = useState<'DISPLAY' | 'REPLACE'>('DISPLAY');
  const [method, setMethod] = useState<'EMAIL' | 'DOCUMENT'>('EMAIL');
  const [fullName, setFullName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [reason, setReason] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [evidenceRef, setEvidenceRef] = useState('');
  const [qrUrl, setQrUrl] = useState('');

  const chalMut = useMutation({
    mutationFn: () => gateApi.createQrChallenge(ticketId.trim()),
    onSuccess: (res) => { setChallengeId(res.challengeId); message.success('Đã gửi OTP 6 số tới email hành khách (nhân viên không thấy mã).'); },
    onError: (err: Error) => message.error(err.message),
  });

  const supMut = useMutation({
    mutationFn: async () => {
      const res = await gateApi.requestQrSupport(ticketId.trim(), {
        operationId: createIdempotencyKey(),
        action,
        fullName: fullName.trim(),
        birthDate,
        reason: reason.trim(),
        verificationMethod: method,
        challengeId: method === 'EMAIL' ? challengeId.trim() : undefined,
        emailCode: method === 'EMAIL' ? emailCode.trim() : undefined,
        noEmailAccess: method === 'DOCUMENT',
        documentMatchesProfile: method === 'DOCUMENT',
        evidenceReference: method === 'DOCUMENT' ? evidenceRef.trim() : undefined,
      });
      const imgUrl = await gateApi.getQrImage(res.requestId);
      return imgUrl;
    },
    onSuccess: (url) => {
      setQrUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return url;
      });
      message.success('Đã cấp ảnh QR xác thực (no-store).');
    },
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <section className="page-wrap workspace-page">
      <div className="eyebrow">NHÂN VIÊN NHÀ GA · HỖ TRỢ QR XÁC THỰC</div>
      <h1>Hiển thị / Cấp lại mã QR (DISPLAY / REPLACE)</h1>
      <Card style={{ maxWidth: 680 }}>
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Input value={ticketId} onChange={(e) => setTicketId(e.target.value)} placeholder="Ticket ID *" />
          <div className="vm-two-col-tight">
            <Select value={action} onChange={setAction} options={[
              { value: 'DISPLAY', label: 'DISPLAY — Hiển thị QR hiện tại' },
              { value: 'REPLACE', label: 'REPLACE — Cấp mới & Thu hồi QR cũ' },
            ]} />
            <Select value={method} onChange={setMethod} options={[
              { value: 'EMAIL', label: 'Xác thực qua Email OTP' },
              { value: 'DOCUMENT', label: 'Xác thực qua Giấy tờ tùy thân' },
            ]} />
          </div>
          <div className="vm-two-col-tight">
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Họ tên hành khách *" />
            <Input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
          </div>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Lý do hỗ trợ QR *" />
          {method === 'EMAIL' ? (
            <Space wrap>
              <Button loading={chalMut.isPending} disabled={!ticketId.trim()} onClick={() => chalMut.mutate()}>Gửi OTP tới email khách</Button>
              <Input value={emailCode} onChange={(e) => setEmailCode(e.target.value)} placeholder="Nhập OTP 6 số khách cung cấp" style={{ width: 240 }} />
            </Space>
          ) : (
            <Input value={evidenceRef} onChange={(e) => setEvidenceRef(e.target.value)} placeholder="Mã giấy tờ đối chiếu (VD: CCCD-last4-4821)" />
          )}
          <Button type="primary" loading={supMut.isPending} onClick={() => supMut.mutate()}>Xác thực &amp; Tải ảnh QR (no-store)</Button>
          {qrUrl && <img className="metro-qr" src={qrUrl} alt="Mã QR xác thực" />}
        </Space>
      </Card>
    </section>
  );
}
