import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import publicApp from '../cloudflare/public.ts';

// Keep the actual Worker origin check and account verifier. Only the Cloudflare runtime class is unavailable in Node.
const bundle = await build({
  entryPoints: ['./cloudflare/helper.ts'], bundle: true, write: false, platform: 'node', format: 'esm',
  plugins: [{ name: 'local-runtime', setup(builder) {
    builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: 'runtime', namespace: 'local' }));
    builder.onLoad({ filter: /^runtime$/, namespace: 'local' }, () => ({ contents: 'export class DurableObject {}' }));
  } }],
});
const helper = (await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))).default;
const origin = 'https://voicepulse.test';
const env = {
  ASSETS: { fetch: req => new Response(new URL(req.url).pathname) },
  ACCOUNT_APP: { fetch: req => helper.fetch(req, {}) },
};

test('redesigned public routes reach the app shell and reviewer pages remain private', async () => {
  for (const path of ['/dashboard', '/interests', '/auth?next=/dashboard', '/helper', '/advocacy?draftId=example']) {
    const response = await publicApp.fetch(new Request(origin + path), env);
    assert.equal(await response.text(), path.split('?')[0]);
  }
  assert.equal((await publicApp.fetch(new Request(origin + '/review'), env)).status, 404);
});

test('www redirects every path and query to the canonical origin without changing the method', async () => {
  const request = new Request('https://www.voicepulse.us/api/ai?next=%2Fissues%2Fexample', { method: 'POST' });
  const response = await publicApp.fetch(request, env);
  assert.equal(response.status, 308);
  assert.equal(response.headers.get('Location'), 'https://voicepulse.us/api/ai?next=%2Fissues%2Fexample');
  const insecure = await publicApp.fetch(new Request('http://www.voicepulse.us/story/example?x=1'), env);
  assert.equal(insecure.status, 308);
  assert.equal(insecure.headers.get('Location'), 'https://voicepulse.us/story/example?x=1');
  const direct = await publicApp.fetch(new Request('https://voicepulse.us/issues/example?x=1'), env);
  assert.equal(await direct.text(), '/issues/example');
});

test('the public Worker routes anonymous AI, usage and report requests to the protected account service', async () => {
  for (const path of ['/api/ai', '/api/ai/usage', '/api/ai/report']) {
    const method = path.endsWith('usage') ? 'GET' : 'POST';
    const request = site => new Request(origin + path, { method, headers: { Origin: site } });
    const guest = await publicApp.fetch(request(origin), env);
    assert.equal(guest.status, 401);
    assert.equal((await guest.json()).code, 'AUTH_REQUIRED');
    const unrelated = await publicApp.fetch(request('https://unrelated.test'), env);
    assert.equal(unrelated.status, 403);
  }
});
