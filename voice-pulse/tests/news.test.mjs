import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { approveNews, consumeNews, getNews, getPendingNews, scheduleNews } from '../cloudflare/news.ts';
import { assessRelevance, discoveryStatus, runDiscovery, scheduleDiscovery } from '../cloudflare/news-discovery.ts';
import { handleNewsReview } from '../cloudflare/news-review.ts';
import { inSource, modelAllowed, parseFeed, permittedFetch, publisherLink, verifiedEvidence } from '../cloudflare/news-source.ts';
import { dailyNewsTopics, newsSearchQuery } from '../data/news-search.ts';
import publicWorker from '../cloudflare/public.ts';

function localDb(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(readFileSync(new URL('../cloudflare/migrations/0001_news.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../cloudflare/migrations/0003_news_discovery.sql', import.meta.url), 'utf8'));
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
const issueId = 'education-school-funding-formulas';
const review = {
  verified: true, issueIds: [issueId], jurisdiction: 'Missouri statewide',
  governingBody: 'Missouri State Board of Education', eventOn: '', publishedOn: '',
  officialRecordUrl: '', supportingUrl: '',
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
  assert.equal(await approveNews(db, first.id, '0'.repeat(64), 'reviewer', review), 'conflict');
  assert.equal((await approveNews(db, first.id, first.versionHash, 'reviewer', review)).title, title);
  title = 'Public meeting updated';
  await deliver({ ...jobs[0], windowStart: '2026-12-04T12:00:00.000Z' });
  const second = (await getPendingNews(db))[0];
  assert.equal(second.id, first.id);
  assert.notEqual(second.versionHash, first.versionHash);
  assert.equal((await getNews(db))[0].title, 'Public meeting');
  assert.equal(await approveNews(db, first.id, first.versionHash, 'reviewer', review), 'conflict');
  await approveNews(db, second.id, second.versionHash, 'reviewer', review);
  assert.equal((await getNews(db))[0].title, title);
  title = 'Stale result from another queue delivery';
  await deliver({ ...jobs[1], windowStart: '2026-12-04T06:00:00.000Z' });
  assert.deepEqual(await getPendingNews(db), []);
});

test('reporting and official links go through an exact-version audit before appearing on the public API', async (t) => {
  const DB = localDb(t);
  const env = { DB, NEWS_QUEUE: {}, fetcher: async () => assert.fail('A manually submitted link was fetched') };
  const call = (path, action) => handleNewsReview(new Request(`https://review.example.net/api/review/news${path}`,
    action ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action) } : {},
  ), env, 'reviewer', { searchEnabled: false, modelCheck: false });
  const official = 'https://dese.mo.gov/news/school-finance-board';
  const reporting = 'https://missouriindependent.com/news/school-finance';
  const manual = { title: 'Missouri school finance budget meeting', issueId, publishedOn: '2026-12-02' };
  assert.equal((await call('/submit', { ...manual, url: 'https://www.google.com/url?q=' + reporting })).status, 400);
  assert.equal((await call('/submit', { ...manual, url: reporting + '?utm_source=google' })).status, 202);
  assert.equal((await call('/submit', { ...manual, url: reporting })).status, 409);
  assert.equal((await call('/submit', { ...manual, url: official })).status, 202);
  assert.deepEqual(await getNews(DB), []);
  const publicGet = (path) => publicWorker.fetch(new Request('https://public.example.net' + path), { DB });
  assert.equal((await publicGet('/api/review/news')).status, 404);
  const entries = (await (await call('')).json()).articles;
  const reporter = entries.find((item) => item.canonicalUrl === reporting);
  const agency = entries.find((item) => item.canonicalUrl === official);
  const approval = { action: 'approve', id: reporter.id, versionHash: reporter.versionHash, ...review, publishedOn: '2026-12-02', eventOn: '2026-12-14' };
  assert.equal((await publicGet('/api/news/' + reporter.id)).status, 404);
  assert.equal((await call('', approval)).status, 400, 'Reporting needs a corroborating official record');
  assert.equal((await call('', { ...approval, officialRecordUrl: official, verified: false })).status, 400);
  assert.equal((await call('', { ...approval, officialRecordUrl: official })).status, 200);
  const { articles } = await (await publicGet('/api/news')).json();
  assert.equal(articles.length, 1);
  assert.deepEqual(articles[0].supportingSources, [{ title: 'Official record', url: official }]);
  assert.equal(articles[0].eventDate.slice(0, 10), '2026-12-14');
  assert.equal(articles[0].publishedAt.slice(0, 10), '2026-12-02');
  assert.deepEqual(articles[0].tags, ['Education']);
  assert.equal((await call('', { ...approval, id: agency.id, versionHash: agency.versionHash })).status, 409,
    'There is already a lead for this official record');
  assert.equal((await call('', { action: 'reject', id: agency.id, versionHash: agency.versionHash, reason: 'Already linked on the lead story.' })).status, 200);
  assert.equal((await getPendingNews(DB)).length, 0);
  assert.equal((await publicGet('/api/news/' + agency.id)).status, 404);
});

test('scheduler rotates the catalog by category and rejects out-of-state or non-civic matches', async () => {
  const day = '2026-12-04';
  const topics = dailyNewsTopics(day);
  assert.equal(topics.length, 5);
  assert.equal(new Set(topics.map(({ category }) => category)).size, 5);
  assert.notDeepEqual(topics.map(({ issue }) => issue.id), dailyNewsTopics('2026-12-05').map(({ issue }) => issue.id));
  assert.match(newsSearchQuery(issueId, 2), /Missouri "school finance"/i);
  assert.equal(publisherLink('https://10.0.0.5/path'), undefined);
  const { issue } = topics[0];
  const source = { origin: 'https://reporter.example.net' };
  const subject = `${issue.title} budget hearing`;
  assert.equal(assessRelevance(issue, `Missouri City, Texas, ${subject}`, source, null), null);
  assert.equal(assessRelevance(issue, `Missouri ${issue.title}: vocabulary practice`, source, null), null);
  const ranked = assessRelevance(issue, `Missouri Senate held a ${subject}`, source,
    '2026-12-01T00:00:00.000Z', Date.parse(day));
  assert.equal(ranked.score, 8);
  assert.equal(ranked.governingBody, 'Missouri Senate');
});

test('a failed search counts once, spends no second request, and leaves link intake available', async (t) => {
  const DB = localDb(t);
  const jobs = [];
  const observed = [];
  await DB.prepare("UPDATE news_sources SET discovery_note = 'Local fixture only' WHERE id = 'mo-dese'").run();
  const env = { DB, searchKey: 'fake-local-key', NEWS_QUEUE: { sendBatch: async (batch) => { jobs.push(...batch); } },
    fetcher: async (url, init) => {
      assert.equal(url.origin, 'https://api.search.brave.com');
      assert.equal(url.searchParams.get('safesearch'), 'strict');
      assert.equal(url.searchParams.get('freshness'), 'pm');
      assert.equal(init.headers['X-Subscription-Token'], 'fake-local-key');
      observed.push(url.href);
      return new Response(null, { status: 503 });
    },
  };
  assert.equal(await scheduleDiscovery(env, Date.now()), 5);
  await runDiscovery(env, jobs[0].body);
  await runDiscovery(env, jobs[0].body);
  assert.equal(observed.length, 1);
  assert.match(observed[0], /q=Missouri/);
  assert.equal((await discoveryStatus(DB)).failed, 1);
  assert.equal((await getPendingNews(DB)).length, 0);
  const response = await handleNewsReview(new Request('https://review.example.net/api/review/news/submit', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'School finance hearing', issueId, url: 'https://dese.mo.gov/notice/funding' }),
  }), env, 'reviewer', { searchEnabled: true, modelCheck: false });
  assert.equal(response.status, 202);
  assert.equal((await getPendingNews(DB)).length, 1);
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
