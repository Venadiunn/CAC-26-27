import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback, useSyncExternalStore } from 'react';
import { requestApi } from './client-api';
import { issueRecords } from './issues';
import { refreshIssueCatalog, type Catalog } from './issue-catalog-cache';

const cacheKey = `voice-pulse:issues:v1:${process.env.EXPO_PUBLIC_AI_API_URL || 'same-origin'}`;
const bundled: Catalog = { records: issueRecords, source: 'bundled', loading: false, downloadedAt: null };
let current: Catalog = { ...bundled, loading: true };
let request: Promise<void> | undefined;
let loadedAt = 0;
const listeners = new Set<(catalog: Catalog) => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const snapshot = () => current;
const serverSnapshot = () => bundled;

function update(catalog: Catalog) {
  current = catalog;
  for (const listener of listeners) listener(catalog);
}

async function refreshCatalog() {
  try {
    await refreshIssueCatalog(current, { bundled, update,
      read: () => AsyncStorage.getItem(cacheKey),
      write: (value) => AsyncStorage.setItem(cacheKey, value),
      request: () => requestApi<unknown>('/api/issues?view=guides', undefined, 5_000),
    });
  } finally {
    loadedAt = Date.now();
  }
}

export function useIssueCatalog(): Catalog {
  const catalog = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  useFocusEffect(useCallback(() => {
    if (!request && Date.now() - loadedAt >= 30_000) {
      request = refreshCatalog().finally(() => { request = undefined; });
    }
  }, []));
  return catalog;
}
