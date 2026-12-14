import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (failureCount, error) => {
        const status = 'status' in error && typeof error.status === 'number' ? error.status : undefined;
        if (status !== undefined && status > 0 && status < 500) return false;
        return failureCount < 1;
      },
      refetchOnWindowFocus: false,
    },
    mutations: { retry: false },
  },
});

export const queryKeys = {
  session: ['session'] as const,
  user: (userId: string, resource: string) => ['user', userId, resource] as const,
  operator: (operatorCode: string, resource: string) => ['operator', operatorCode, resource] as const,
};
