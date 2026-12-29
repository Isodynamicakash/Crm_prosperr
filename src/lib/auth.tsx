import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, getToken, setToken, setUnauthorizedHandler } from './api';
import type { Role, Token, UserView } from './types';

interface AuthState {
  user: UserView | null;
  loading: boolean;
  /** signed in with several roles and hasn't picked one yet this session */
  needsRole: boolean;
  switchRole: (role: Role) => Promise<void>;
  signInWithGoogle: (idToken: string) => Promise<void>;
  devSignIn: (email: string) => Promise<void>;
  signOut: () => void;
  is: (...roles: Role[]) => boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserView | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsRole, setNeedsRole] = useState(false);
  const qc = useQueryClient();

  const signOut = useCallback(() => {
    setToken(null);
    setUser(null);
    setNeedsRole(false);
    forget();
    qc.clear();
  }, [qc]);

  useEffect(() => {
    setUnauthorizedHandler(signOut);
    if (!getToken()) { setLoading(false); return; }
    api.get<UserView>('/api/auth/me').then((u) => { setUser(u); setNeedsRole(multi(u) && !picked(u)); })
      .catch(() => setToken(null)).finally(() => setLoading(false));
  }, [signOut]);

  // a fresh sign-in: people with several roles choose which one to work as
  const accept = (t: Token) => {
    setToken(t.accessToken); setUser(t.user);
    forget();
    setNeedsRole(multi(t.user));
  };

  const value = useMemo<AuthState>(() => ({
    user,
    loading,
    signInWithGoogle: async (idToken) => accept(await api.post<Token>('/api/auth/google', { idToken })),
    devSignIn: async (email) => accept(await api.post<Token>('/api/auth/dev-login', { email })),
    signOut,
    needsRole,
    switchRole: async (role) => {
      const t = await api.post<Token>('/api/auth/switch-role', { role });
      qc.clear();                                   // everything cached belongs to the old role
      setToken(t.accessToken); setUser(t.user); setNeedsRole(false);
      remember(t.user);
    },
    is: (...roles) => !!user && roles.includes(user.role),
  }), [user, loading, signOut, needsRole, qc]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}

export const isLeadership = (r?: Role) => r === 'MANAGER' || r === 'ADMIN';

/** Does this person hold the role, as main or extra role? (for AE / BDR pickers) */
export const hasRole = (u: Pick<UserView, 'role' | 'roles'> | null | undefined, r: Role) => !!u && (u.role === r || !!u.roles?.includes(r));

/**
 * Someone with several roles (e.g. AE + Admin) picks one at every sign-in. The pick is remembered with the set of roles
 * it was made for, so if an admin later gives them another role (or takes one away), they're asked again.
 */
const PICKED = 'crm.rolePicked';
const multi = (u: UserView) => (u.roles?.length ?? 1) > 1;
const signature = (u: UserView) => `${u.id}:${[...(u.roles ?? [u.role])].sort().join(',')}`;
const picked = (u: UserView) => { try { return localStorage.getItem(PICKED) === signature(u); } catch { return false; } };
const remember = (u: UserView) => { try { localStorage.setItem(PICKED, signature(u)); } catch { /* private mode */ } };
const forget = () => { try { localStorage.removeItem(PICKED); sessionStorage.removeItem(PICKED); } catch { /* private mode */ } };
