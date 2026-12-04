import axios, { type InternalAxiosRequestConfig } from 'axios';
import { useSessionStore } from '../app/session-store';

export type ApiProblem = {
  status: number;
  code?: string;
  title?: string;
  detail?: string;
  traceId?: string;
  errors?: Record<string, string[]>;
};

type RetryableConfig = InternalAxiosRequestConfig & { _retried?: boolean };
type RefreshedTokens = { accessToken: string; refreshToken: string; expiresAt: string };

const configuredApiUrl = import.meta.env.VITE_API_BASE_URL?.trim();
const apiBaseUrl = (configuredApiUrl || 'http://localhost:5192').replace(/\/$/, '');

export const apiClient = axios.create({
  baseURL: apiBaseUrl,
  timeout: 15000,
});

apiClient.interceptors.request.use((config) => {
  const accessToken = useSessionStore.getState().accessToken;
  if (accessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

let refreshInFlight: Promise<RefreshedTokens> | null = null;

async function refreshSessionTokens(refreshToken: string): Promise<RefreshedTokens> {
  if (!refreshInFlight) {
    refreshInFlight = axios
      .post<RefreshedTokens>(`${apiBaseUrl}/api/v1/auth/refresh`, { refreshToken }, { timeout: 15000 })
      .then((res) => res.data)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (!axios.isAxiosError(error)) return Promise.reject(error);
    const config = error.config as RetryableConfig | undefined;
    const url = config?.url ?? '';
    const { refreshToken, updateTokens, clearSession } = useSessionStore.getState();

    const isPublicAuth = /\/api\/v1\/auth\/(login|register|verify-email|refresh|logout)(?:$|\?)/.test(url);
    if (error.response?.status !== 401 || !config || config._retried || !refreshToken || isPublicAuth) {
      return Promise.reject(error);
    }

    config._retried = true;
    try {
      const next = await refreshSessionTokens(refreshToken);
      updateTokens(next);
      config.headers.Authorization = `Bearer ${next.accessToken}`;
      return apiClient.request(config);
    } catch {
      clearSession();
      return Promise.reject(error);
    }
  },
);

export function toApiProblem(error: unknown): ApiProblem {
  if (axios.isAxiosError(error)) {
    const body = error.response?.data as Partial<ApiProblem> | undefined;
    return {
      status: error.response?.status ?? 0,
      code: body?.code,
      title: body?.title,
      detail: body?.detail,
      traceId: body?.traceId,
      errors: body?.errors,
    };
  }

  return { status: 0, title: 'Đã xảy ra lỗi không xác định.' };
}

export function createIdempotencyKey(): string {
  return crypto.randomUUID();
}

export default apiClient;
