import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { useAuth } from './auth-context';
import { createInterestStore, type Topic } from './interests';
import { supabase } from './supabase';

async function withDeadline<T>(request: (signal: AbortSignal) => PromiseLike<T>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try { return await request(controller.signal); }
  finally { clearTimeout(timer); }
}

const ports = {
  read: (key: string) => AsyncStorage.getItem(key),
  write: (key: string, value: string) => AsyncStorage.setItem(key, value),
  async fetch(owner: string) {
    if (!supabase) throw new Error('No connection');
    const { data, error } = await withDeadline(signal => supabase!.from('civic_interests').select('topics')
      .eq('user_id', owner).abortSignal(signal).maybeSingle());
    if (error) throw error;
    return data?.topics;
  },
  async push(owner: string, topics: Topic[]) {
    if (!supabase) throw new Error('No connection');
    const { error } = await withDeadline(signal => supabase!.from('civic_interests').upsert({ user_id: owner, topics })
      .abortSignal(signal));
    if (error) throw error;
  },
};

const InterestContext = createContext<ReturnType<typeof createInterestStore> | null>(null);

export function InterestProvider({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  const owner = session?.user.id ?? null;
  const store = useMemo(() => createInterestStore(owner, ports), [owner]);
  useEffect(() => {
    if (loading) return;
    const refresh = () => { void store.refresh(); };
    refresh();
    if (!owner) return;
    const subscription = AppState.addEventListener('change', status => {
      if (status === 'active') refresh();
    });
    if (Platform.OS === 'web') window.addEventListener('online', refresh);
    return () => {
      subscription.remove();
      if (Platform.OS === 'web') window.removeEventListener('online', refresh);
    };
  }, [loading, owner, store]);
  return <InterestContext.Provider value={store}>{children}</InterestContext.Provider>;
}

export function useInterests() {
  const store = useContext(InterestContext);
  if (!store) throw new Error('InterestProvider missing');
  const state = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  return { ...state, ...store };
}
