import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/** Chặn trắng trang khi có lỗi hiển thị bất ngờ. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Lỗi giao diện:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="fatal">
          <h1>Ứng dụng gặp lỗi khi hiển thị</h1>
          <p>
            Dữ liệu của bạn vẫn nằm trong trình duyệt. Hãy tải lại trang. Nếu lỗi
            lặp lại, hãy xuất file JSON (nếu còn bấm được) hoặc xóa dữ liệu đã lưu.
          </p>
          <pre>{this.state.error.message}</pre>
          <button type="button" onClick={() => window.location.reload()}>
            Tải lại trang
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
