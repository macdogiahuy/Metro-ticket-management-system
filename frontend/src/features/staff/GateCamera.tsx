import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Select } from 'antd';
import { loadQrDecoder } from './qr-reader';

function cameraError(error: unknown): string {
  const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : '';
  if (name === 'NotAllowedError') return 'Camera chưa được cấp quyền. Cho phép truy cập camera trong trình duyệt rồi thử lại.';
  if (name === 'NotFoundError') return 'Không tìm thấy camera. Bạn có thể chọn ảnh QR từ máy hoặc nhập mã bằng tay.';
  if (name === 'NotReadableError') return 'Camera đang được ứng dụng khác sử dụng. Đóng ứng dụng đó rồi thử lại.';
  return 'Không mở được camera. Kiểm tra thiết bị hoặc chọn ảnh QR từ máy.';
}

export function GateCamera({ onRead, onClose }: { onRead: (token: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const lifecycle = { active: true, stream: undefined as MediaStream | undefined, timer: undefined as ReturnType<typeof setTimeout> | undefined };
    const element = video.current;
    const stop = () => {
      if (lifecycle.timer) clearTimeout(lifecycle.timer);
      lifecycle.stream?.getTracks().forEach((track) => track.stop());
      if (element && element.srcObject === lifecycle.stream) element.srcObject = null;
      lifecycle.stream = undefined;
    };
    const start = async () => {
      setStatus('loading'); setError('');
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
      const opened = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }),
        width: { ideal: 1280 }, height: { ideal: 720 },
      } });
      if (!lifecycle.active || !element) { opened.getTracks().forEach((track) => track.stop()); return; }
      lifecycle.stream = opened;
      element.srcObject = opened;
      await element.play();
      const decode = await loadQrDecoder();
      if (!lifecycle.active) return;
      void navigator.mediaDevices.enumerateDevices?.().then((all) => {
        if (lifecycle.active) setCameras(all.filter((item) => item.kind === 'videoinput'));
      }).catch(() => {});
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Canvas unavailable');
      setStatus('ready');
      const scan = () => {
        if (!lifecycle.active) return;
        try {
          if (element.readyState >= 2 && element.videoWidth && element.videoHeight) {
            const scale = Math.min(1, 1280 / Math.max(element.videoWidth, element.videoHeight));
            canvas.width = Math.round(element.videoWidth * scale);
            canvas.height = Math.round(element.videoHeight * scale);
            context.drawImage(element, 0, 0, canvas.width, canvas.height);
            const token = decode(context.getImageData(0, 0, canvas.width, canvas.height));
            if (token) { lifecycle.active = false; stop(); onRead(token); return; }
          }
          lifecycle.timer = setTimeout(scan, 250);
        } catch {
          stop(); setStatus('error'); setError('Không đọc được hình ảnh camera. Hãy thử camera khác hoặc chọn ảnh QR từ máy.');
        }
      };
      scan();
    };
    void start().catch((cause: unknown) => {
      stop();
      if (lifecycle.active) { setError(cameraError(cause)); setStatus('error'); }
    });
    return () => { lifecycle.active = false; stop(); };
  }, [deviceId, attempt, onRead]);

  return <div className="staff-camera-reader">
    <label htmlFor="gate-camera-device">Camera sử dụng</label>
    <Select id="gate-camera-device" aria-label="Camera sử dụng" value={deviceId} onChange={setDeviceId}
      options={[{ value: '', label: 'Camera mặc định' }, ...cameras.map((camera, index) => ({ value: camera.deviceId, label: camera.label || `Camera ${index + 1}` }))]} />
    <div className="staff-camera-preview">
      <video ref={video} autoPlay muted playsInline aria-label="Hình ảnh camera quét QR" />
      {status === 'ready' && <span className="staff-camera-guide" aria-hidden="true" />}
    </div>
    <p role="status">{status === 'loading' ? 'Đang mở camera…' : status === 'ready' ? 'Đưa toàn bộ mã QR vào khung, giữ yên và tránh phản sáng.' : 'Bạn có thể đóng camera và chọn ảnh QR từ máy.'}</p>
    {error && <Alert type="warning" showIcon title={error} action={<Button onClick={() => setAttempt((value) => value + 1)}>Thử lại camera</Button>} />}
    <Button onClick={onClose}>Đóng camera</Button>
  </div>;
}
