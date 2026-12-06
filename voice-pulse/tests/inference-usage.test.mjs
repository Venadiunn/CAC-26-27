import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { build } from 'esbuild';

async function loadWorker(entryPoint, stubAccess = false) {
  const bundle = await build({ entryPoints: [entryPoint], bundle: true, write: false, format: 'esm', platform: 'node',
    plugins: [{ name: 'test-platform-and-identity', setup(builder) {
      builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: 'base', namespace: 'test' }));
      builder.onLoad({ filter: /^base$/, namespace: 'test' }, () => ({
        contents: 'export class DurableObject {}', loader: 'js',
      }));
      if (stubAccess) {
        builder.onResolve({ filter: /^\.\/access\.ts$/ }, () => ({ path: 'access', namespace: 'test' }));
        builder.onLoad({ filter: /^access$/, namespace: 'test' }, () => ({
          contents: `export async function getIdentity() { return { subject: 'controlled-reviewer', reviewer: true }; }
            export function isSameOrigin() { return true; }`, loader: 'js',
        }));
      }
    } }],
  });
  return (await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))).default;
}

test('reviewer usage preserves the hashed actor through gateway, inference and shared quota', async () => {
  const [gateway, inference] = await Promise.all([
    loadWorker('./cloudflare/pilot.ts', true), loadWorker('./cloudflare/inference.ts'),
  ]);
  const actor = createHash('sha256').update('controlled-reviewer').digest('hex');
  const observed = [];
  const inferenceEnv = { AI_QUOTA: { getByName(name) {
    assert.equal(name, 'model-quota');
    return { async fetch(url, init) {
      const request = new Request(url, init);
      observed.push(request);
      return Response.json({ calls: 37, testerCalls: request.headers.get('X-Voice-Actor') === actor ? 37 : 0 });
    } };
  } } };
  const env = { AI_EVALUATION_MODE: 'true', INFERENCE: { fetch: (url, init) => inference.fetch(new Request(url, init), inferenceEnv) } };
  const response = await gateway.fetch(new Request('https://evaluation.test/api/review/ai-usage', {
    headers: { Cookie: 'private-cookie', 'Cf-Access-Jwt-Assertion': 'private-jwt' },
  }), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { calls: 37, testerCalls: 37 });
  assert.equal(observed.length, 1);
  assert.equal(observed[0].headers.get('X-Voice-Actor'), actor);
  assert.equal(observed[0].headers.get('Cookie'), null);
  assert.equal(observed[0].headers.get('Cf-Access-Jwt-Assertion'), null);
});

test('private usage rejects missing or malformed actors without reading quota or invoking AI', async () => {
  const inference = await loadWorker('./cloudflare/inference.ts');
  for (const actor of ['', 'unhashed-identity', 'a'.repeat(63), 'A'.repeat(64)]) {
    const response = await inference.fetch(new Request('https://inference.internal/usage', {
      headers: actor ? { 'X-Voice-Actor': actor } : {},
    }), {});
    assert.equal(response.status, 401);
  }
});
