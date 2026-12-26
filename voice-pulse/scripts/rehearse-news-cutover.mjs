// Run with Node 22 and --experimental-strip-types. Network access is read-only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { projectApprovedContent } from '../cloudflare/content-publication.ts';
import publicWorker from '../cloudflare/public.ts';

const metadataPath = process.argv[2];
assert(metadataPath, 'Pass a read-only legacy snapshot of article IDs and approval timestamps.');
const origin = 'https://voicepulse.us';
const approvals = JSON.parse(readFileSync(metadataPath, 'utf8'));
assert(Array.isArray(approvals) && approvals.length && approvals.length <= 200);
const dates = new Map(approvals.map(({ id, approvedAt }) => {
  assert(typeof id === 'string' && Number.isFinite(Date.parse(approvedAt)));
  return [id, approvedAt];
}));
assert.equal(dates.size, approvals.length, 'Duplicate decision IDs in snapshot');

const response = await fetch(origin + '/api/news?limit=200', {
  redirect: 'error', signal: AbortSignal.timeout(12000), headers: { Accept: 'application/json' },
});
assert.equal(response.status, 200);
const feed = await response.json();
assert.equal(feed.articles.length, dates.size, 'Capture a fresh approval snapshot and confirm the complete feed first');

const sqlite = new DatabaseSync(':memory:');
function statement(sql, args = []) {
  const query = sqlite.prepare(sql);
  return {
    bind: (...params) => statement(sql, params),
    first: async () => query.get(...args) ?? null,
    all: async () => ({ results: query.all(...args) }),
    run: async () => ({ meta: { changes: query.run(...args).changes } }),
  };
}
const db = { prepare: statement, batch: list => Promise.all(list.map(item => item.all())) };

try {
  sqlite.exec(readFileSync(new URL('../cloudflare/public-migrations/0001_approved_content.sql', import.meta.url), 'utf8'));
  for (const [index, article] of feed.articles.entries()) {
    const releasedAt = dates.get(article.id);
    assert(releasedAt, 'Public article has no matching legacy approval');
    const applied = await projectApprovedContent(db, {
      kind: 'news', itemId: article.id, revision: index + 1, releasedAt, payload: article,
    });
    assert(applied, 'Duplicate public article ID');
  }
  const assets = { fetch: () => new Response('Application shell') };
  const read = path => publicWorker.fetch(new Request(origin + path), { ASSETS: assets, PUBLISHED_DB: db });
  const after = await read('/api/news?limit=200');
  assert.equal(after.status, 200);
  assert.deepEqual(await after.json(), feed, 'List order, public fields or last approved timestamp changed');
  for (const article of feed.articles) {
    const detail = await read('/api/news/' + encodeURIComponent(article.id));
    assert.equal(detail.status, 200);
    assert.deepEqual(await detail.json(), { article });
  }
  assert.equal((await read('/api/news/not-a-published-article')).status, 404);
  assert.equal((await read('/review')).status, 404);
  console.log(`Local cutover parity: ${feed.articles.length} approved records and detail routes; ordering, dates, evidence and public payloads unchanged.`);
  console.log(`Last approval: ${feed.lastUpdatedAt}. No remote writes.`);
} finally {
  sqlite.close();
}
