import assert from 'node:assert/strict';
import test from 'node:test';
import { getAccountIdentity } from '../cloudflare/account-auth.ts';
import publicWorker from '../cloudflare/public.ts';

const token = 'a'.repeat(40);
const request = () => new Request('https://voicepulse.us/api/ai', { headers: { Authorization: `Bearer ${token}` } });
const id = '11111111-2222-3333-4444-555555555555';

test('accounts are verified by Supabase and cannot grant themselves reviewer access', async () => {
  const identity = await getAccountIdentity(request(), async (url, options) => {
    assert.equal(options.headers.Authorization, `Bearer ${token}`);
    assert.ok(options.headers.apikey.startsWith('sb_publishable_'));
    assert.equal(options.redirect, 'manual');
    if (url.endsWith('/auth/v1/user')) return Response.json({ id, email_confirmed_at: '2026-12-07', user_metadata: { reviewer: true } });
    assert.equal(url, `https://qammkrvabchelsefxmiq.supabase.co/rest/v1/account_profiles?user_id=eq.${id}&select=completed_at&limit=1`);
    return Response.json([{ completed_at: '2026-12-08' }]);
  });
  assert.deepEqual(identity, { subject: `supabase:${id}`, reviewer: false });
});

test('verified email alone cannot bypass account setup, and profile outages fail closed', async () => {
  for (const profile of [[], [{}], [{ completed_at: null }]]) {
    const identity = await getAccountIdentity(request(), async url => url.endsWith('/auth/v1/user')
      ? Response.json({ id, email_confirmed_at: '2026-12-08' }) : Response.json(profile));
    assert.equal(identity, null);
  }
  await assert.rejects(getAccountIdentity(request(), async url => url.endsWith('/auth/v1/user')
    ? Response.json({ id, email_confirmed_at: '2026-12-08' }) : new Response(null, { status: 503 })), /unavailable/);
});

test('missing, invalid, anonymous and unconfirmed accounts cannot use AI', async () => {
  assert.equal(await getAccountIdentity(new Request('https://app.test'), () => assert.fail()), null);
  assert.equal(await getAccountIdentity(request(), async () => new Response(null, { status: 401 })), null);
  for (const user of [{ id }, { id, email_confirmed_at: 'now', is_anonymous: true }, { id: 'invalid', email_confirmed_at: 'now' }]) {
    assert.equal(await getAccountIdentity(request(), async () => Response.json(user)), null);
  }
  await assert.rejects(getAccountIdentity(request(), async () => new Response(null, { status: 503 })), /unavailable/);
  await assert.rejects(getAccountIdentity(request(), async () => new Response(null, {
    status: 302, headers: { Location: 'https://unexpected.invalid' },
  })), /unavailable/);
});

test('the public app routes only AI requests to the account gateway and serves Helper locally', async () => {
  for (const path of ['/api/ai', '/api/ai/usage', '/api/ai/report']) {
    const response = await publicWorker.fetch(new Request('https://voicepulse.us' + path, {
      headers: { Authorization: `Bearer ${token}`, Origin: 'https://voicepulse.us' },
    }), { ACCOUNT_APP: { fetch: async req => {
      assert.equal(req.headers.get('Authorization'), `Bearer ${token}`);
      assert.equal(req.headers.get('Origin'), new URL(req.url).origin);
      return Response.json({ gateway: true });
    } } });
    assert.equal(response.status, 200);
  }
  const env = { ACCOUNT_APP: { fetch: () => assert.fail() }, ASSETS: { fetch: async () => new Response('app') } };
  assert.equal(await (await publicWorker.fetch(new Request('https://voicepulse.us/helper'), env)).text(), 'app');
  assert.equal((await publicWorker.fetch(new Request('https://voicepulse.us/review'), env)).status, 404);
});
