import assert from 'node:assert/strict';
import test from 'node:test';
import { contentDigest, observePublication, scorePublicationLag } from '../scripts/check-publication-lag.mjs';

const url = 'https://staging.example/api/news/test';
const before = { id: 'test', title: 'Before' };
const after = { id: 'test', title: 'After' };
const approval = Date.parse('2026-12-05T12:00:00Z');
const config = { origin: 'https://staging.example', kind: 'news', id: 'test', approvedAt: new Date(approval).toISOString(),
  previousDigest: contentDigest(before), expectedDigest: contentDigest(after) };
const observe = (time, data, status = 200) => observePublication(config, async () => Response.json(data, { status }), () => approval + time);

test('correction timing requires a before observation and the exact corrected content within five minutes', async () => {
  const baseline = await observe(-1000, { article: before });
  const correction = await observe(300_000, { article: { title: after.title, id: after.id } });
  assert.equal(correction.url, url);
  assert.equal(scorePublicationLag(config, [correction, baseline]).lagMs, 300_000);
  assert.equal(scorePublicationLag(config, [correction, baseline]).meetsTarget, true);
  assert.equal(scorePublicationLag(config, [correction]).meetsTarget, false);
  assert.equal(scorePublicationLag(config, [baseline, await observe(300_001, { article: after })]).meetsTarget, false);
  const replay = await observe(330_000, { article: before });
  const regression = scorePublicationLag(config, [baseline, correction, replay]);
  assert.equal(regression.reverted, true);
  assert.equal(regression.meetsTarget, false);
});

test('withdrawal requires the route-specific missing response and never accepts an outage or generic 404', async () => {
  const withdrawal = { ...config, expectedDigest: null };
  const baseline = await observe(-1000, { article: before });
  const generic = await observe(10_000, { error: 'Route not found.' }, 404);
  const unavailable = await observe(20_000, { error: 'Service unavailable.' }, 503);
  const removed = await observe(30_000, { error: 'This story is unavailable.' }, 404);
  assert.equal(scorePublicationLag(withdrawal, [baseline, generic, unavailable]).meetsTarget, false);
  assert.equal(scorePublicationLag(withdrawal, [baseline, generic, unavailable, removed]).lagMs, 30_000);
});
