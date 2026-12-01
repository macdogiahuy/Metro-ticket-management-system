import { useRef, useState } from "react";
import {
  Alert,
  App,
  Button,
  Checkbox,
  Drawer,
  Form,
  Input,
  Tooltip,
} from "antd";
import type { InputRef } from "antd";
import {
  ArrowRightOutlined,
  MailOutlined,
  MenuOutlined,
  SafetyOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { Brand } from "./Brand";
import { useAuth } from "./auth";
import { errorMessage } from "./client";
import "./LoginPage.css";

const rememberedEmailKey = "metro.admin.remembered-email";
function rememberedEmail() {
  try {
    return localStorage.getItem(rememberedEmailKey) ?? "";
  } catch {
    return "";
  }
}
const navigation = [
  "Trang chủ",
  "Bản đồ Metro",
  "Tuyến đường",
  "Giá vé",
  "Nhà ga",
  "Tin tức",
  "Hỗ trợ",
];

export default function LoginPage() {
  const { login, expired } = useAuth();
  const { modal } = App.useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [savedEmail] = useState(rememberedEmail);
  const emailInput = useRef<InputRef>(null);
  const submitting = useRef(false);

  const showHelp = (title: string, content: string) => {
    setMobileMenu(false);
    modal.info({ title, content, okText: "Đã hiểu", mask: { closable: true } });
  };
  const openSection = (section: string) => {
    if (section === "Trang chủ") {
      setMobileMenu(false);
      emailInput.current?.focus();
      return;
    }
    showHelp(
      section,
      section === "Hỗ trợ"
        ? "Để được hỗ trợ tài khoản hoặc quyền truy cập, vui lòng liên hệ người phụ trách tại đơn vị vận hành."
        : "Bạn đang ở cổng quản trị Vietnam Metro. Vui lòng đăng nhập để truy cập các chức năng quản lý của đơn vị vận hành.",
    );
  };
  const submit = async ({
    email,
    password,
    remember,
  }: {
    email: string;
    password: string;
    remember: boolean;
  }) => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await login(email.trim(), password);
      // The checkbox remembers the identifier only; credentials and tokens stay in memory.
      try {
        if (remember) localStorage.setItem(rememberedEmailKey, email.trim());
        else localStorage.removeItem(rememberedEmailKey);
      } catch {
        /* Sign-in remains available when browser storage is blocked. */
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <a className="skip-link" href="#login-form">
        Đến biểu mẫu đăng nhập
      </a>
      <header className="auth-header">
        <div className="auth-header-inner">
          <button
            className="auth-brand-link"
            type="button"
            aria-label="Vietnam Metro — Trang chủ"
            onClick={() => openSection("Trang chủ")}
          >
            <Brand />
          </button>
          <nav
            className="auth-navigation"
            aria-label="Điều hướng Vietnam Metro"
          >
            {navigation.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => openSection(item)}
              >
                {item}
              </button>
            ))}
          </nav>
          <div className="auth-header-actions">
            <span className="auth-language" aria-label="Ngôn ngữ: Tiếng Việt">
              VI <span>/ EN</span>
            </span>
            <Button
              className="auth-header-signin"
              icon={<UserOutlined aria-hidden="true" />}
              onClick={() => emailInput.current?.focus()}
            >
              Đăng nhập
            </Button>
            <Button
              className="auth-menu-button"
              type="text"
              icon={<MenuOutlined />}
              aria-label="Mở điều hướng"
              onClick={() => setMobileMenu(true)}
            />
          </div>
        </div>
      </header>
      <Drawer
        title="Vietnam Metro"
        open={mobileMenu}
        onClose={() => setMobileMenu(false)}
        size={300}
      >
        <nav
          className="auth-mobile-navigation"
          aria-label="Điều hướng trên điện thoại"
        >
          {navigation.map((item) => (
            <button key={item} type="button" onClick={() => openSection(item)}>
              {item}
            </button>
          ))}
        </nav>
      </Drawer>
      <main className="auth-main">
        <section
          className="auth-picture"
          aria-label="Metro Việt Nam bên hồ lúc hoàng hôn"
        >
          <img
            className="auth-background"
            src="/images/metro-login.png"
            alt=""
            fetchPriority="high"
          />
          <div className="auth-picture-brand">
            <Brand />
          </div>
          <div className="auth-picture-copy">
            <p className="auth-picture-kicker">VIETNAM METRO</p>
            <h1>
              Hành trình của bạn,
              <br />
              theo cách riêng.
            </h1>
            <p>
              Lưu tuyến yêu thích, quản lý vé và bắt đầu mọi hành trình thuận
              tiện hơn.
            </p>
          </div>
        </section>
        <section className="auth-form-panel" aria-labelledby="login-title">
          <div className="auth-card" id="login-form" tabIndex={-1}>
            <p className="auth-kicker">CHÀO MỪNG TRỞ LẠI</p>
            <h2 id="login-title">Đăng nhập</h2>
            <p className="auth-intro">
              Tiếp tục với tài khoản Vietnam Metro của bạn.
            </p>
            {expired && (
              <Alert
                className="auth-alert"
                type="warning"
                showIcon
                title="Phiên đã hết hạn hoặc quyền truy cập đã thay đổi. Vui lòng đăng nhập lại."
              />
            )}
            {error && (
              <Alert
                className="auth-alert"
                role="alert"
                type="error"
                showIcon
                title={error}
              />
            )}
            <Form
              name="metro-login"
              aria-label="Đăng nhập Vietnam Metro"
              layout="vertical"
              onFinish={submit}
              requiredMark={false}
              disabled={busy}
              initialValues={{ email: savedEmail, remember: !!savedEmail }}
            >
              <Form.Item
                name="email"
                label="Email"
                rules={[
                  {
                    required: true,
                    type: "email",
                    message: "Vui lòng nhập email hợp lệ.",
                  },
                ]}
              >
                <Input
                  ref={emailInput}
                  prefix={<MailOutlined aria-hidden="true" />}
                  type="email"
                  placeholder="email@vidu.vn"
                  autoComplete="username"
                  size="large"
                />
              </Form.Item>
              <Form.Item
                className="auth-password-field"
                name="password"
                label="Mật khẩu"
                rules={[{ required: true, message: "Vui lòng nhập mật khẩu." }]}
              >
                <Input.Password
                  prefix={<SafetyOutlined aria-hidden="true" />}
                  autoComplete="current-password"
                  size="large"
                  placeholder="••••••••"
                />
              </Form.Item>
              <div className="auth-options">
                <Tooltip title="Chỉ ghi nhớ email trên thiết bị này; không lưu mật khẩu hoặc phiên đăng nhập.">
                  <Form.Item name="remember" valuePropName="checked" noStyle>
                    <Checkbox>Ghi nhớ đăng nhập</Checkbox>
                  </Form.Item>
                </Tooltip>
                <button
                  className="auth-text-button"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    showHelp(
                      "Khôi phục mật khẩu",
                      "Vui lòng liên hệ quản trị viên tại đơn vị vận hành để được hỗ trợ khôi phục quyền truy cập tài khoản.",
                    )
                  }
                >
                  Quên mật khẩu?
                </button>
              </div>
              <Button
                className="auth-submit"
                type="primary"
                htmlType="submit"
                block
                size="large"
                loading={busy}
                icon={<ArrowRightOutlined aria-hidden="true" />}
                iconPlacement="end"
              >
                Đăng nhập
              </Button>
            </Form>
            <div className="auth-divider">
              <span>hoặc</span>
            </div>
            <Button
              className="auth-google"
              block
              disabled={busy}
              onClick={() =>
                showHelp(
                  "Đăng nhập bằng Google",
                  "Tài khoản quản trị sử dụng email và mật khẩu được cấp bởi đơn vị vận hành. Vui lòng đăng nhập bằng các thông tin đó.",
                )
              }
            >
              Tiếp tục với Google
            </Button>
            <p className="auth-register">
              Chưa có tài khoản?{" "}
              <button
                className="auth-text-button"
                type="button"
                disabled={busy}
                onClick={() =>
                  showHelp(
                    "Đăng ký tài khoản",
                    "Tài khoản quản trị được cấp bởi đơn vị vận hành. Vui lòng liên hệ người phụ trách để được cấp tài khoản và quyền truy cập.",
                  )
                }
              >
                Đăng ký ngay
              </button>
            </p>
            <p className="auth-caption">
              Khu vực dành cho nhân sự quản trị Vietnam Metro.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
