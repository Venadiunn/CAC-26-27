import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import test from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { handlePreviewApi } from '../server/web-api.ts';

test('preview exposes labeled fixtures and the non-preview adapter stays empty', async () => {
  const request = (path) => new Request(`https://preview.test${path}`);
  const fixture = await (await handlePreviewApi(request('/api/news'), true)).json();
  assert.match(fixture.articles[0].title, /preview fixture/i);
  assert.equal((await handlePreviewApi(request(`/api/news/${fixture.articles[0].id}`), true)).status, 200);
  assert.equal((await handlePreviewApi(request('/api/news/unknown'), true)).status, 404);
  assert.equal((await handlePreviewApi(request('/api/news?limit=201'), true)).status, 400);
  assert.equal((await handlePreviewApi(request('/api/news?limit=200'), true)).status, 200);
  assert.deepEqual(await (await handlePreviewApi(request('/api/news'), false)).json(), { articles: [], lastUpdatedAt: null });
  assert.equal((await handlePreviewApi(new Request('https://preview.test/api/ai', { method: 'POST' }), false)).status, 503);
  assert.equal((await handlePreviewApi(request('/api/review/news'), true)).status, 404);
});

test('development HTTP entry point uses the same routing and AI fixture contracts', async (t) => {
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));

  const script = fileURLToPath(new URL('../scripts/local-api-server.mjs', import.meta.url));
  const child = spawn(process.execPath, ['--experimental-strip-types', script], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), VOICE_PULSE_FIXTURE_API: 'true' },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  t.after(() => child.kill());
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 25 && child.exitCode === null; i += 1) {
    try {
      ready = (await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(250) })).ok;
    } catch {
      await setTimeout(120);
    }
    if (ready) break;
  }
  assert.ok(ready, 'The local HTTP server started');
  const payload = { kind: 'ask_civic_helper', question: 'How does a bill become law?' };
  const result = await fetch(`${base}/api/ai`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  assert.equal(result.status, 200);
  assert.equal((await result.json()).mock, true);
  const invalid = await fetch(`${base}/api/ai`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{',
  });
  assert.equal(invalid.status, 400);
  assert.equal((await fetch(`${base}/api/news`)).status, 200);
});
