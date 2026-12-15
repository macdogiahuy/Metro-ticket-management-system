import { create } from 'zustand';
import { queryClient } from '../lib/query-client';

export type MetroRole = 'Passenger' | 'StationStaff' | 'Admin';

export type SessionUser = {
  userId: string;
  email: string;
  fullName: string;
  roles: MetroRole[];
  profileStatus: string;
  /**
   * ACTIVE operator membership. Roles alone do not grant admin/staff data access: the backend resolves
   * every operator-scoped service through metro.operator_accounts, so an account can hold "Admin" and
   * still get 403 everywhere. Undefined means "not reported" and must not be treated as false.
   */
  operatorMember?: boolean;
};

type SessionTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt?: string | null;
};

type SessionState = {
  sessionVersion: number;
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: string | null;
  user: SessionUser | null;
  profileLoading: boolean;
  setUser: (user: SessionUser) => void;
  setProfileLoading: (loading: boolean) => void;
  establishSession: (tokens: SessionTokens, user: SessionUser) => void;
  updateTokens: (tokens: SessionTokens) => void;
  clearSession: () => void;
};

// Tokens deliberately stay in memory. Auth screens can populate this store once the
// login/refresh flow is connected; no token or private data is written to browser storage.
export const useSessionStore = create<SessionState>((set) => ({
  sessionVersion: 0,
  accessToken: null,
  refreshToken: null,
  expiresAt: null,
  user: null,
  profileLoading: false,
  setUser: (user) => set({ user, profileLoading: false }),
  setProfileLoading: (profileLoading) => set({ profileLoading }),
  establishSession: ({ accessToken, refreshToken, expiresAt = null }, user) => {
    const previousUserId = useSessionStore.getState().user?.userId;
    if (previousUserId && previousUserId !== user.userId) queryClient.clear();
    set((state) => ({ accessToken, refreshToken, expiresAt, user, profileLoading: false, sessionVersion: state.sessionVersion + 1 }));
  },
  updateTokens: ({ accessToken, refreshToken, expiresAt = null }) =>
    set({ accessToken, refreshToken, expiresAt }),
  clearSession: () => {
    queryClient.clear();
    set((state) => ({ accessToken: null, refreshToken: null, expiresAt: null, user: null, profileLoading: false, sessionVersion: state.sessionVersion + 1 }));
  },
}));
