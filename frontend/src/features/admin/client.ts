import axios from "axios";
import type { Tokens } from "./types";

export const adminClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080",
  timeout: 20000,
});
let tokens: Tokens | null = null;
let refreshPromise: Promise<Tokens> | null = null;
let sessionVersion = 0;
let onExpired = () => {};

export function setSession(value: Tokens | null, expired?: () => void) {
  tokens = value;
  sessionVersion++;
  refreshPromise = null;
  if (expired) onExpired = expired;
}
adminClient.interceptors.request.use((config) => {
  if (tokens) config.headers.Authorization = `Bearer ${tokens.accessToken}`;
  return config;
});
adminClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config;
    if (
      error.response?.status !== 401 ||
      !tokens ||
      !config ||
      config?.url?.startsWith("/api/v1/auth/")
    )
      throw error;
    if (config._retried) {
      setSession(null);
      onExpired();
      throw error;
    }
    config._retried = true;
    const version = sessionVersion;
    try {
      refreshPromise ??= adminClient
        .post<Tokens>("/api/v1/auth/refresh", {
          refreshToken: tokens.refreshToken,
        })
        .then((r) => r.data);
      const refreshed = await refreshPromise;
      if (version !== sessionVersion)
        throw new Error("Phiên đăng nhập đã thay đổi.");
      tokens = refreshed;
      refreshPromise = null;
      return adminClient(config);
    } catch (refreshError) {
      if (version === sessionVersion) {
        setSession(null);
        onExpired();
      }
      throw refreshError;
    }
  },
);
export async function endSession() {
  const refreshToken = tokens?.refreshToken;
  setSession(null);
  if (refreshToken)
    await adminClient.post("/api/v1/auth/logout", { refreshToken });
}
export function errorMessage(error: unknown): string {
  if (!axios.isAxiosError(error))
    return error instanceof Error
      ? error.message
      : "Không thể hoàn tất thao tác.";
  const problem = error.response?.data;
  const status = error.response?.status;
  if (status === 401)
    return "Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.";
  if (status === 403)
    return "Bạn không có quyền thực hiện thao tác này hoặc chưa thuộc đơn vị vận hành.";
  if (!error.response)
    return "Không kết nối được máy chủ. Vui lòng kiểm tra kết nối và thử lại.";
  const fields =
    problem?.errors && Object.values(problem.errors).flat().join(" ");
  return [
    problem?.detail ||
      fields ||
      problem?.title ||
      "Không thể hoàn tất thao tác.",
    problem?.code ? `(${problem.code})` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
export const adminApi = {
  async list<T>(path: string, params?: object, signal?: AbortSignal) {
    return (
      await adminClient.get<T>(`/api/v1/admin/${path}`, { params, signal })
    ).data;
  },
  async write<T = { id: string }>(
    method: "post" | "put" | "delete",
    path: string,
    data: unknown,
    key: string,
  ) {
    return (
      await adminClient.request<T>({
        method,
        url: `/api/v1/admin/${path}`,
        data: method === "delete" ? undefined : data,
        params: method === "delete" ? data : undefined,
        headers: { "Idempotency-Key": key },
      })
    ).data;
  },
};
// Reuse the key after a lost response; an edited payload is a new operation.
export function submissionKey() {
  let last = "";
  let key = "";
  return (payload: unknown) => {
    const next = JSON.stringify(payload);
    if (next !== last || !key) {
      last = next;
      key = crypto.randomUUID();
    }
    return key;
  };
}
