import { useState, useEffect } from 'react';
import {
  ConfigProvider,
  Layout,
  Button,
  Modal,
  Form,
  Input,
  Checkbox,
  Alert,
  Space,
  Typography,
  Tag,
  theme,
} from 'antd';
import { UserOutlined, LogoutOutlined, LoginOutlined } from '@ant-design/icons';
import { BookingWizard } from './features/booking/BookingWizard';
import {
  getCurrentUser,
  loginWithPassword,
  logoutSession,
  registerAccount,
} from './features/booking/api';
import type { AuthUser } from './features/booking/types';

const { Header, Content, Footer } = Layout;
const { Title, Text } = Typography;

function AppShell() {
  const { token } = theme.useToken();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [form] = Form.useForm();

  useEffect(() => {
    const existingToken =
      localStorage.getItem('accessToken') ?? sessionStorage.getItem('accessToken');
    if (!existingToken) return;
    getCurrentUser()
      .then((me) => setUser(me))
      .catch(() => setUser(null));
  }, []);

  const handleAuthSubmit = async (values: {
    email: string;
    password: string;
    fullName?: string;
    birthDate?: string;
    remember?: boolean;
  }) => {
    setLoginLoading(true);
    setLoginError(null);
    try {
      const email = values.email.trim();
      if (authMode === 'register') {
        await registerAccount(
          email,
          values.password,
          (values.fullName ?? 'Hành khách Metro').trim(),
          values.birthDate ?? '1998-01-01'
        );
      }
      const me = await loginWithPassword(email, values.password, values.remember ?? true);
      setUser(me);
      setLoginOpen(false);
      setAuthMode('login');
      form.resetFields();
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { detail?: string; title?: string } } };
      setLoginError(
        axiosErr?.response?.data?.detail ??
          axiosErr?.response?.data?.title ??
          (authMode === 'register'
            ? 'Đăng ký không thành công. Vui lòng kiểm tra thông tin.'
            : 'Đăng nhập không thành công. Vui lòng kiểm tra email và mật khẩu.')
      );
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    await logoutSession();
    setUser(null);
  };

  return (
    <Layout style={{ minHeight: '100vh', background: 'transparent' }}>
      <Header className="metro-header" style={{ padding: '0 24px', height: 72, lineHeight: 'normal' }}>
        <div
          style={{
            maxWidth: 1200,
            height: '100%',
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="metro-logo-mark" aria-hidden="true">
              <i className="metro-lotus" />
              <i className="metro-lotus l2" />
              <i className="metro-lotus l3" />
            </span>
            <div>
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  letterSpacing: '0.14em',
                  color: token.colorText,
                  lineHeight: 1.1,
                }}
              >
                VIETNAM
              </div>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 600,
                  letterSpacing: '0.18em',
                  color: token.colorPrimary,
                  marginTop: 2,
                }}
              >
                METRO
              </div>
            </div>
          </div>

          <Space size="middle" align="center">
            <Tag color="gold" style={{ margin: 0, borderRadius: 999 }}>
              Giá vé & Đặt vé
            </Tag>

            {user ? (
              <Space size="small">
                <Tag icon={<UserOutlined />} color="green" style={{ margin: 0, borderRadius: 999, padding: '4px 12px' }}>
                  {user.fullName || user.email}
                </Tag>
                <Button
                  size="middle"
                  shape="round"
                  icon={<LogoutOutlined />}
                  onClick={handleLogout}
                >
                  Đăng xuất
                </Button>
              </Space>
            ) : (
              <Button
                shape="round"
                icon={<LoginOutlined />}
                onClick={() => setLoginOpen(true)}
              >
                Đăng nhập
              </Button>
            )}
          </Space>
        </div>
      </Header>

      <section className="metro-hero-banner">
        <div style={{ maxWidth: 1000, margin: '0 auto', position: 'relative', zIndex: 1 }}>
          <Text
            strong
            style={{
              fontSize: 11,
              letterSpacing: '0.18em',
              color: token.colorWarning,
              display: 'block',
              marginBottom: 8,
            }}
          >
            VÉ & GIÁ VÉ
          </Text>
          <Title
            level={1}
            style={{
              color: token.colorWhite,
              margin: '0 0 8px',
              fontSize: 'clamp(28px, 4vw, 40px)',
            }}
          >
            Một tấm vé, trọn hành trình
          </Title>
          <Text style={{ color: token.colorBgLayout, fontSize: 15 }}>
            Giá vé được tính trực tiếp từ chính sách đang công bố trên hệ thống.
          </Text>
        </div>
      </section>

      <Content style={{ padding: '16px 0 40px' }}>
        <BookingWizard onRequireAuth={() => setLoginOpen(true)} />
      </Content>

      <Footer
        style={{
          textAlign: 'center',
          color: token.colorTextSecondary,
          fontSize: 13,
          background: 'transparent',
          borderTop: `1px solid ${token.colorBorderSecondary}`,
        }}
      >
        Vietnam Metro Platform © 2026 — Kết nối mọi hành trình (UC11–UC12)
      </Footer>

      <Modal
        title={authMode === 'login' ? 'Đăng nhập Vietnam Metro' : 'Đăng ký tài khoản Vietnam Metro'}
        open={loginOpen}
        onCancel={() => {
          setLoginOpen(false);
          setLoginError(null);
        }}
        footer={null}
        destroyOnHidden
      >
        <Text type="secondary" style={{ display: 'block', marginBottom: 16 }}>
          {authMode === 'login'
            ? 'Đăng nhập để tạo đơn đặt vé, thanh toán MoMo và nhận mã QR điện tử.'
            : 'Tạo tài khoản hành khách mới để trải nghiệm đặt vé Metro.'}
        </Text>

        {loginError && (
          <Alert
            type="error"
            showIcon
            title={loginError}
            style={{ marginBottom: 16 }}
          />
        )}

        <Form
          form={form}
          layout="vertical"
          onFinish={handleAuthSubmit}
          initialValues={{ remember: true, birthDate: '1998-01-01' }}
        >
          {authMode === 'register' && (
            <>
              <Form.Item
                label="Họ và tên"
                name="fullName"
                rules={[{ required: true, message: 'Vui lòng nhập họ và tên' }]}
              >
                <Input placeholder="Nguyễn Văn A" size="large" />
              </Form.Item>

              <Form.Item
                label="Ngày sinh (YYYY-MM-DD)"
                name="birthDate"
                rules={[{ required: true, message: 'Vui lòng nhập ngày sinh' }]}
              >
                <Input placeholder="1998-01-01" size="large" />
              </Form.Item>
            </>
          )}

          <Form.Item
            label="Email"
            name="email"
            rules={[{ required: true, message: 'Vui lòng nhập email' }]}
          >
            <Input placeholder="passenger@example.com" size="large" autoComplete="email" />
          </Form.Item>

          <Form.Item
            label="Mật khẩu"
            name="password"
            rules={[{ required: true, message: 'Vui lòng nhập mật khẩu' }]}
          >
            <Input.Password
              placeholder="Tối thiểu 8 ký tự, gồm chữ hoa, số và ký tự đặc biệt"
              size="large"
              autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
            />
          </Form.Item>

          <Form.Item name="remember" valuePropName="checked">
            <Checkbox>Ghi nhớ đăng nhập</Checkbox>
          </Form.Item>

          <Button
            type="primary"
            className="metro-cta-gradient"
            htmlType="submit"
            size="large"
            shape="round"
            block
            loading={loginLoading}
          >
            {authMode === 'login' ? 'Đăng nhập' : 'Đăng ký & Đăng nhập'}
          </Button>

          <div style={{ textAlign: 'center', marginTop: 14 }}>
            <Button
              type="link"
              onClick={() => {
                setAuthMode((m) => (m === 'login' ? 'register' : 'login'));
                setLoginError(null);
              }}
            >
              {authMode === 'login'
                ? 'Chưa có tài khoản? Đăng ký ngay'
                : 'Đã có tài khoản? Quay lại đăng nhập'}
            </Button>
          </div>
        </Form>
      </Modal>
    </Layout>
  );
}

export default function App() {
  return (
    <ConfigProvider
      theme={{
        algorithm: theme.defaultAlgorithm,
        token: {
          colorPrimary: '#a83232',
          colorSuccess: '#246b62',
          colorWarning: '#d5aa69',
          colorError: '#c94f2e',
          colorBgLayout: '#fff4e8',
          colorBgContainer: '#fffaf2',
          colorText: '#282b32',
          colorTextSecondary: '#766862',
          colorBorderSecondary: '#ebd8c1',
          borderRadius: 12,
          fontFamily:
            "'Be Vietnam Pro', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        },
      }}
    >
      <AppShell />
    </ConfigProvider>
  );
}
