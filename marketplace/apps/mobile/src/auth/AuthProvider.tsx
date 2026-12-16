import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthSession, MeUser } from '@cm/shared';
import { api, onSessionExpired } from '@/api';
import { tokenStore } from './tokenStore';

type Status = 'restoring' | 'signedOut' | 'signedIn';

interface AuthContextValue {
  status: Status;
  user: MeUser | null;
  /** Set when the session ended without the user signing out. */
  expired: boolean;
  signIn(email: string, password: string): Promise<MeUser>;
  acceptSession(session: AuthSession): Promise<MeUser>;
  setUser(user: MeUser): void;
  refreshUser(): Promise<MeUser | null>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status>('restoring');
  const [user, setUserState] = useState<MeUser | null>(null);
  const [expired, setExpired] = useState(false);
  const mounted = useRef(true);

  const reset = useCallback(() => {
    setUserState(null);
    setStatus('signedOut');
    qc.clear();
  }, [qc]);

  useEffect(() => {
    mounted.current = true;
    const off = onSessionExpired(() => {
      setExpired(true);
      reset();
    });
    (async () => {
      const { refreshToken } = await tokenStore.load();
      if (!refreshToken) {
        setStatus('signedOut');
        return;
      }
      try {
        const ok = await api.refresh();
        if (!ok) throw new Error('refresh failed');
        const me = await api.get<MeUser>('/v1/me');
        if (!mounted.current) return;
        setUserState(me);
        setStatus('signedIn');
      } catch {
        await tokenStore.clear();
        if (mounted.current) setStatus('signedOut');
      }
    })();
    return () => {
      mounted.current = false;
      off();
    };
  }, [reset]);

  const acceptSession = useCallback(async (session: AuthSession) => {
    await tokenStore.set(session);
    setExpired(false);
    setUserState(session.user);
    setStatus('signedIn');
    return session.user;
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const session = await api.post<AuthSession>('/v1/auth/login', { email, password }, { anonymous: true });
      return acceptSession(session);
    },
    [acceptSession],
  );

  const refreshUser = useCallback(async () => {
    try {
      const me = await api.get<MeUser>('/v1/me');
      setUserState(me);
      return me;
    } catch {
      return null;
    }
  }, []);

  const signOut = useCallback(async () => {
    const { refreshToken } = tokenStore.get();
    if (refreshToken) {
      await api.post('/v1/auth/logout', { refreshToken }, { anonymous: true }).catch(() => undefined);
    }
    await tokenStore.clear();
    setExpired(false);
    reset();
  }, [reset]);

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, expired, signIn, acceptSession, setUser: setUserState, refreshUser, signOut }),
    [status, user, expired, signIn, acceptSession, refreshUser, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** Role of the signed-in customer, defaulting to business while signing out. */
export function useRole(): 'business' | 'creator' {
  const { user } = useAuth();
  return user?.role === 'creator' ? 'creator' : 'business';
}
