import { supabasePublicKey, supabasePublicUrl } from '../lib/supabase-public.ts';

/** Validate with Auth, rather than trusting a client session or user-editable metadata. */
export async function getAccountIdentity(request: Request, authFetch: typeof fetch = (input, init) => fetch(input, init)) {
  const authorization = request.headers.get('Authorization');
  if (!authorization || !/^Bearer [A-Za-z0-9._-]{20,12000}$/.test(authorization)) return null;
  const response = await authFetch(`${supabasePublicUrl}/auth/v1/user`, {
    headers: { apikey: supabasePublicKey, Authorization: authorization },
    signal: AbortSignal.timeout(5_000), redirect: 'manual',
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error('Account verification unavailable');
  const user = await response.json() as { id?: unknown; email_confirmed_at?: unknown; is_anonymous?: unknown };
  if (typeof user.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(user.id)
    || !user.email_confirmed_at || user.is_anonymous === true) return null;
  return { subject: `supabase:${user.id}`, reviewer: false };
}
