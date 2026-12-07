import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, UNAUTHORIZED_EVENT } from '../api/client';
import type { CurrentUser, UserRole } from '../api/types';

interface AuthContextValue {
  user: CurrentUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<CurrentUser>;
  logout: () => Promise<void>;
  hasRole: (...roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * The session lives in an HTTP-only cookie, so the frontend learns "who am I" by calling
 * GET /api/auth/me. The result is cached by TanStack Query under ['me'].
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return (await api.get<CurrentUser>('/auth/me')).data;
      } catch {
        return null;
      }
    },
    staleTime: Infinity,
    retry: false,
  });

  // Replaces the cached session user and drops all other cached data (it belonged to the previous
  // session). The ['me'] query itself must NOT be removed: useQuery above stays subscribed to that
  // query instance, so removing it (e.g. qc.clear()) and re-creating it via setQueryData would
  // leave `me.data` stale and RequireAuth would bounce a freshly signed-in user back to /login.
  const setSession = useCallback(
    (user: CurrentUser | null) => {
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      qc.setQueryData(['me'], user);
    },
    [qc],
  );

  const clearSession = useCallback(() => setSession(null), [setSession]);

  // Any 401 from a data request (e.g. expired cookie) drops the user back to the login page.
  useEffect(() => {
    window.addEventListener(UNAUTHORIZED_EVENT, clearSession);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, clearSession);
  }, [clearSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      const { data } = await api.post<CurrentUser>('/auth/login', { email, password });
      setSession(data);
      return data;
    },
    [setSession],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: me.data ?? null,
      loading: me.isLoading,
      login,
      logout,
      hasRole: (...roles) => !!me.data && roles.includes(me.data.role),
    }),
    [me.data, me.isLoading, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
