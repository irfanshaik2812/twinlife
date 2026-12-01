import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseBrowserClient } from '../services/supabaseClient';
import { api } from '../services/api';
import type { ConfigStatus, UserProfile } from '../types/health';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  configStatus: ConfigStatus | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<{ needsEmailConfirm: boolean }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<UserProfile | null>;
  refreshConfig: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [configStatus, setConfigStatus] = useState<ConfigStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshConfig = useCallback(async () => {
    try {
      const status = await api.getConfigStatus();
      setConfigStatus(status);
    } catch {
      // ignore
    }
  }, []);

  const refreshProfile = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const res = await api.getProfile();
      setProfile(res.profile);
      return res.profile;
    } catch {
      setProfile(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    let subscription: { unsubscribe: () => void } | null = null;

    (async () => {
      await refreshConfig();
      const supabase = await getSupabaseBrowserClient();
      if (!supabase) {
        if (mounted) setLoading(false);
        return;
      }

      const { data } = await supabase.auth.getSession();
      if (mounted) {
        setSession(data.session);
        setUser(data.session?.user ?? null);
        if (data.session?.user) {
          await refreshProfile();
        }
        setLoading(false);
      }

      const authListener = supabase.auth.onAuthStateChange((_event, nextSession) => {
        if (!mounted) return;
        setSession(nextSession);
        setUser(nextSession?.user ?? null);
        if (nextSession?.user) {
          void refreshProfile();
        } else {
          setProfile(null);
        }
      });
      subscription = authListener.data.subscription;
    })();

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, [refreshConfig, refreshProfile]);

  const signIn = async (email: string, password: string) => {
    const supabase = await getSupabaseBrowserClient();
    if (!supabase) {
      throw new Error(
        'Supabase connection is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Settings > Secrets.',
      );
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
  };

  const signUp = async (email: string, password: string) => {
    const supabase = await getSupabaseBrowserClient();
    if (!supabase) {
      throw new Error(
        'Supabase connection is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Settings > Secrets.',
      );
    }
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) throw new Error(error.message);
    return { needsEmailConfirm: !data.session };
  };

  const signOut = async () => {
    const supabase = await getSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setSession(null);
    setProfile(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        configStatus,
        loading,
        signIn,
        signUp,
        signOut,
        refreshProfile,
        refreshConfig,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
