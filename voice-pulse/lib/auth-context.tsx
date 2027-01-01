import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { isSupabaseConfigured, supabase, supabaseConfigurationError } from './supabase';
import { syncLocalDataToCloud } from './storage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { finishAccount, loadAccountProfile, replaceRecoveredPassword, requestAccountCode, signInAccount, verifyRecoveryCode, type AccountProfile } from './account-client';

type AuthContextValue = {
  session: Session | null;
  loading: boolean;
  syncing: boolean;
  syncError: string;
  isConfigured: boolean;
  configurationError: string;
  signIn: (email: string, password: string) => Promise<void>;
  startSignUp: (email: string) => Promise<void>;
  completeAccount: (username: string, password: string) => Promise<void>;
  profile: AccountProfile | null;
  accountLoading: boolean;
  accountError: string;
  refreshAccount: () => Promise<void>;
  requestReset: (email: string) => Promise<void>;
  verifyReset: (email: string, token: string) => Promise<void>;
  recoveryVerified: boolean;
  resetPassword: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
  pendingEmail: string;
  verifyEmail: (email: string, token: string) => Promise<void>;
  resendCode: (email: string) => Promise<void>;
  retryLocalSync: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Authentication request failed. Please try again.';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [pendingEmail, setPendingEmail] = useState('');
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [profileFor, setProfileFor] = useState('');
  const [accountError, setAccountError] = useState('');
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem('voice-pulse:pending-email').then((email) => {
      if (active && email) setPendingEmail(email);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const rememberEmail = async (email: string) => {
    setPendingEmail(email);
    await AsyncStorage.setItem('voice-pulse:pending-email', email).catch(() => undefined);
  };

  useEffect(() => {
    if (!supabase) {
      return;
    }

    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (active) {
        setSession(nextSession);
        setSyncError('');
        if (event === 'PASSWORD_RECOVERY') setRecoveryVerified(true);
        if (event === 'SIGNED_IN') setRecoveryVerified(false);
        if (event === 'SIGNED_OUT') {
          setRecoveryVerified(false); setProfile(null); setProfileFor(''); setAccountError('');
        }
      }
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) {
        return;
      }
      if (error) {
        setSyncError(errorMessage(error));
      }
      setSession(data.session);
      setLoading(false);
    }).catch((error: unknown) => {
      if (active) {
        setSyncError(errorMessage(error));
        setLoading(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id;
  const accountLoading = Boolean(session && profileFor !== session.user.id);
  const refreshAccount = useCallback(async () => {
    if (!supabase || !userId) return;
    setAccountError('');
    try {
      const nextProfile = await loadAccountProfile(supabase, userId);
      setProfile(nextProfile);
      setProfileFor(userId);
    } catch (error) {
      setAccountError(errorMessage(error));
      setProfileFor(userId);
      throw error;
    }
  }, [userId]);
  useEffect(() => {
    let active = true;
    if (supabase && userId) {
      void loadAccountProfile(supabase, userId).then((nextProfile) => {
        if (active) { setProfile(nextProfile); setProfileFor(userId); setAccountError(''); }
      }).catch((error: unknown) => {
        if (active) { setAccountError(errorMessage(error)); setProfileFor(userId); }
      });
    }
    return () => { active = false; };
  }, [userId]);
  const retryLocalSync = useCallback(async () => {
    if (!userId) {
      return;
    }

    setSyncing(true);
    setSyncError('');
    try {
      await syncLocalDataToCloud();
    } catch (error) {
      setSyncError(errorMessage(error));
      throw error;
    } finally {
      setSyncing(false);
    }
  }, [userId]);

  useEffect(() => {
    if (userId) {
      // A changed identity intentionally starts asynchronous local-to-cloud sync.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void retryLocalSync().catch(() => undefined);
    } else {
      setSyncError('');
    }
  }, [userId, retryLocalSync]);

  const value: AuthContextValue = {
    session,
    loading,
    syncing,
    syncError,
    isConfigured: isSupabaseConfigured,
    configurationError: supabaseConfigurationError,
    pendingEmail,
    profile: profileFor === userId ? profile : null,
    accountLoading,
    accountError,
    refreshAccount,
    recoveryVerified,
    verifyEmail: async (email, token) => {
      if (!supabase) throw new Error(supabaseConfigurationError);
      const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
      if (error) throw error;
      if (!data.session) throw new Error('Could not start your session. Please sign in again.');
      setPendingEmail('');
      await AsyncStorage.removeItem('voice-pulse:pending-email').catch(() => undefined);
    },
    resendCode: async (email) => {
      if (!supabase) throw new Error(supabaseConfigurationError);
      await requestAccountCode(supabase, email);
      await rememberEmail(email);
    },
    signIn: async (email, password) => {
      if (!supabase) {
        throw new Error(supabaseConfigurationError);
      }
      try { await signInAccount(supabase, email, password); }
      catch (error) {
        if (error && typeof error === 'object' && 'code' in error && error.code === 'email_not_confirmed' && email.includes('@')) await rememberEmail(email);
        throw error;
      }
    },
    startSignUp: async (email) => {
      if (!supabase) {
        throw new Error(supabaseConfigurationError);
      }
      await requestAccountCode(supabase, email);
      await rememberEmail(email);
    },
    completeAccount: async (username, password) => {
      if (!supabase) throw new Error(supabaseConfigurationError);
      await finishAccount(supabase, username, password);
      await refreshAccount();
    },
    requestReset: async (email) => {
      if (!supabase) throw new Error(supabaseConfigurationError);
      setRecoveryVerified(false);
      const webOrigin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location?.origin : undefined;
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: webOrigin ? `${webOrigin}/reset-password` : undefined,
      });
      if (error) throw error;
      await rememberEmail(email.trim());
    },
    verifyReset: async (email, token) => {
      if (!supabase) throw new Error(supabaseConfigurationError);
      await verifyRecoveryCode(supabase, email, token);
      setRecoveryVerified(true);
    },
    resetPassword: async (password) => {
      if (!supabase) throw new Error(supabaseConfigurationError);
      await replaceRecoveredPassword(supabase, password, recoveryVerified);
      setRecoveryVerified(false);
      setPendingEmail('');
      await AsyncStorage.removeItem('voice-pulse:pending-email').catch(() => undefined);
    },
    signOut: async () => {
      if (!supabase) {
        throw new Error(supabaseConfigurationError);
      }
      const { error } = await supabase.auth.signOut();
      if (error) {
        throw error;
      }
    },
    retryLocalSync,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return value;
}
