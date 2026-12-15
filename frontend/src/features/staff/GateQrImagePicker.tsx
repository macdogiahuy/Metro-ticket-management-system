import { useEffect, useRef, useState } from 'react';
import { Alert, Button } from 'antd';
import { readQrImage } from './qr-reader';

export function GateQrImagePicker({ label, disabled, onRead, onBusyChange }: {
  label: string; disabled: boolean; onRead: (token: string) => void; onBusyChange: (busy: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const active = useRef(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { active.current = true; return () => { active.current = false; onBusyChange(false); }; }, [onBusyChange]);
  return <div className="staff-qr-image-picker">
    <Button disabled={disabled} loading={busy} onClick={() => input.current?.click()}>{label}</Button>
    <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" aria-label={label} hidden disabled={disabled || busy}
      onChange={async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file || disabled || busy) return;
        setBusy(true); setError(''); onBusyChange(true); onRead('');
        try { const token = await readQrImage(file); if (active.current) onRead(token); }
        catch (cause) { if (active.current) setError(cause instanceof Error ? cause.message : 'Không đọc được ảnh QR. Hãy thử lại.'); }
        finally { if (active.current) { setBusy(false); onBusyChange(false); } }
      }} />
    {error && <Alert type="warning" showIcon title={error} closable onClose={() => setError('')} />}
  </div>;
}
