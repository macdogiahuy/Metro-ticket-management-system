import axios from 'axios';
import { useSessionStore } from '../app/session-store';

export type ApiProblem = {
  status: number;
  code?: string;
  title?: string;
  detail?: string;
  traceId?: string;
  errors?: Record<string, string[]>;
};

const configuredApiUrl = import.meta.env.VITE_API_BASE_URL?.trim();

export const apiClient = axios.create({
  baseURL: (configuredApiUrl || 'http://localhost:5192').replace(/\/$/, ''),
  timeout: 15000,
});

apiClient.interceptors.request.use((config) => {
  const accessToken =
    useSessionStore.getState().accessToken ??
    localStorage.getItem('accessToken') ??
    sessionStorage.getItem('accessToken');
  if (accessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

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
