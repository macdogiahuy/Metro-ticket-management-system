import { App as AntApp, ConfigProvider } from "antd";
import viVN from "antd/locale/vi_VN";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import { queryClient } from "./lib/query-client";
import { AuthProvider } from "./features/admin/auth";
import AdminApp from "./features/admin/AdminApp";
import "./App.css";

export default function App() {
  return (
    <ConfigProvider
      locale={viVN}
      theme={{
        token: {
          colorPrimary: "#b62c08",
          colorInfo: "#b62c08",
          colorText: "#2d2e3b",
          colorBorder: "#e6d5c3",
          borderRadius: 10,
          fontFamily: 'Inter, "Segoe UI", sans-serif',
          fontSize: 14,
          controlHeight: 42,
        },
      }}
    >
      <AntApp>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <AuthProvider>
              <AdminApp />
            </AuthProvider>
          </BrowserRouter>
        </QueryClientProvider>
      </AntApp>
    </ConfigProvider>
  );
}
