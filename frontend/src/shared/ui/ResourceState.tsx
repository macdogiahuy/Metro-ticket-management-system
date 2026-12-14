import { Alert, Button, Empty, Skeleton } from 'antd';

export type ResourceStateKind = 'loading' | 'empty' | 'error' | 'success';

type ResourceStateProps = {
  status: ResourceStateKind;
  title?: string;
  description?: string;
  className?: string;
  onRetry?: () => void;
};

const defaults: Record<ResourceStateKind, { title: string; description: string }> = {
  loading: { title: 'Đang tải dữ liệu', description: 'Vui lòng đợi trong giây lát.' },
  empty: { title: 'Chưa có dữ liệu', description: 'Nội dung sẽ xuất hiện tại đây khi có thông tin.' },
  error: { title: 'Không thể tải dữ liệu', description: 'Vui lòng thử lại sau.' },
  success: { title: 'Đã cập nhật', description: 'Thông tin mới nhất đã được tải.' },
};

export function ResourceState({ status, title, description, className, onRetry }: ResourceStateProps) {
  const copy = defaults[status];
  const heading = title ?? copy.title;
  const detail = description ?? copy.description;
  const classNames = ['resource-state', `resource-state-${status}`, className].filter(Boolean).join(' ');

  if (status === 'loading') {
    return <div className={classNames} role="status" aria-label={heading}><Skeleton active paragraph={{ rows: 3 }} /></div>;
  }

  if (status === 'empty') {
    return <div className={classNames} role="status"><Empty description={<><strong>{heading}</strong><br />{detail}</>} /></div>;
  }

  return <Alert className={classNames} role={status === 'error' ? 'alert' : 'status'} type={status === 'error' ? 'error' : 'success'} showIcon title={heading} description={detail}
    action={status === 'error' && onRetry ? <Button size="small" onClick={onRetry}>Thử lại</Button> : undefined} />;
}
