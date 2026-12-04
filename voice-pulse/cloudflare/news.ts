import type { Article } from '../types/index.ts';
import { issueCatalog } from '../data/issues-data.js';
import {
  articleText, browserText, modelAllowed, parseFeed, permittedFetch, readText, SourceDenied, verifiedEvidence, waitToRender,
  type ExtractionEvidence, type FeedEntry, type NewsSource,
} from './news-source.ts';

export type { ExtractionEvidence } from './news-source.ts';
export type NewsJob = { sourceId: string; windowStart: string; limit: number };
export type NewsExtractor = (text: string) => Promise<unknown>;
export type NewsEnv = {
  DB: D1Database;
  NEWS_QUEUE: Queue<NewsJob>;
  extract?: NewsExtractor;
  renderMarkdown?: (url: URL, source: NewsSource) => Promise<string>;
  fetcher?: typeof fetch;
};

type ArticleRow = {
  id: string;
  canonical_url: string;
  name: string;
  jurisdiction: string;
  title: string;
  published_at: string | null;
  approved_at: string | null;
  content_hash: string;
  extraction_status: 'link_only' | 'grounded';
  evidence_json: string;
  issue_ids_json: string;
};

const columns = `
  a.id, a.canonical_url, s.name, s.jurisdiction, v.title, v.published_at, v.approved_at, v.content_hash,
  v.extraction_status, v.evidence_json, v.issue_ids_json
`;
const fromPublished = `
  FROM news_articles a
  JOIN news_sources s ON s.id = a.source_id
  JOIN news_versions v ON v.article_id = a.id AND v.content_hash = a.published_hash
  WHERE v.approved_at IS NOT NULL
`;
const publicationOrder = 'ORDER BY COALESCE(v.published_at, v.approved_at) DESC, a.id';
const windowMs = 6 * 60 * 60 * 1000;

export async function contentHash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (it) => it.toString(16).padStart(2, '0')).join('');
}

function toArticle(row: ArticleRow): Article {
  const evidence = JSON.parse(row.evidence_json) as ExtractionEvidence[];
  const relatedIssueIds = JSON.parse(row.issue_ids_json) as string[];
  return {
    id: row.id,
    title: row.title,
    sourceName: row.name,
    sourceUrl: row.canonical_url,
    canonicalUrl: row.canonical_url,
    publishedAt: row.published_at,
    excerpt: evidence.find((item) => ['civic_event', 'decision'].includes(item.kind))?.text ?? '',
    jurisdictions: [row.jurisdiction, 'Missouri'],
    tags: [...new Set(issueCatalog.filter((item) => relatedIssueIds.includes(item.id)).map((item) => item.category))],
    evidence,
    relatedIssueIds,
  };
}

export async function getNews(db: D1Database, limit = 30): Promise<Article[]> {
  const rows = await db.prepare(`SELECT ${columns} ${fromPublished} ${publicationOrder} LIMIT ?`).bind(limit).all<ArticleRow>();
  return rows.results.map(toArticle);
}

export async function getNewsUpdatedAt(db: D1Database): Promise<string | null> {
  const row = await db.prepare(`SELECT max(v.approved_at) AS last_updated ${fromPublished}`).first<{ last_updated: string | null }>();
  return row?.last_updated ?? null;
}

export async function getArticle(db: D1Database, id: string): Promise<Article | null> {
  const row = await db.prepare(`SELECT ${columns} ${fromPublished} AND a.id = ?`).bind(id).first<ArticleRow>();
  return row ? toArticle(row) : null;
}

export async function getIssueNews(db: D1Database, issueId: string): Promise<Article[]> {
  const rows = await db.prepare(`
    SELECT ${columns} ${fromPublished}
    AND v.extraction_status = 'grounded' AND EXISTS (SELECT 1 FROM json_each(v.issue_ids_json) WHERE value = ?)
    ${publicationOrder} LIMIT 4
  `).bind(issueId).all<ArticleRow>();
  return rows.results.map(toArticle);
}

export async function getPendingNews(db: D1Database) {
  const rows = await db.prepare(`
    SELECT ${columns} FROM news_articles a
    JOIN news_sources s ON s.id = a.source_id
    JOIN news_versions v ON v.article_id = a.id AND v.content_hash = a.pending_hash
    WHERE v.approved_at IS NULL
    ORDER BY v.fetched_at DESC, a.id LIMIT 50
  `).all<ArticleRow>();
  return rows.results.map((row) => ({
    ...toArticle(row), versionHash: row.content_hash, extractionStatus: row.extraction_status,
  }));
}

export async function approveNews(db: D1Database, id: string, versionHash: string, reviewer: string): Promise<Article | null> {
  const time = new Date().toISOString();
  const [, published] = await db.batch([
    db.prepare(`
      UPDATE news_versions SET approved_at = ?, approved_by = ?
      WHERE article_id = ? AND content_hash = ? AND approved_at IS NULL
      AND EXISTS (SELECT 1 FROM news_articles WHERE id = ? AND pending_hash = ?)
    `).bind(time, reviewer, id, versionHash, id, versionHash),
    db.prepare(`
      UPDATE news_articles SET published_hash = pending_hash, pending_hash = NULL
      WHERE id = ? AND pending_hash = ? AND EXISTS (
        SELECT 1 FROM news_versions WHERE article_id = ? AND content_hash = ? AND approved_at = ?
      )
    `).bind(id, versionHash, id, versionHash, time),
  ]);
  return published.meta.changes === 1 ? getArticle(db, id) : null;
}

export async function scheduleNews(env: NewsEnv, scheduledTime = Date.now()): Promise<number> {
  const sources = await env.DB.prepare('SELECT id FROM news_sources WHERE enabled = 1 ORDER BY id LIMIT 10').all<{ id: string }>();
  const count = sources.results.length;
  if (!count) return 0;
  const windowStart = new Date(Math.floor(scheduledTime / windowMs) * windowMs).toISOString();
  await env.NEWS_QUEUE.sendBatch(sources.results.map(({ id }, index) => ({
    body: { sourceId: id, windowStart, limit: Math.floor(10 / count) + Number(index < 10 % count) },
  })));
  return count;
}

function validJob(job: NewsJob): boolean {
  const time = Date.parse(job?.windowStart);
  return typeof job?.sourceId === 'string' && /^[a-z0-9-]{1,80}$/.test(job.sourceId)
    && Number.isInteger(job.limit) && job.limit >= 1 && job.limit <= 10
    && Number.isFinite(time) && time % windowMs === 0 && new Date(time).toISOString() === job.windowStart;
}

function relatedIssues(title: string): string[] {
  const normalized = title.normalize('NFKC').toLowerCase();
  return issueCatalog.filter((issue) => [issue.title, ...issue.keywords]
    .some((term) => term.length >= 8 && normalized.includes(term.toLowerCase()))).slice(0, 4).map((issue) => issue.id);
}

async function feedSelection(env: NewsEnv, source: NewsSource, job: NewsJob): Promise<FeedEntry[]> {
  const headers = new Headers({ Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' });
  if (!modelAllowed(source)) {
    if (source.etag) headers.set('If-None-Match', source.etag);
    if (source.last_modified) headers.set('If-Modified-Since', source.last_modified);
  }
  const { response } = await permittedFetch(
    env.DB, source, source.feed_url, new URL(source.feed_url).pathname, headers, env.fetcher ?? fetch,
  );
  if (response.status === 304) return [];
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    if (response.status === 429 || response.status >= 500) throw new Error('The news source is temporarily unavailable.');
    throw new SourceDenied('The news feed is unavailable.');
  }
  const items = parseFeed(await readText(response), source);
  const eligible = [];
  for (const item of items.slice(0, 60)) {
    if (!modelAllowed(source)) {
      const hash = await contentHash(JSON.stringify({ ...item, text: '' }));
      const existing = await env.DB.prepare(`
        SELECT 1 FROM news_versions v JOIN news_articles a ON a.id = v.article_id
        WHERE a.canonical_url = ? AND v.content_hash = ?
      `).bind(item.canonicalUrl, hash).first();
      if (existing) continue;
    }
    eligible.push(item);
    if (eligible.length === job.limit) break;
  }
  // Avoid treating a full slice as the end of a backlog. The next run can read the same XML.
  if (!eligible.length && items.length <= 60) {
    await env.DB.prepare('UPDATE news_sources SET etag = ?, last_modified = ? WHERE id = ?')
      .bind(response.headers.get('etag'), response.headers.get('last-modified'), source.id).run();
  }
  return eligible;
}

async function processEntry(env: NewsEnv, source: NewsSource, item: FeedEntry, windowStart: string): Promise<void> {
  const known = await env.DB.prepare('SELECT latest_window FROM news_articles WHERE canonical_url = ?')
    .bind(item.canonicalUrl).first<{ latest_window: string | null }>();
  if (known?.latest_window && known.latest_window > windowStart) return;
  let text = '';
  if (env.extract && modelAllowed(source)) {
    try {
      const { url, response } = await permittedFetch(
        env.DB, source, item.canonicalUrl, source.article_path, { Accept: 'text/html' }, env.fetcher ?? fetch,
      );
      const htmlAvailable = response.ok && Boolean(response.headers.get('content-type')?.includes('text/html'));
      text = await articleText(response, undefined, source.fetch_mode === 'browser');
      if (!text && htmlAvailable && source.fetch_mode === 'browser' && env.renderMarkdown) {
        await waitToRender(env.DB, source, url, env.fetcher ?? fetch);
        text = browserText(await env.renderMarkdown(url, source));
      }
    } catch (error) {
      if (!(error instanceof SourceDenied)) throw error;
    }
  }
  const hash = await contentHash(JSON.stringify({ ...item, text }));
  const articleId = await contentHash(item.canonicalUrl);
  const existing = await env.DB.prepare('SELECT 1 FROM news_versions WHERE article_id = ? AND content_hash = ?')
    .bind(articleId, hash).first();
  if (existing) {
    await env.DB.prepare(`
      UPDATE news_articles SET latest_window = ?, pending_hash = CASE WHEN published_hash = ? THEN NULL ELSE pending_hash END
      WHERE id = ? AND (latest_window IS NULL OR latest_window <= ?) AND (published_hash = ? OR pending_hash = ?)
    `).bind(windowStart, hash, articleId, windowStart, hash, hash).run();
    return;
  }

  const evidence = text && env.extract ? verifiedEvidence(await env.extract(text), text) : [];
  const issueIds = relatedIssues(item.title);
  const fetched = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO news_articles (id, source_id, canonical_url) VALUES (?, ?, ?)')
      .bind(articleId, source.id, item.canonicalUrl),
    env.DB.prepare(`
      INSERT OR IGNORE INTO news_versions
        (article_id, content_hash, title, published_at, fetched_at, extraction_status, evidence_json, issue_ids_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(articleId, hash, item.title, item.publishedAt, fetched, evidence.length ? 'grounded' : 'link_only',
      JSON.stringify(evidence), JSON.stringify(issueIds)),
    env.DB.prepare(`
      UPDATE news_articles SET pending_hash = ?, latest_window = ?
      WHERE id = ? AND (latest_window IS NULL OR latest_window <= ?) AND EXISTS (
        SELECT 1 FROM news_versions WHERE article_id = ? AND content_hash = ? AND fetched_at = ?
      )
    `).bind(hash, windowStart, articleId, windowStart, articleId, hash, fetched),
  ]);
}

async function runJob(job: NewsJob, env: NewsEnv): Promise<void> {
  if (!validJob(job)) return;
  const { DB } = env;
  const source = await DB.prepare('SELECT * FROM news_sources WHERE id = ? AND enabled = 1').bind(job.sourceId).first<NewsSource>();
  if (!source) return;
  await DB.prepare('INSERT OR IGNORE INTO news_feed_runs (source_id, window_start) VALUES (?, ?)')
    .bind(source.id, job.windowStart).run();
  const now = Date.now();
  const lease = now + 14 * 60 * 1_000;
  const claim = await DB.prepare(`
    UPDATE news_feed_runs SET lease_until = ? WHERE source_id = ? AND window_start = ?
      AND completed = 0 AND lease_until < ? RETURNING selection_json
  `).bind(lease, source.id, job.windowStart, now).first<{ selection_json: string | null }>();
  if (!claim) {
    const run = await DB.prepare('SELECT completed FROM news_feed_runs WHERE source_id = ? AND window_start = ?')
      .bind(source.id, job.windowStart).first<{ completed: number }>();
    if (run?.completed !== 1) throw new Error('Feed window is being processed.');
    return;
  }
  let completed = false;
  try {
    let items: FeedEntry[];
    if (claim.selection_json) {
      items = JSON.parse(claim.selection_json) as FeedEntry[];
    } else {
      items = await feedSelection(env, source, job);
      await DB.prepare('UPDATE news_feed_runs SET selection_json = ? WHERE source_id = ? AND window_start = ? AND lease_until = ?')
        .bind(JSON.stringify(items), source.id, job.windowStart, lease).run();
    }
    for (const item of items) await processEntry(env, source, item, job.windowStart);
    completed = true;
  } catch (error) {
    if (!(error instanceof SourceDenied)) throw error;
    console.warn('News source stopped by publisher or feed policy.', { sourceId: job.sourceId });
    completed = true;
  } finally {
    await DB.prepare('UPDATE news_feed_runs SET completed = ?, lease_until = 0 WHERE source_id = ? AND window_start = ? AND lease_until = ?')
      .bind(completed ? 1 : 0, source.id, job.windowStart, lease).run();
  }
}

export async function consumeNews(batch: MessageBatch<NewsJob>, env: NewsEnv): Promise<void> {
  for (const message of batch.messages) {
    try {
      await runJob(message.body, env);
      message.ack();
    } catch {
      console.warn('Retrying a civic news intake job.', { sourceId: message.body?.sourceId, attempt: message.attempts });
      message.retry({ delaySeconds: Math.min(900, 60 * 2 ** (message.attempts - 1)) });
    }
  }
}
