import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { approveNews, consumeNews, getNews, getPendingNews, scheduleNews } from '../cloudflare/news.ts';
import { inSource, modelAllowed, parseFeed, permittedFetch, verifiedEvidence } from '../cloudflare/news-source.ts';

function localDb(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(readFileSync(new URL('../cloudflare/migrations/0001_news.sql', import.meta.url), 'utf8'));
  const statement = (query, params = []) => ({
    bind: (...values) => statement(query, values),
    first: async () => sqlite.prepare(query).get(...params) ?? null,
    all: async () => ({ results: sqlite.prepare(query).all(...params) }),
    runSync: () => ({ meta: { changes: sqlite.prepare(query).run(...params).changes } }),
    run: async () => statement(query, params).runSync(),
  });
  return {
    prepare: statement,
    batch: async (statements) => {
      sqlite.exec('BEGIN');
      try {
        const result = statements.map((item) => item.runSync());
        sqlite.exec('COMMIT');
        return result;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

const county = {
  origin: 'https://www.sccmo.org',
  article_path: '/CivicAlerts.aspx',
  usage_mode: 'link_only',
  crawl_delay_seconds: 1,
};

function feed(title) {
  return `<?xml version="1.0"?><rss version="2.0"><channel><item>
    <title>${title}</title><link>https://www.sccmo.org/CivicAlerts.aspx?aid=999&amp;utm_source=test</link>
    <pubDate>Wed, 02 Dec 2026 16:00:00 GMT</pubDate>
  </item></channel></rss>`;
}

test('source validation rejects cross-origin URLs and extraction with unverified spans', () => {
  assert.throws(() => inSource('https://untrusted.example/CivicAlerts.aspx', county, county.article_path));
  assert.throws(() => parseFeed('<!DOCTYPE rss><rss/>', county));
  const [story] = parseFeed(feed('Public meeting'), county);
  assert.equal(story.canonicalUrl, 'https://www.sccmo.org/CivicAlerts.aspx?aid=999');
  assert.equal(story.publishedAt, '2026-12-02T16:00:00.000Z');
  assert.equal(modelAllowed({ ...county, usage_mode: 'extract', permission_note: 'test' }), false);
  const text = '🚌 Public meeting';
  const span = { kind: 'civic_event', text: 'Public meeting', start: 2, end: 16 };
  assert.deepEqual(verifiedEvidence([span], text), [span]);
  assert.throws(() => verifiedEvidence([{ ...span, start: 3 }], text));
});

test('queue redelivery is idempotent and newer drafts stay private until that exact version is approved', async (t) => {
  const db = localDb(t);
  await db.prepare('UPDATE news_sources SET crawl_delay_seconds = 1').run();
  let title = 'Public meeting';
  const visited = [];
  const jobs = [];
  const env = {
    DB: db,
    NEWS_QUEUE: { sendBatch: async (batch) => { jobs.push(...batch.map((message) => message.body)); } },
    extract: async () => assert.fail('County links reached the extractor'),
    fetcher: async (url) => {
      visited.push(url.pathname);
      return new Response(url.pathname === '/robots.txt' ? 'User-agent: *\nAllow: /' : feed(title));
    },
  };
  assert.equal(await scheduleNews(env, Date.parse('2026-12-04T06:00:00Z')), 2);
  assert.equal(jobs.reduce((count, item) => count + item.limit, 0), 10);
  const deliver = async (body) => {
    let acknowledged = false;
    await consumeNews({ messages: [{ body, attempts: 1, ack: () => { acknowledged = true; },
      retry: () => assert.fail('Unexpected retry') }] }, env);
    assert.equal(acknowledged, true);
  };
  await deliver(jobs[0]);
  const first = (await getPendingNews(db))[0];
  assert.ok(first);
  assert.deepEqual(await getNews(db), []);
  await deliver(jobs[0]);
  assert.equal(visited.filter((item) => item === '/RSSFeed.aspx').length, 1);
  assert.equal(await approveNews(db, first.id, '0'.repeat(64), 'reviewer'), null);
  assert.equal((await approveNews(db, first.id, first.versionHash, 'reviewer')).title, title);
  title = 'Public meeting updated';
  await deliver({ ...jobs[0], windowStart: '2026-12-04T12:00:00.000Z' });
  const second = (await getPendingNews(db))[0];
  assert.equal(second.id, first.id);
  assert.notEqual(second.versionHash, first.versionHash);
  assert.equal((await getNews(db))[0].title, 'Public meeting');
  assert.equal(await approveNews(db, first.id, first.versionHash, 'reviewer'), null);
  await approveNews(db, second.id, second.versionHash, 'reviewer');
  assert.equal((await getNews(db))[0].title, title);
  title = 'Stale result from another queue delivery';
  await deliver({ ...jobs[1], windowStart: '2026-12-04T06:00:00.000Z' });
  assert.deepEqual(await getPendingNews(db), []);
});

test('fetch rejects an unapproved redirect before contacting the destination', async (t) => {
  const db = localDb(t);
  const source = { ...county, origin: 'https://publisher.example' };
  const observed = [];
  const request = async (url) => {
    observed.push(url.href);
    return url.pathname === '/robots.txt'
      ? new Response('User-agent: *\nAllow: /')
      : new Response(null, { status: 302, headers: { Location: 'https://untrusted.example/CivicAlerts.aspx' } });
  };
  await assert.rejects(permittedFetch(
    db, source, 'https://publisher.example/CivicAlerts.aspx', source.article_path, {}, request,
  ), /outside the approved source/);
  assert.equal(observed.length, 2);
  assert.ok(observed.every((url) => url.startsWith(source.origin)));
});
