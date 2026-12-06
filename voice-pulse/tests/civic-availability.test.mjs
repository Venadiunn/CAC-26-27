import assert from 'node:assert/strict';
import test from 'node:test';
import { scoreAvailability } from '../scripts/score-civic-availability.mjs';
import { probeCivicRelease } from '../scripts/probe-civic-release.mjs';
import { scoreLatency } from '../scripts/check-civic-latency.mjs';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { collectAvailability, handleAvailability } from '../cloudflare/release-availability.ts';

const config = {
  origin: 'https://staging.example', storyId: 'story', issueId: 'guide',
  from: '2026-11-01T00:00:00.000Z', until: '2026-11-15T00:00:00.000Z',
};
const rows = Array.from({ length: 1344 }, (_, index) => ({
  origin: config.origin,
  startedAt: new Date(Date.parse(config.from) + index * 15 * 60_000).toISOString(),
  results: ['/api/news', '/api/news/story', '/api/issues/guide'].map((path) => ({ path, status: 200, ok: true, elapsedMs: 50 })),
}));

test('availability counts every scheduled slot and treats a partial route failure as a failed slot', () => {
  const results = [...rows.slice(0, -6)];
  assert.equal(scoreAvailability(config, results).meetsAvailabilityTarget, true);
  results[0] = { ...results[0], results: results[0].results.slice(0, 2) };
  const report = scoreAvailability(config, results);
  assert.equal(report.missingSlots, 6);
  assert.equal(report.successfulSlots, 1337);
  assert.equal(report.routes['/api/issues/guide'].successes, 1337);
  assert.equal(report.meetsAvailabilityTarget, false);
  assert.throws(() => scoreAvailability(config, [rows[0], rows[0]]), /Multiple observations/);
  assert.throws(() => scoreAvailability(config, [{ ...rows[0], origin: 'https://different.example' }]), /different deployment/);
});

test('the anonymous probe requires the expected JSON and records network failures', async () => {
  const observed = await probeCivicRelease(config, async (url, options) => {
    assert.equal(options.redirect, 'manual');
    if (url.pathname === '/api/news') return Response.json({ articles: [] });
    if (url.pathname === '/api/news/story') return Response.json({ article: { id: 'wrong-story' } });
    throw new DOMException('connect timeout', 'TimeoutError');
  });
  assert.deepEqual(observed.results.map(({ status, ok }) => [status, ok]), [[200, true], [200, false], [null, false]]);
  const notJson = await probeCivicRelease(config, async () => new Response('<html>SPA fallback</html>'));
  assert.ok(notJson.results.every(({ ok }) => !ok));
  const redirect = await probeCivicRelease(config, async () => new Response(null, {
    status: 302, headers: { Location: 'https://untrusted.example/' },
  }));
  assert.ok(redirect.results.every(({ status, ok }) => status === 302 && !ok));
  await assert.rejects(probeCivicRelease({ ...config, issueId: null }), /published story ID/);
});

test('hosted probes preserve the first scheduled result and keep manual checks out of gate evidence', async (t) => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(readFileSync(new URL('../cloudflare/migrations/0012_release_availability.sql', import.meta.url), 'utf8'));
  const statement = (sql, params = []) => ({
    bind: (...values) => statement(sql, values),
    all: async () => ({ results: sqlite.prepare(sql).all(...params) }),
    run: async () => ({ meta: { changes: sqlite.prepare(sql).run(...params).changes } }),
  });
  const env = { DB: { prepare: statement }, RELEASE_PROBE_ORIGIN: config.origin,
    RELEASE_PROBE_STORY_ID: config.storyId, RELEASE_PROBE_ISSUE_ID: config.issueId };
  const scheduled = Date.now();
  const first = await collectAvailability(env, scheduled, 'scheduled', async () => Response.json({ error: 'Outage' }, { status: 503 }));
  assert.equal(first.recorded, true);
  const duplicate = await collectAvailability(env, scheduled, 'scheduled', () => assert.fail('A failed slot was retried'));
  assert.equal(duplicate.reason, 'already-recorded');
  const manual = await collectAvailability(env, scheduled, 'manual', async (url) => Response.json(url.pathname === '/api/news'
    ? { articles: [] } : url.pathname.includes('/issues/') ? { issue: { id: config.issueId } } : { article: { id: config.storyId } }));
  assert.ok(manual.results.every(row => row.ok));
  assert.equal((await collectAvailability(env, scheduled - 900_000, 'scheduled')).reason, 'outside-slot');
  const from = new Date(Math.floor(scheduled / 900_000) * 900_000).toISOString();
  const until = new Date().toISOString();
  const response = await handleAvailability(new Request('https://review.test/api/review/availability?' + new URLSearchParams({ from, until })), env);
  assert.equal(response.status, 200);
  const exported = (await response.text()).trim().split('\n').map(JSON.parse);
  assert.equal(exported.length, 1);
  assert.ok(exported[0].results.every(row => row.status === 503 && !row.ok));
  assert.ok(exported[0].scheduledAt);
});

test('scheduled observations must start in their own slot and missing results never pass', () => {
  const incomplete = { ...rows[0], scheduledAt: config.from, results: [] };
  assert.equal(scoreAvailability(config, [incomplete]).successfulSlots, 0);
  assert.throws(() => scoreAvailability(config, [{ ...incomplete, startedAt: '2026-11-01T00:15:00.000Z' }]), /outside its assigned/);
});

test('latency uses both regions and all 12,000 scheduled requests', () => {
  const settings = { ...config, startAt: config.from, regions: ['first', 'second'] };
  const runs = settings.regions.map((region, offset) => ({
    region, origin: settings.origin, startAt: settings.startAt,
    rows: Array.from({ length: 6_000 }, (_, slot) => ({
      ...rows[0].results[(slot + offset) % 3], elapsedMs: offset ? 500 : 50, slot, delayMs: 3,
    })),
  }));
  assert.equal(scoreLatency(settings, runs).meetsLatencyTarget, true);
  assert.equal(scoreLatency(settings, runs).p95Ms, 500);
  const [first, second] = runs;
  const missing = scoreLatency(settings, [first, { ...second, rows: second.rows.slice(1) }]);
  assert.equal(missing.successful, 11_999);
  assert.equal(missing.meetsLatencyTarget, false);
  const overloaded = scoreLatency(settings, [first, {
    ...second, rows: second.rows.map((row) => ({ ...row, elapsedMs: 500.1 })),
  }]);
  assert.equal(overloaded.meetsLatencyTarget, false);
  const unavailable = scoreLatency(settings, [first, {
    ...second, rows: second.rows.map((row) => ({ ...row, status: 503 })),
  }]);
  assert.equal(unavailable.p95Ms, null);
  assert.equal(unavailable.meetsLatencyTarget, false);
  assert.throws(() => scoreLatency(settings, [first, first]), /each configured region/);
});
