import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ResourceState } from '../src/shared/ui/ResourceState';

describe('ResourceState', () => {
  it('announces loading and empty content as status updates', () => {
    const { rerender } = render(<ResourceState status="loading" />);
    expect(screen.getByRole('status', { name: 'Đang tải dữ liệu' })).toBeInTheDocument();

    rerender(<ResourceState status="empty" />);
    expect(screen.getByRole('status')).toHaveTextContent('Chưa có dữ liệu');
  });

  it('announces failures as alerts and calls retry when requested', () => {
    const onRetry = vi.fn();
    render(<ResourceState status="error" onRetry={onRetry} />);

    expect(screen.getByRole('alert')).toHaveTextContent('Không thể tải dữ liệu');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('announces successful updates as a status', () => {
    render(<ResourceState status="success" title="Đã lưu" />);
    expect(screen.getByRole('status')).toHaveTextContent('Đã lưu');
  });
});
