import { useEffect, useId, useState } from 'react';
import { Alert, Button, Space } from 'antd';
import type { Html5Qrcode } from 'html5-qrcode';

export function GateCamera({ onRead, onClose }: { onRead: (token: string) => void; onClose: () => void }) {
  const readerId = useId();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let active = true;
    const session: { scanner?: Html5Qrcode; accepted: boolean } = { accepted: false };
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode');
      if (!active) return;
      const scanner = new Html5Qrcode(readerId, { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], verbose: false });
      session.scanner = scanner;
      await scanner.start({ facingMode: 'environment' }, { fps: 10 }, (value) => {
        if (!active || session.accepted || !value.trim() || value.length > 512) return;
        session.accepted = true;
        onRead(value.trim());
      }, undefined);
      if (active) setStatus('ready');
    };
    const started = start().catch(() => { if (active) setStatus('error'); });
    return () => {
      active = false;
      void started.then(async () => {
        const { scanner } = session;
        if (scanner?.isScanning) await scanner.stop();
        scanner?.clear();
      }).catch(() => { /* The camera element may already be detached. */ });
    };
  }, [onRead, readerId]);

  return <Space orientation="vertical" style={{ width: '100%' }}>
    {status === 'loading' && <span role="status">Đang mở camera…</span>}
    {status === 'error' && <Alert type="warning" title="Không mở được camera. Kiểm tra quyền truy cập hoặc nhập mã bằng tay." />}
    <div id={readerId} aria-label="Khung quét mã QR" />
    <Button onClick={onClose}>Đóng camera</Button>
  </Space>;
}
