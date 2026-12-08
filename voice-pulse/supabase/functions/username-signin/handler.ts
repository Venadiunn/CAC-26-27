type LoginEnvironment = { url: string; serviceKey: string; publicKey: string };
const origins = new Set(['https://voicepulse.us', 'https://helper.voicepulse.us', 'http://localhost:8081']);

async function digest(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Credentials, request bodies, email lookups and tokens must never be logged. */
export async function usernameSignIn(request: Request, env: LoginEnvironment, fetcher: typeof fetch = fetch) {
  const origin = request.headers.get('Origin');
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin' });
  if (origin && origins.has(origin)) headers.set('Access-Control-Allow-Origin', origin);
  const reply = (status: number, message: string) => Response.json({ error: message }, { status, headers });
  if (origin && !origins.has(origin)) return reply(403, 'This origin is not allowed.');
  if (request.method === 'OPTIONS') {
    headers.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info, x-supabase-api-version');
    headers.set('Access-Control-Allow-Methods', 'POST');
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== 'POST') return reply(405, 'Use POST.');
  // This function authenticates the supplied password itself, before returning a
  // session. The gateway JWT check is disabled to support signed-out users.
  if (request.headers.get('apikey') !== env.publicKey) return reply(401, 'Invalid application key.');
  if (!request.headers.get('content-type')?.includes('application/json')) return reply(415, 'Use JSON.');
  try {
    const reader = request.body?.getReader();
    if (!reader) return reply(400, 'Enter a username and password.');
    let text = ''; let bytes = 0;
    const decoder = new TextDecoder();
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > 2048) { await reader.cancel(); return reply(413, 'Request too large.'); }
        text += decoder.decode(chunk.value, { stream: true });
      }
      text += decoder.decode();
    } finally { reader.releaseLock(); }
    let input: { username?: unknown; password?: unknown };
    try { input = JSON.parse(text); } catch { return reply(400, 'Invalid request.'); }
    if (typeof input?.username !== 'string' || typeof input.password !== 'string') return reply(400, 'Enter a username and password.');
    const username = input.username.trim().toLowerCase();
    if (!/^[a-z][a-z0-9_]{2,23}$/.test(username) || !input.password || input.password.length > 256) return reply(400, 'Enter a valid username and password.');
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const rpc = async (name: string, body: object) => {
      const response = await fetcher(`${env.url}/rest/v1/rpc/${name}`, {
        method: 'POST', headers: { apikey: env.serviceKey, Authorization: `Bearer ${env.serviceKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body), redirect: 'manual', signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error('Account service unavailable');
      return response.json();
    };
    const allowed = await rpc('consume_username_signin_attempt', {
      ip_hash: await digest(`${env.serviceKey}:ip:${ip}`),
      identifier_hash: await digest(`${env.serviceKey}:username:${username}`),
    });
    if (allowed !== true) { headers.set('Retry-After', String(60 - Math.floor(Date.now() / 1000) % 60)); return reply(429, 'Too many attempts. Wait a minute.'); }
    const email = await rpc('username_email', { login_username: username });
    // Make the same password request for unknown names; do not expose lookup
    // results or distinguish a missing username from an incorrect password.
    const response = await fetcher(`${env.url}/auth/v1/token?grant_type=password`, {
      method: 'POST', headers: { apikey: env.publicKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: typeof email === 'string' ? email : `${await digest(username)}@invalid.voicepulse.us`, password: input.password }),
      redirect: 'manual', signal: AbortSignal.timeout(10000),
    });
    if (response.status === 429) { headers.set('Retry-After', '60'); return reply(429, 'Too many attempts. Wait a minute.'); }
    if (response.status >= 500 || response.status >= 300 && response.status < 400) return reply(503, 'Sign-in is temporarily unavailable.');
    if (!response.ok || typeof email !== 'string') return reply(401, 'The username or password is incorrect.');
    const session = await response.json() as { access_token?: unknown; refresh_token?: unknown };
    if (typeof session.access_token !== 'string' || typeof session.refresh_token !== 'string') return reply(503, 'Could not start your session.');
    return Response.json({ access_token: session.access_token, refresh_token: session.refresh_token }, { headers });
  } catch {
    return reply(503, 'Sign-in is temporarily unavailable.');
  }
}
