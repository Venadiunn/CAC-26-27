import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { projectApprovedContent, publishContent } from '../cloudflare/content-publication.ts';
import { auditPublication } from '../cloudflare/publication-audit.ts';
import { handleIssueReview } from '../cloudflare/issue-review.ts';
import { pilotIssueClaimDraft } from '../cloudflare/pilot-issue-claim-drafts.ts';
import { pilotIssueWatches } from '../data/pilot-issue-watches.mjs';
import { auditIssueClaims } from '../cloudflare/issue-claim-audit.ts';
import { checkIssueSource, scheduleIssueSources } from '../cloudflare/issue-source-monitor.ts';
import { exportIssueSourceChanges, handleIssueSourceReview } from '../cloudflare/issue-source-review.ts';
import { issueClaimStatus } from '../data/issue-claims.ts';
import { approveNews, consumeNews, getNews, getPendingNews, scheduleNews } from '../cloudflare/news.ts';
import { assessRelevance, discoveryStatus, runDiscovery, scheduleDiscovery } from '../cloudflare/news-discovery.ts';
import { handleNewsReview } from '../cloudflare/news-review.ts';
import { handleNewsShadowExport } from '../cloudflare/news-shadow.ts';
import { officialIndexLink, senateDailyActionMetadata, sosRegisterMetadata } from '../cloudflare/news-official-index.ts';
import { inSource, modelAllowed, parseFeed, permittedFetch, publisherLink, verifiedEvidence } from '../cloudflare/news-source.ts';
import { dailyNewsTopics, newsSearchQuery } from '../data/news-search.ts';
import { issueCatalog } from '../data/issues-data.js';
import publicWorker from '../cloudflare/public.ts';
import { getPublishedIssueNews } from '../cloudflare/published-news.ts';
import { scoreIssueShadow } from '../scripts/score-issue-shadow.mjs';

function localDb(t, prepareDatabase, approvedOnly = false) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  const migrations = approvedOnly ? ['public-migrations/0001_approved_content.sql']
    : ['migrations/0001_news.sql', 'migrations/0003_news_discovery.sql', 'migrations/0009_official_news_indexes.sql',
      'migrations/0010_senate_daily_actions.sql', 'migrations/0011_news_intake_outcomes.sql'];
  for (const migration of migrations) sqlite.exec(readFileSync(new URL('../cloudflare/' + migration, import.meta.url), 'utf8'));
  prepareDatabase?.(sqlite);
  const totalChanges = () => sqlite.prepare('SELECT total_changes() AS total').get().total;
  const mutate = (query, params) => {
    const before = totalChanges();
    sqlite.prepare(query).run(...params);
    // Cloudflare D1 includes SQL trigger mutations in the statement count.
    return { meta: { changes: totalChanges() - before } };
  };
  const statement = (query, params = []) => ({
    bind: (...values) => statement(query, values),
    first: async () => sqlite.prepare(query).get(...params) ?? null,
    all: async () => ({ results: sqlite.prepare(query).all(...params) }),
    runSync: () => /^\s*SELECT\b/.test(query)
      ? { results: sqlite.prepare(query).all(...params) }
      : mutate(query, params),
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

test('the Missouri Register adapter accepts dated issue pages and rejects mismatched paths', () => {
  const base = 'https://www.sos.mo.gov';
  const label = 'January 4, 2027 - Volume 52, Number 1';
  const expected = { title: 'Missouri Register · Volume 52, Number 1', publishedAt: '2027-01-04T00:00:00.000Z' };
  assert.deepEqual(sosRegisterMetadata(new URL(base + '/adrules/moreg/2027/v52/n1'), label), expected);
  assert.deepEqual(sosRegisterMetadata(new URL(base + '/default.aspx?PageID=1234'), label), expected);
  for (const path of ['/adrules/moreg/2026/v52/n1', '/adrules/moreg/2027/v52/n2', '/adrules/moreg/2027', '/adrules/moreg/2027/v52/n1?redirect=1']) {
    assert.equal(sosRegisterMetadata(new URL(base + path), label), undefined);
  }
});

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
  const db = localDb(t, (sqlite) => {
    for (const filename of ['0004_content_publication.sql', '0008_news_shadow.sql']) {
      sqlite.exec(readFileSync(new URL('../cloudflare/migrations/' + filename, import.meta.url), 'utf8'));
    }
  });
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
  assert.equal((await db.prepare('SELECT outcome FROM news_feed_runs WHERE source_id = ? AND window_start = ?')
    .bind(jobs[0].sourceId, jobs[0].windowStart).first()).outcome, 'success');
  const first = (await getPendingNews(db))[0];
  assert.ok(first);
  assert.deepEqual(await getNews(db), []);
  await assert.rejects(db.prepare('UPDATE news_articles SET published_hash = pending_hash WHERE id = ?').bind(first.id).run(), /requires an approved version/);
  assert.deepEqual((await db.prepare('SELECT revision FROM content_publication_jobs').all()).results, []);
  await deliver(jobs[0]);
  assert.equal(visited.filter((item) => item === '/RSSFeed.aspx').length, 1);
  assert.equal(await approveNews(db, first.id, '0'.repeat(64), 'reviewer', review), 'conflict');
  assert.equal((await approveNews(db, first.id, first.versionHash, 'reviewer', review)).title, title);
  title = 'Public meeting updated';
  await deliver({ ...jobs[0], windowStart: '2026-12-04T08:00:00.000Z' });
  const second = (await getPendingNews(db))[0];
  assert.equal(second.id, first.id);
  assert.notEqual(second.versionHash, first.versionHash);
  assert.equal((await getNews(db))[0].title, 'Public meeting');
  assert.equal(await approveNews(db, first.id, first.versionHash, 'reviewer', review), 'conflict');
  await approveNews(db, second.id, second.versionHash, 'reviewer', review);
  assert.equal((await getNews(db))[0].title, title);
  const releases = await db.prepare('SELECT version_hash FROM content_publication_jobs ORDER BY revision').all();
  assert.deepEqual(releases.results.map((entry) => entry.version_hash), [first.versionHash, second.versionHash]);
  title = 'Stale result from another queue delivery';
  await deliver({ ...jobs[1], windowStart: '2026-12-04T06:00:00.000Z' });
  assert.deepEqual(await getPendingNews(db), []);
  const from = new Date(Date.now() - 86_400_000).toISOString();
  const until = new Date().toISOString();
  const shadow = await (await handleNewsShadowExport(new Request(
    'https://pilot.example.net/api/review/news-shadow?' + new URLSearchParams({ from, until }),
  ), db)).json();
  assert.deepEqual(shadow.candidates.map(({ versionHash }) => versionHash).sort(), [first.versionHash, second.versionHash].sort());
  assert.ok(shadow.candidates.every((candidate) => candidate.approvedAt && !Object.hasOwn(candidate, 'approvedBy')));
});

test('the approved-only store ignores obsolete upserts after corrections and withdrawals', async (t) => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(readFileSync(new URL('../cloudflare/public-migrations/0001_approved_content.sql', import.meta.url), 'utf8'));
  const db = { prepare: (query) => ({ bind: (...params) => ({ run: async () => ({
    meta: { changes: sqlite.prepare(query).run(...params).changes },
  }) }) }) };
  const base = { kind: 'news', itemId: 'example-story', releasedAt: '2026-12-04T18:00:00.000Z' };
  assert.equal(await projectApprovedContent(db, { ...base, revision: 1, payload: { title: 'Original' } }), true);
  assert.equal(await projectApprovedContent(db, { ...base, revision: 2, payload: { title: 'Correction' } }), true);
  assert.equal(await projectApprovedContent(db, { ...base, revision: 1, payload: { title: 'Original' } }), false);
  const read = sqlite.prepare('SELECT payload_json FROM approved_content WHERE item_id = ?');
  assert.deepEqual(JSON.parse(read.get(base.itemId).payload_json), { title: 'Correction' });
  assert.equal(await projectApprovedContent(db, { ...base, revision: 3, payload: null }), true);
  assert.equal(await projectApprovedContent(db, { ...base, revision: 2, payload: { title: 'Correction' } }), false);
  assert.equal(read.get(base.itemId).payload_json, null);
  assert.equal(sqlite.prepare("SELECT count(*) AS total FROM sqlite_schema WHERE name IN ('news_versions','content_publication_jobs')").get().total, 0);
});

test('publication audit finds stale revocations, modified payloads, and public rows with no decision', async (t) => {
  const editorial = localDb(t, (db) => {
    db.exec(readFileSync(new URL('../cloudflare/migrations/0004_content_publication.sql', import.meta.url), 'utf8'));
  });
  const published = localDb(t, undefined, true);
  const id = 'withdrawn-story';
  const time = '2026-12-05T00:00:00.000Z';
  await editorial.prepare("INSERT INTO content_publication_jobs (kind,item_id,created_at) VALUES ('news',?,?)").bind(id, time).run();
  await projectApprovedContent(published, { kind: 'news', itemId: id, revision: 1, releasedAt: time, payload: { title: 'Withdrawn' } });
  await projectApprovedContent(published, { kind: 'news', itemId: 'unapproved-story', revision: 2, releasedAt: time, payload: {} });
  const run = (query = 'kind=news') => auditPublication(new Request('https://pilot.test/api/review/publication-audit?' + query), editorial, published);
  const failed = await (await run()).json();
  assert.equal(failed.missingPublicationJobs, 0);
  assert.deepEqual(failed.findings, [
    { id: 'unapproved-story', status: 'untracked-public-content' },
    { id, status: 'public-payload-mismatch' },
  ]);
  assert.equal(JSON.stringify(failed).includes('Withdrawn'), false);
  await published.prepare('DELETE FROM approved_content WHERE item_id = ?').bind('unapproved-story').run();
  await published.prepare('UPDATE approved_content SET payload_json = NULL WHERE item_id = ?').bind(id).run();
  assert.deepEqual((await (await run()).json()).findings, []);
  await editorial.prepare("INSERT INTO content_publication_jobs (kind,item_id,created_at) VALUES ('news',?,?)").bind(id, time).run();
  assert.equal((await run('kind=news&after=withdrawn-story&watermark=' + failed.watermark)).status, 409);
  assert.deepEqual((await (await run()).json()).findings, [{ id, status: 'publication-out-of-sync' }]);
  await editorial.prepare(`
    INSERT INTO news_articles (id, source_id, canonical_url, published_hash)
    VALUES ('untracked-approved', 'sccmo-press-releases', 'https://www.sccmo.org/CivicAlerts.aspx?aid=1', 'legacy-version')
  `).run();
  assert.equal((await (await run()).json()).missingPublicationJobs, 1);
});

test('official indexes require recorded metadata approval and respect their individual check cadence', async (t) => {
  const DB = localDb(t);
  const jobs = [];
  const env = { DB, NEWS_QUEUE: { sendBatch: async (batch) => jobs.push(...batch.map(({ body }) => body)) },
    fetcher: () => assert.fail('A source without data-use permission was fetched') };
  await DB.prepare("UPDATE news_sources SET enabled=1 WHERE id IN ('dese-board', 'dnr-notices', 'dnr-calendar')").run();
  await DB.prepare("UPDATE news_sources SET permission_note='local approval' WHERE id IN ('dese-board', 'dnr-calendar')").run();
  assert.equal(await scheduleNews(env, Date.parse('2026-12-05T02:00:00.000Z')), 3);
  assert.ok(jobs.some(({ sourceId }) => sourceId === 'dnr-calendar'));
  assert.ok(!jobs.some(({ sourceId }) => sourceId === 'dese-board' || sourceId === 'dnr-notices'));
  jobs.length = 0;
  assert.equal(await scheduleNews(env, Date.parse('2026-12-05T12:00:00.000Z')), 4);
  assert.ok(jobs.some(({ sourceId }) => sourceId === 'dese-board'));
  let ack = false;
  await consumeNews({ messages: [{ body: { sourceId: 'dnr-notices', windowStart: '2026-12-05T12:00:00.000Z', limit: 2 },
    ack: () => { ack = true; }, retry: () => assert.fail('An ineligible index job was retried') }] }, env);
  assert.equal(ack, true);
  assert.equal((await DB.prepare("SELECT count(*) AS total FROM news_feed_runs WHERE source_id = 'dnr-notices'").first()).total, 0);
});

test('policy stops are visible as manual review while transient intake failures remain retryable', async (t) => {
  const DB = localDb(t);
  const job = { sourceId: 'sccmo-press-releases', windowStart: '2026-12-06T02:00:00.000Z', limit: 1 };
  let status = 403;
  let acknowledged = 0;
  let retried = 0;
  const env = { DB, NEWS_QUEUE: {}, fetcher: async (url) => new Response(
    url.pathname === '/robots.txt' ? 'User-agent: *\nAllow: /' : '',
    { status: url.pathname === '/robots.txt' ? 200 : status },
  ) };
  const deliver = (body) => consumeNews({ messages: [{ body, attempts: 1,
    ack: () => acknowledged++, retry: () => retried++,
  }] }, env);
  await deliver(job);
  const stopped = await DB.prepare('SELECT outcome,reason,completed,finished_at FROM news_feed_runs WHERE source_id=? AND window_start=?')
    .bind(job.sourceId, job.windowStart).first();
  assert.equal(stopped.outcome, 'manual_review');
  assert.equal(stopped.completed, 1);
  assert.match(stopped.reason, /feed is unavailable/);
  assert.ok(stopped.finished_at);
  status = 503;
  await deliver({ ...job, windowStart: '2026-12-06T04:00:00.000Z' });
  const retrying = await DB.prepare('SELECT outcome,reason,completed FROM news_feed_runs WHERE source_id=? AND window_start=?')
    .bind(job.sourceId, '2026-12-06T04:00:00.000Z').first();
  assert.equal(retrying.outcome, 'retrying');
  assert.equal(retrying.completed, 0);
  assert.equal(acknowledged, 1);
  assert.equal(retried, 1);
});

test('the Senate index records only valid action dates and needs explicit intake permission', async (t) => {
  const DB = localDb(t);
  const jobSettings = await DB.prepare('SELECT enabled, feed_url FROM news_sources WHERE id = ?').bind('mo-senate').first();
  assert.equal(jobSettings.enabled, 0);
  const index = new URL(jobSettings.feed_url);
  const target = new URL('?selectedId=20261204&session=R&year=2027', index);
  const label = 'December 4, 2026';
  const match = (url, date = '2026-12-05') => senateDailyActionMetadata(url, label, date, index);
  assert.deepEqual(match(target), { title: 'Missouri Senate Daily Actions · December 4, 2026',
    publishedAt: null, eventDate: '2026-12-04' });
  for (const separator of ['&amp;', '&#38;', '&#x26;']) {
    const escaped = officialIndexLink(`/BillTracking/Actions/DailyActions?selectedId=20261204${separator}year=2027${separator}session=R`, index);
    assert.deepEqual(match(escaped), match(target));
  }
  const duplicate = officialIndexLink('/BillTracking/Actions/DailyActions?selectedId=20261204&amp;year=2027&amp;session=R&amp;session=R', index);
  assert.equal(match(duplicate), undefined);
  assert.equal(officialIndexLink('javascript:alert(1)', index), undefined);
  assert.equal(match(target, '2026-12-03'), undefined);
  for (const href of ['?selectedId=20261203&session=R&year=2027', '?selectedId=20261204&session=R&year=2026',
    '?selectedId=20261204&session=R&year=2027&year=2027', '/BillTracking/Bills/BillInformation?billid=1&year=2027']) {
    assert.equal(match(new URL(href, index)), undefined);
  }
  const jobs = [];
  const env = { DB, NEWS_QUEUE: { sendBatch: async (batch) => jobs.push(...batch.map(({ body }) => body)) } };
  const schedule = () => scheduleNews(env, Date.parse('2026-12-05T02:00:00.000Z'));
  await DB.prepare("UPDATE news_sources SET enabled=1 WHERE id = 'mo-senate'").run();
  await schedule();
  assert.ok(!jobs.some(({ sourceId }) => sourceId === 'mo-senate'));
  await DB.prepare("UPDATE news_sources SET permission_note='fixture permission' WHERE id = 'mo-senate'").run();
  await schedule();
  assert.ok(jobs.some(({ sourceId }) => sourceId === 'mo-senate'));
});

test('the publisher backfills approved stories and serves corrections and withdrawals through the isolated Worker', async (t) => {
  let editorial;
  const approved = localDb(t, undefined, true);
  const reviewRequest = (data) => handleNewsReview(new Request(
    'https://review.example.net/api/review/news' + (data.action ? '' : '/submit'),
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) },
  ), { DB: editorial, NEWS_QUEUE: {} }, 'reviewer', { searchEnabled: false, modelCheck: false });
  const publicGet = (path) => publicWorker.fetch(new Request('https://public.example.net' + path), { PUBLISHED_DB: approved });
  let editorialSqlite;
  editorial = localDb(t, (db) => { editorialSqlite = db; });
  const submission = { issueId, url: 'https://dese.mo.gov/news/agenda-2026' };
  assert.equal((await reviewRequest({ ...submission, title: 'Original agenda' })).status, 202);
  const [first] = await getPendingNews(editorial);
  const approval = { action: 'approve', id: first.id, versionHash: first.versionHash, ...review };
  const path = '/api/news/' + first.id;
  assert.equal((await reviewRequest(approval)).status, 200);
  editorialSqlite.exec(readFileSync(new URL('../cloudflare/migrations/0004_content_publication.sql', import.meta.url), 'utf8'));
  assert.equal((await publicGet(path)).status, 404);
  assert.deepEqual(await publishContent(editorial, approved), { selected: 1, applied: 1, failed: 0 });
  assert.deepEqual((await (await publicGet(path)).json()).article, JSON.parse(JSON.stringify((await getNews(editorial))[0])));

  assert.equal((await reviewRequest({ ...submission, title: 'Rescheduled agenda' })).status, 202);
  const [second] = await getPendingNews(editorial);
  assert.equal(second.id, first.id);
  assert.equal((await (await publicGet(path)).json()).article.title, 'Original agenda');
  const correction = { ...approval, versionHash: second.versionHash, eventOn: '2026-12-14' };
  const approvals = await Promise.all([reviewRequest(correction), reviewRequest(correction)]);
  assert.deepEqual(approvals.map(({ status }) => status).sort(), [200, 409]);
  const outage = { prepare: () => { throw new Error('Projection database unavailable'); } };
  assert.deepEqual(await publishContent(editorial, outage), { selected: 1, applied: 0, failed: 1 });
  assert.equal((await (await publicGet(path)).json()).article.title, 'Original agenda');
  const retryingEditorial = {
    prepare: (query) => query.includes('SET projected_at') ? ({
      bind: () => ({ run: async () => { throw new Error('Lost acknowledgement'); } }),
    }) : editorial.prepare(query),
  };
  assert.deepEqual(await publishContent(retryingEditorial, approved), { selected: 1, applied: 1, failed: 1 });
  assert.deepEqual(await publishContent(editorial, approved), { selected: 1, applied: 0, failed: 0 });
  const feed = await (await publicGet('/api/news')).json();
  assert.equal(feed.articles[0].title, 'Rescheduled agenda');
  assert.equal(feed.articles[0].eventDate, '2026-12-14T00:00:00.000Z');
  assert.ok(feed.lastUpdatedAt);

  const withdrawal = { action: 'withdraw', id: first.id, reason: 'The published event was cancelled.' };
  assert.equal((await reviewRequest({ ...withdrawal, versionHash: first.versionHash })).status, 409);
  assert.equal((await reviewRequest({ ...withdrawal, versionHash: second.versionHash })).status, 200);
  assert.equal((await reviewRequest({ ...withdrawal, versionHash: second.versionHash })).status, 409);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    assert.equal((await publishContent(editorial, outage)).failed, 1);
  }
  assert.equal((await publishContent(editorial, approved)).selected, 0);
  const dead = await editorial.prepare('SELECT revision, failed_attempts FROM content_publication_jobs WHERE dead_lettered_at IS NOT NULL').first();
  assert.equal(dead.failed_attempts, 4);
  await editorial.prepare('UPDATE content_publication_jobs SET failed_attempts = 0, dead_lettered_at = NULL WHERE revision = ?').bind(dead.revision).run();
  assert.deepEqual(await publishContent(editorial, approved), { selected: 1, applied: 1, failed: 0 });
  assert.equal((await publicGet(path)).status, 404);
  assert.equal((await publicGet('/api/review/publish')).status, 404);
  assert.deepEqual((await (await publicGet('/api/news')).json()).articles, []);
  const audit = await editorial.prepare('SELECT reviewer, reason FROM news_withdrawals').first();
  assert.equal(audit.reviewer, 'reviewer');
  assert.equal(audit.reason, withdrawal.reason);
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

test('the issue baseline import is idempotent and all legacy bookmarks resolve through the public Worker', async (t) => {
  const seed = execFileSync(process.execPath, [
    fileURLToPath(new URL('../scripts/prepare-issue-baselines.mjs', import.meta.url)),
  ], { encoding: 'utf8' });
  const editorial = localDb(t, (db) => {
    for (const filename of ['0004_content_publication.sql', '0005_issue_baselines.sql', '0006_issue_claim_review.sql']) {
      db.exec(readFileSync(new URL('../cloudflare/migrations/' + filename, import.meta.url), 'utf8'));
    }
    db.exec(seed);
    db.exec(seed);
  });
  const approved = localDb(t, undefined, true);
  const get = (path, method = 'GET') => publicWorker.fetch(
    new Request('https://public.example.net' + path, { method }), { PUBLISHED_DB: approved },
  );
  assert.equal((await editorial.prepare('SELECT count(*) AS total FROM content_publication_jobs').first()).total, 100);
  assert.deepEqual((await (await get('/api/issues')).json()).issues, []);
  for (let batch = 0; batch < 10; batch += 1) {
    assert.deepEqual(await publishContent(editorial, approved), { selected: 10, applied: 10, failed: 0 });
  }
  assert.equal((await publishContent(editorial, approved)).selected, 0);
  const { issues } = await (await get('/api/issues')).json();
  assert.deepEqual(issues.map(({ id }) => id).sort(), issueCatalog.map(({ id }) => id).sort());
  assert.ok(issues.every((issue) => issue.lastVerifiedAt === null && issue.verificationStatus === 'awaiting-review'));
  const { issues: guides } = await (await get('/api/issues?view=guides')).json();
  assert.deepEqual(guides.map(({ id }) => id).sort(), issueCatalog.map(({ id }) => id).sort());
  assert.deepEqual(guides.find(({ id }) => id === issueId).governmentLevels, ['School or district', 'State']);
  const story = { id: 'approved-link-only', title: 'Approved notice', sourceName: 'Public agency',
    relatedIssueIds: [issueId], publishedAt: null, evidence: [] };
  const release = { kind: 'news', itemId: story.id, revision: 101, releasedAt: '2026-12-05T00:00:00.000Z' };
  await projectApprovedContent(approved, { ...release, payload: story });
  const related = async (id) => (await (await get('/api/issues/' + id)).json()).relatedStories;
  assert.deepEqual(await related(issueId), [{ id: story.id, title: story.title, sourceName: story.sourceName, publishedAt: null }]);
  assert.deepEqual(await getPublishedIssueNews(approved, issueId), []);
  assert.deepEqual(await related(issues.find(({ id }) => id !== issueId).id), []);
  await projectApprovedContent(approved, { ...release, revision: 102, payload: null });
  assert.deepEqual(await related(issueId), []);
  for (const { id, title } of issueCatalog) {
    const result = await get('/api/issues/' + id);
    assert.equal(result.status, 200);
    const { issue } = await result.json();
    assert.equal(issue.id, id);
    assert.equal(issue.title, title);
    assert.equal(Object.hasOwn(issue, 'lastVerified'), false);
    assert.deepEqual(issue.claims, []);
  }
  const query = await (await get('/api/issues?q=SCHOOL+FINANCE&category=Education')).json();
  assert.ok(query.issues.some(({ id }) => id === issueId));
  assert.ok(query.issues.every(({ category }) => category === 'Education'));
  assert.equal((await get('/api/issues/unknown')).status, 404);
  assert.equal((await get('/api/issues', 'POST')).status, 405);
  assert.deepEqual((await (await get('/api/news')).json()).articles, []);
});

test('issue claims preserve the last release until exact approval and keep private decisions out of the public API', async (t) => {
  const seed = execFileSync(process.execPath, [
    fileURLToPath(new URL('../scripts/prepare-issue-baselines.mjs', import.meta.url)),
  ], { encoding: 'utf8' }).split('\n').find((line) => line.includes("'" + issueId + "'"));
  const editorial = localDb(t, (db) => {
    for (const filename of ['0004_content_publication.sql', '0005_issue_baselines.sql', '0006_issue_claim_review.sql']) {
      db.exec(readFileSync(new URL('../cloudflare/migrations/' + filename, import.meta.url), 'utf8'));
    }
    db.exec(seed);
  });
  const approved = localDb(t, undefined, true);
  const privateCall = (data, query = '') => handleIssueReview(new Request('https://pilot.example.net/api/review/issues' + query,
    data ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}),
  editorial, 'private-reviewer');
  const publicGuide = async (view = '/api/issues/' + issueId) => (await publicWorker.fetch(
    new Request('https://public.example.net' + view), { PUBLISHED_DB: approved },
  )).json();
  await publishContent(editorial, approved);
  const issueReviewDetail = async () => (await privateCall(null, '?issueId=' + issueId)).json();
  const readBase = async () => (await issueReviewDetail()).baseHash;
  const initialReview = await issueReviewDetail();
  const originalBase = initialReview.baseHash;
  assert.deepEqual(initialReview.suggestedDraft, pilotIssueClaimDraft(issueId));
  assert.equal((await (await privateCall()).json()).proposals.length, 0);
  assert.equal(Object.hasOwn(await publicGuide(), 'suggestedDraft'), false);
  assert.equal((await publicGuide()).issue.claims.length, 0);
  for (const [id, sourceUrl] of pilotIssueWatches) {
    const initial = pilotIssueClaimDraft(id);
    assert.equal(initial.sourceUrl, sourceUrl);
    assert.ok(initial.statement && initial.sourceLocation && initial.closesOn === null);
  }
  const draft = { action: 'submit', issueId, baseHash: originalBase, statement: 'Students can attend the example public meeting.',
    sourceUrl: 'https://dese.mo.gov/example/hearing', sourceLocation: 'Public participation', participation: true, closesOn: '2027-04-01' };
  assert.equal((await privateCall({ ...draft, sourceUrl: 'https://unverified.net/hearing' })).status, 400);
  assert.equal((await privateCall({ ...draft, closesOn: '2027-02-31' })).status, 400);
  const proposal = await (await privateCall(draft)).json();
  assert.equal((await issueReviewDetail()).suggestedDraft, undefined);
  const other = await (await privateCall({ ...draft, statement: 'An alternative text that will be rejected.' })).json();
  assert.equal((await publishContent(editorial, approved)).applied, 0);
  assert.deepEqual((await publicGuide()).issue.claims, []);
  assert.equal((await privateCall({ action: 'approve', id: proposal.id, verified: false })).status, 400);
  const confirm = (id) => privateCall({ action: 'approve', id, verified: true });
  assert.deepEqual((await Promise.all([confirm(proposal.id), confirm(proposal.id)])).map(({ status }) => status).sort(), [200, 409]);
  assert.equal((await confirm(other.id)).status, 409);
  assert.equal((await (await privateCall()).json()).proposals[0].stale, true);
  assert.equal((await privateCall({ action: 'reject', id: other.id, reason: 'Superseded' })).status, 200);
  assert.deepEqual((await publicGuide()).issue.claims, []);
  assert.equal((await publishContent(editorial, approved)).applied, 1);
  const first = (await publicGuide()).issue;
  const [claim] = first.claims;
  assert.equal((await issueReviewDetail()).suggestedDraft, undefined);
  assert.equal(first.verificationStatus, 'has-reviewed-claims');
  assert.equal(claim.sourceLocation, draft.sourceLocation);
  assert.equal(claim.verifiedAt, first.lastVerifiedAt);
  assert.equal((await privateCall({ ...draft, claimId: claim.id })).status, 409);
  const corrected = await (await privateCall({ ...draft, claimId: claim.id, baseHash: await readBase(), closesOn: '2027-04-02' })).json();
  assert.equal((await confirm(corrected.id)).status, 200);
  assert.equal((await publicGuide()).issue.claims[0].closesOn, '2027-04-01');
  await publishContent(editorial, approved);
  const projected = (await publicGuide()).issue;
  assert.equal(projected.claims[0].id, claim.id);
  assert.equal(projected.claims[0].closesOn, '2027-04-02');
  assert.equal(JSON.stringify(projected).includes('private-reviewer'), false);
  const auditPath = '/api/review/issue-claim-audit';
  const audit = async (now) => (await auditIssueClaims(new Request('https://pilot.example.net' + auditPath), editorial, approved, now)).json();
  const auditNow = Date.parse(projected.claims[0].verifiedAt);
  const verified = await audit(auditNow);
  assert.equal(verified.guides.length, 10);
  assert.equal(verified.claimsVerified, 1);
  assert.equal(verified.passesClaimFreshnessCheck, false);
  const findGuide = (report) => report.guides.find(({ id }) => id === issueId);
  assert.equal(findGuide(verified).status, 'verified');
  const tooOld = await audit(auditNow + 90 * 86_400_000 + 1);
  assert.deepEqual(findGuide(tooOld).claims[0].findings, ['verification-outside-90-days']);
  await approved.prepare(`UPDATE approved_content SET payload_json = json_set(payload_json, '$.claims[0].statement', 'Changed text')
    WHERE kind = 'issue' AND item_id = ?`).bind(issueId).run();
  assert.deepEqual(findGuide(await audit(auditNow)).claims[0].findings, ['missing-exact-approval']);
  assert.deepEqual(await publicGuide(auditPath), { error: 'Route not found.' });
  const removed = await (await privateCall({ action: 'submit', issueId, claimId: claim.id, baseHash: await readBase(), remove: true })).json();
  assert.equal((await confirm(removed.id)).status, 200);
  await publishContent(editorial, approved);
  assert.equal((await publicGuide()).issue.verificationStatus, 'awaiting-review');
  assert.deepEqual((await publicGuide()).issue.claims, []);
  assert.deepEqual(await publicGuide('/api/review/issues'), { error: 'Route not found.' });
});

test('participation stays open through the Missouri deadline and source checks expire after 90 days', () => {
  const claim = { verifiedAt: '2026-11-01T00:00:00Z', closesOn: '2026-12-06' };
  assert.equal(issueClaimStatus(claim, Date.parse('2026-12-07T05:59:00Z')), 'current');
  assert.equal(issueClaimStatus(claim, Date.parse('2026-12-07T06:00:00Z')), 'expired');
  assert.equal(issueClaimStatus({ ...claim, closesOn: null }, Date.parse('2027-02-01T00:00:00Z')), 'needs-review');
});

test('official source checks surface changed material, missing pages and restorations without publishing or duplicating alerts', async (t) => {
  const seed = (script) => execFileSync(process.execPath, [
    fileURLToPath(new URL('../scripts/' + script, import.meta.url)),
  ], { encoding: 'utf8' });
  const editorial = localDb(t, (db) => {
    for (const name of ['0004_content_publication.sql', '0005_issue_baselines.sql', '0006_issue_claim_review.sql', '0007_issue_source_monitor.sql']) {
      db.exec(readFileSync(new URL('../cloudflare/migrations/' + name, import.meta.url), 'utf8'));
    }
    db.exec(seed('prepare-issue-baselines.mjs'));
    db.exec(seed('prepare-issue-source-watches.mjs'));
    db.exec(seed('prepare-issue-source-watches.mjs'));
  });
  const jobs = [];
  const seen = [];
  const route = 'https://pilot.example.net/api/review/issue-sources';
  const review = (body) => handleIssueSourceReview(new Request(route, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : {}), editorial, 'source-reviewer');
  let response = ['original official text and links', 200];
  const fingerprint = (official) => official.text();
  const options = { DB: editorial, NEWS_QUEUE: { async sendBatch(batch) { jobs.push(...batch.map(({ body }) => body)); } },
    async fetcher(url) {
      seen.push(url.href);
      return url.pathname === '/robots.txt' ? new Response('User-agent: *\nAllow: /')
        : new Response(response[0], { status: response[1], headers: { 'Content-Type': 'text/html' } });
    } };
  const day = Date.parse('2025-12-04T00:00:00.000Z');
  assert.equal((await (await review()).json()).watches.registered, 10);
  assert.equal(await scheduleIssueSources(options, day), 0);
  await assert.rejects(editorial.prepare('UPDATE issue_source_watches SET enabled = 1 WHERE id = ?').bind(issueId).run());
  await editorial.prepare("UPDATE issue_source_watches SET enabled = 1, permission_note = 'local simulated permission' WHERE id = ?").bind(issueId).run();
  assert.equal(await scheduleIssueSources(options, day), 1);
  const [job] = jobs;
  const checkAt = (hours) => {
    const scheduledAt = day + hours * 3_600_000;
    return checkIssueSource(options, { ...job, observedAt: new Date(scheduledAt).toISOString() }, fingerprint,
      () => scheduledAt + 35 * 60_000);
  };
  await checkAt(0);
  await checkAt(0);
  assert.equal(seen.length, 2);
  assert.equal(await scheduleIssueSources(options, day + 6 * 3_600_000), 0);
  assert.equal(await scheduleIssueSources(options, day + 12 * 3_600_000), 1);
  for (const [index, changed] of ['deadline revised', 'rule wording revised', 'responsible body revised', 'official form URL revised'].entries()) {
    response = [changed, 200];
    await checkAt((index + 1) * 12);
  }
  await checkAt(36);
  response = ['temporary error', 503];
  await assert.rejects(checkAt(60), /temporarily unavailable/);
  response = ['gone', 404];
  await checkAt(60);
  await checkAt(72);
  response = ['blocked', 403];
  await checkAt(84);
  response = ['gone', 404];
  await checkAt(96);
  response = ['official form URL revised', 200];
  await checkAt(108);
  const { changes } = await (await review()).json();
  assert.deepEqual(changes.map(({ kind }) => kind), ['content', 'content', 'content', 'content', 'missing', 'restored']);
  assert.ok(changes.every((item) => item.issueId === issueId && !Object.hasOwn(item, 'fingerprint')));
  assert.equal((await review({ id: changes[1].id, resolution: 'claim-reviewed' })).status, 409);
  assert.equal((await review({ id: changes[0].id, resolution: 'no-claim-change' })).status, 200);
  assert.equal((await review({ id: changes[0].id, resolution: 'claim-reviewed' })).status, 409);
  assert.equal((await (await review()).json()).changes.length, 5);
  const query = new URLSearchParams({ from: '2025-12-04T12:30:00.000Z', until: '2025-12-05T00:00:00.000Z' });
  const shadowRoute = 'https://pilot.example.net/api/review/issue-source-shadow';
  const shadow = await exportIssueSourceChanges(new Request(`${shadowRoute}?${query}`), editorial);
  const exported = (await shadow.json()).changes;
  assert.equal(exported.length, 1);
  assert.equal(exported[0].watchId, job.watchId);
  assert.equal(exported[0].queuedAt, '2025-12-04T12:35:00.000Z');
  assert.equal(exported[0].resolution, 'no-claim-change');
  assert.equal(Object.hasOwn(exported[0], 'resolvedBy'), false);
  assert.equal((await exportIssueSourceChanges(new Request(shadowRoute), editorial)).status, 400);
  const ledger = {
    from: new Date(day).toISOString(), until: '2025-12-06T12:00:00.000Z', mode: 'fixture',
    references: ['deadline', 'rule', 'responsible-body', 'official-link'].map((materialType, index) => {
      const availableAt = new Date(day + (index + 1) * 12 * 3_600_000).toISOString();
      return { referenceId: materialType, materialType, kind: 'content', watchId: job.watchId,
        firstSeenAt: availableAt, availableNoEarlierThan: availableAt,
        evidence: `Seeded publisher record for ${materialType}`, alertId: changes[index].id };
    }),
  };
  const fixtureRange = new URLSearchParams({ from: ledger.from, until: '2025-12-07T12:00:00.000Z' });
  const fixtureExport = await exportIssueSourceChanges(new Request(`${shadowRoute}?${fixtureRange}`), editorial);
  const timing = scoreIssueShadow(ledger, [await fixtureExport.json()]);
  assert.equal(timing.passesFixtureCheck, true);
  assert.equal(timing.passesLiveTimingCheck, false);
  assert.deepEqual(timing.results.map(({ elapsedMs }) => elapsedMs), Array(4).fill(35 * 60_000));
  assert.equal((await editorial.prepare('SELECT count(*) AS total FROM content_publication_jobs').first()).total, 100);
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
