import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { adminClient, endSession, setSession } from "./client";
import type { Me, Tokens } from "./types";

type Auth = {
  user: Me | null;
  expired: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};
const AuthContext = createContext<Auth | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [expired, setExpired] = useState(false);
  const cache = useQueryClient();
  const clear = () => {
    setUser(null);
    cache.clear();
  };
  const login = async (email: string, password: string) => {
    const { data } = await adminClient.post<Tokens>("/api/v1/auth/login", {
      email,
      password,
    });
    setSession(data, () => {
      clear();
      setExpired(true);
    });
    try {
      const me = (await adminClient.get<Me>("/api/v1/auth/me")).data;
      setUser(me);
      setExpired(false);
    } catch (error) {
      await endSession().catch(() => {});
      clear();
      throw error;
    }
  };
  const logout = async () => {
    clear();
    setExpired(false);
    await endSession();
  };
  return (
    <AuthContext.Provider value={{ user, expired, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("AuthProvider is required");
  return auth;
}
