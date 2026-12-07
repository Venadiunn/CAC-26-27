import assert from 'node:assert/strict';
import test from 'node:test';
import { checkRoute, failureCategory } from '../scripts/check-secure-access.mjs';

test('secure-access checks distinguish certificate, DNS and timeout failures', () => {
  assert.equal(failureCategory({ cause: { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' } }), 'tls');
  assert.equal(failureCategory({ cause: { code: 'ENOTFOUND' } }), 'dns');
  assert.equal(failureCategory({ name: 'TimeoutError' }), 'timeout');
});
test('redirect checks preserve encoded route context and reject loops or foreign targets', async () => {
  const target = 'https://voicepulse.us/auth?next=%2Fhelper';
  const result = await checkRoute('https://www.voicepulse.us/auth?next=%2Fhelper', { url: target, status: 200 },
    async url => url.includes('www.') ? new Response(null, { status: 307, headers: { location: target } }) : new Response('app'));
  assert.equal(result.ok, true);
  assert.equal((await checkRoute('https://voicepulse.us/', { url: 'https://voicepulse.us/', status: 200, requireRedirect: 308 },
    async () => new Response('app'))).ok, false);
  for (const location of ['https://evil.invalid', 'https://www.voicepulse.us/auth']) {
    assert.equal((await checkRoute('https://www.voicepulse.us/auth', { url: target, status: 200 },
      async () => new Response(null, { status: 308, headers: { location } }))).category, 'redirect');
  }
});
