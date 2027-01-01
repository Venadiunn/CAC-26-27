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
