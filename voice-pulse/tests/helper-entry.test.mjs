import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../cloudflare/public.ts';

test('public Civic Helper opens the protected AI app without forwarding user text', async () => {
  for (const path of ['/helper', '/helper/']) {
    const response = await worker.fetch(new Request(`https://voicepulse.us${path}?question=private`), {});
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('Location'), 'https://helper.voicepulse.us/helper');
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
  }
});

test('other public app screens still use static assets', async () => {
  const response = await worker.fetch(new Request('https://voicepulse.us/issues'), {
    ASSETS: { fetch: async () => new Response('issues screen') },
  });
  assert.equal(await response.text(), 'issues screen');
});
