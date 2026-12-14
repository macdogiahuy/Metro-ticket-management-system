import { Component, type ReactNode } from 'react';
import { ResourceState } from '../shared/ui/ResourceState';

type Props = { children: ReactNode };
type State = { hasError: boolean };

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="system-state" role="alert">
          <ResourceState status="error" title="Ứng dụng gặp sự cố" description="Tải lại trang để tiếp tục sử dụng Vietnam Metro." />
          <button className="button button-primary" type="button" onClick={() => window.location.reload()}>
            Tải lại ứng dụng
          </button>
        </main>
      );
    }

    return this.props.children;
  }
}
