import { create } from 'zustand';
import { queryClient } from '../lib/query-client';

export type MetroRole = 'Passenger' | 'StationStaff' | 'Admin';

export type SessionUser = {
  userId: string;
  email: string;
  fullName: string;
  roles: MetroRole[];
  profileStatus: string;
};

type SessionState = {
  accessToken: string | null;
  refreshToken: string | null;
  user: SessionUser | null;
  profileLoading: boolean;
  setUser: (user: SessionUser) => void;
  setProfileLoading: (loading: boolean) => void;
  establishSession: (tokens: { accessToken: string; refreshToken: string }, user: SessionUser) => void;
  clearSession: () => void;
};

// Tokens deliberately stay in memory. Auth screens can populate this store once the
// login/refresh flow is connected; no token or private data is written to browser storage.
export const useSessionStore = create<SessionState>((set) => ({
  accessToken: null,
  refreshToken: null,
  user: null,
  profileLoading: false,
  setUser: (user) => set({ user, profileLoading: false }),
  setProfileLoading: (profileLoading) => set({ profileLoading }),
  establishSession: ({ accessToken, refreshToken }, user) => {
    const previousUserId = useSessionStore.getState().user?.userId;
    if (previousUserId && previousUserId !== user.userId) queryClient.clear();
    set({ accessToken, refreshToken, user, profileLoading: false });
  },
  clearSession: () => {
    queryClient.clear();
    set({ accessToken: null, refreshToken: null, user: null, profileLoading: false });
  },
}));
