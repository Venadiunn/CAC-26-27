const configuredOrigin = (process.env.EXPO_PUBLIC_AI_API_URL || '').trim().replace(/\/api\/ai\/?$|\/$/, '');

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function requestApi<T>(path: string, body?: object, timeoutMs = 30_000): Promise<T> {
  const isWeb = typeof window !== 'undefined' && Boolean(window.location?.origin);
  const isMetroWeb = isWeb && __DEV__ && ['localhost', '127.0.0.1'].includes(window.location.hostname);
  const base = isWeb && !isMetroWeb ? window.location.origin : configuredOrigin || (isMetroWeb ? 'http://localhost:3000' : '');
  if (!base) {
    throw new ApiError('This service is unavailable in this app build.', 503);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (response.redirected || response.status === 401 || response.status === 403) {
      throw new ApiError('This feature requires an authorized pilot account.', response.redirected ? 401 : response.status);
    }
    if (response.status === 429) {
      throw new ApiError('You’ve reached the current request limit. Try again later.', 429);
    }
    const data = response.headers.get('content-type')?.includes('application/json')
      ? await response.json().catch(() => null)
      : null;
    if (!response.ok || !data || typeof data !== 'object') {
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
      throw new ApiError('The request timed out. Try again in a moment.', 504);
    }
    throw new ApiError('Could not reach the service. Check your connection and try again.', 503);
  } finally {
    clearTimeout(timeout);
  }
}
