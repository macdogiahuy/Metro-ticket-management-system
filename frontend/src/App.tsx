import { ConfigProvider, Layout, theme } from 'antd';
import { BookingWizard } from './features/booking/BookingWizard';

const { Header, Content, Footer } = Layout;

export default function App() {
  return (
    <ConfigProvider
      theme={{
        algorithm: theme.defaultAlgorithm,
        token: {
          colorPrimary: '#0066cc',
          colorSuccess: '#16a34a',
          colorWarning: '#d97706',
          colorError: '#dc2626',
          borderRadius: 8,
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        },
      }}
    >
      <Layout style={{ minHeight: '100vh', background: '#f8fafc' }}>
        <Header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#ffffff',
            padding: '0 24px',
            borderBottom: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                background: '#0066cc',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: 18,
              }}
            >
              M
            </div>
            <span style={{ fontSize: 18, fontWeight: 700, color: '#0f172a' }}>
              Metro Ticket Booking
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <span style={{ fontSize: 13, color: '#64748b' }}>
              Hệ thống bán vé Metro tự động
            </span>
          </div>
        </Header>

        <Content style={{ padding: '16px 0' }}>
          <BookingWizard />
        </Content>

        <Footer style={{ textAlign: 'center', color: '#94a3b8', fontSize: 13, background: 'transparent' }}>
          Metro Ticket Management System © 2026 — Đồ án nhóm 6 (UC11–UC12)
        </Footer>
      </Layout>
    </ConfigProvider>
  );
}
