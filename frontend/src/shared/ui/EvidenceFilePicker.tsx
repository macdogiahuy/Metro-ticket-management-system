import { useRef } from 'react';
import { UploadOutlined } from '@ant-design/icons';
import { Button } from 'antd';

type EvidenceFilePickerProps = {
  id: string;
  label: string;
  buttonLabel?: string;
  multiple?: boolean;
  disabled?: boolean;
  files?: File[];
  onSelect: (files: File[]) => void;
};

export function EvidenceFilePicker({ id, label, buttonLabel = 'Chọn ảnh minh chứng', multiple = true,
  disabled = false, files, onSelect }: EvidenceFilePickerProps) {
  const input = useRef<HTMLInputElement>(null);
  return <div className="fe-evidence-picker">
    <input ref={input} id={id} aria-label={label} type="file" hidden accept=".jpg,.jpeg,.png" multiple={multiple}
      disabled={disabled} onChange={event => {
        const selected = Array.from(event.target.files ?? []);
        event.target.value = '';
        if (selected.length) onSelect(selected);
      }} />
    <Button htmlType="button" icon={<UploadOutlined aria-hidden="true" />} disabled={disabled} onClick={() => input.current?.click()}>
      {buttonLabel}
    </Button>
    {files && (files.length ? <ul className="fe-evidence-picker-files" aria-label="Ảnh đã chọn">
      {files.map((file, index) => <li key={`${file.name}-${index}`}>
        <span>{file.name} · {Math.ceil(file.size / 1024)} KB</span>
        <Button htmlType="button" type="text" size="small" disabled={disabled} aria-label={`Bỏ ảnh ${file.name}`}
          onClick={() => onSelect(files.filter((_, i) => i !== index))}>Bỏ ảnh</Button>
      </li>)}
    </ul> : <span className="metro-note">Chưa chọn ảnh minh chứng.</span>)}
  </div>;
}
