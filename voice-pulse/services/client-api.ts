import { Platform } from 'react-native';
import { aiFailureMessage } from '../lib/ai-errors';
import { supabase } from '../lib/supabase';

const configuredOrigin = (process.env.EXPO_PUBLIC_AI_API_URL || '').trim().replace(/\/api\/ai\/?$|\/$/, '');

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

export function getApiOrigin(): string {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.location?.origin) return configuredOrigin;
  const isMetroWeb = __DEV__ && ['localhost', '127.0.0.1'].includes(window.location.hostname);
  return isMetroWeb ? configuredOrigin || 'http://localhost:3000' : window.location.origin;
}

export async function requestApi<T>(path: string, body?: object, timeoutMs = 30_000): Promise<T> {
  const base = getApiOrigin();
  if (!base) {
    throw new ApiError('This service is unavailable in this app build.', 503);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    if (path === '/api/ai' || path.startsWith('/api/ai/')) {
      const session = await supabase?.auth.getSession();
      if (session?.data.session?.access_token) headers.Authorization = `Bearer ${session.data.session.access_token}`;
    }
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (response.redirected || response.status === 401 || response.status === 403) {
      throw new ApiError(response.status === 403 ? 'This request is not permitted.' : 'Sign in or create a VOICE Pulse account to use this feature.', response.redirected ? 401 : response.status);
    }
    const data = response.headers.get('content-type')?.includes('application/json')
      ? await response.json().catch(() => null)
      : null;
    if (response.status === 429) {
      const reset = typeof data?.resetAt === 'string' && Number.isFinite(Date.parse(data.resetAt))
        ? ` Try again after ${new Date(data.resetAt).toLocaleString()}.` : '';
      throw new ApiError((typeof data?.error === 'string' ? data.error : 'The current request limit was reached.') + reset, 429);
    }
    if (!response.ok || !data || typeof data !== 'object') {
      if (response.status >= 500) {
        throw new ApiError(aiFailureMessage(data)
          ?? 'The service could not complete this request. Please try again shortly. Automatic reporting could not be confirmed.', response.status);
      }
      const message = response.status >= 400 && response.status < 500 && typeof data?.error === 'string'
        ? data.error
        : 'The service is unavailable. Try again in a moment.';
      throw new ApiError(message, response.ok ? 502 : response.status);
    }
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (controller.signal.aborted) {
      throw new ApiError('Your connection timed out before a response arrived. Please try again. Automatic reporting could not be confirmed.', 504);
    }
    throw new ApiError('Could not reach the service. Check your connection and try again. Automatic reporting could not be confirmed.', 503);
  } finally {
    clearTimeout(timeout);
  }
}
