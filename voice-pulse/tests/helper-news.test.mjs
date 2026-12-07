import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from 'node:test';
import { build } from 'esbuild';

async function helper(signedIn = true) {
  const bundle = await build({ entryPoints: ['./cloudflare/helper.ts'], bundle: true, write: false,
    format: 'esm', platform: 'node', plugins: [{ name: 'platform-fixtures', setup(builder) {
      builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: 'base', namespace: 'fixture' }));
      builder.onLoad({ filter: /^base$/, namespace: 'fixture' }, () => ({ contents: 'export class DurableObject {}' }));
      builder.onResolve({ filter: /^\.\/access\.ts$/ }, () => ({ path: 'access', namespace: 'fixture' }));
      builder.onLoad({ filter: /^access$/, namespace: 'fixture' }, () => ({ contents:
        `export async function getIdentity(){return ${signedIn ? "{subject:'tester'}" : 'null'};}
         export function isSameOrigin(){return true;}` }));
    } }] });
  return (await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))).default;
}

test('Helper news list and details use the public catalogue without forwarding private headers', async () => {
  const worker = await helper();
  for (const path of ['/api/news?limit=200', '/api/news/county-story']) {
    const response = await worker.fetch(new Request('https://helper.test' + path, { headers: {
      Cookie: 'private', Authorization: 'Bearer private', 'Cf-Access-Jwt-Assertion': 'private',
    } }), { PUBLIC_APP: { fetch: () => assert.fail('News reached the AI context service') },
      NEWS_APP: { fetch: async request => {
        assert.equal(new URL(request.url).pathname + new URL(request.url).search, path);
        assert.deepEqual([...request.headers], [['accept', 'application/json']]);
        return Response.json({ catalogue: 'public' });
      } } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { catalogue: 'public' });
  }
});

test('Helper keeps news public, requires accounts for AI, and rejects news writes', async () => {
  const anonymous = await helper(false);
  assert.equal((await anonymous.fetch(new Request('https://helper.test/api/ai'), {})).status, 401);
  assert.equal((await anonymous.fetch(new Request('https://helper.test/api/news'), {
    NEWS_APP: { fetch: async () => Response.json({ articles: [] }) },
  })).status, 200);
  const worker = await helper();
  const response = await worker.fetch(new Request('https://helper.test/api/news/story', { method: 'POST' }), {});
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('Allow'), 'GET');
});

test('public news outages are explicit and never silently substitute the staging feed', async () => {
  const worker = await helper();
  for (const NEWS_APP of [undefined, { fetch: async () => { throw new Error('offline'); } },
    { fetch: async () => Response.json({ error: 'upstream unavailable' }, { status: 503 }) }]) {
    const response = await worker.fetch(new Request('https://helper.test/api/news'), {
      NEWS_APP, PUBLIC_APP: { fetch: () => assert.fail('Staging fallback hides missing news') },
    });
    assert.equal(response.status, 503);
  }
});

test('issue routes keep reviewed context, while account users cannot reach review tools', async () => {
  const worker = await helper();
  for (const path of ['/api/issues/guide']) {
    const response = await worker.fetch(new Request('https://helper.test' + path), {
      NEWS_APP: { fetch: () => assert.fail('Private route reached public catalogue') },
      PUBLIC_APP: { fetch: async () => Response.json({ service: 'reviewed' }) },
    });
    assert.deepEqual(await response.json(), { service: 'reviewed' });
  }
  assert.equal((await worker.fetch(new Request('https://helper.test/api/review/news'), {})).status, 404);
  assert.equal((await worker.fetch(new Request('https://helper.test/review'), {})).status, 404);
});
