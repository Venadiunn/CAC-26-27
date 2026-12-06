import type { Article, NewsReview, PendingArticle } from '../types/index.ts';
import { issueCatalog } from '../data/issues-data.js';
import { civicIssuePhrases } from '../data/news-search.ts';
import { parseOfficialIndex } from './news-official-index.ts';
import {
  articleText, browserText, modelAllowed, parseFeed, permittedFetch, publicationGroup, publisherLink, readText,
  SourceDenied, verifiedEvidence, waitToRender,
  type ExtractionEvidence, type FeedEntry, type NewsSource,
} from './news-source.ts';

export type { ExtractionEvidence } from './news-source.ts';
type FeedJob = { sourceId: string; windowStart: string; limit: number };
type IntakeSource = NewsSource & { index_adapter: string | null; baseline_json: string | null };
export type DiscoveryJob = { kind: 'discovery'; day: string; issueId: string };
export type IssueSourceJob = { kind: 'issue-source'; watchId: string; observedAt: string };
export type NewsJob = FeedJob | DiscoveryJob | IssueSourceJob;
export type NewsExtractor = (text: string) => Promise<unknown>;
export type NewsEnv = {
  DB: D1Database;
  NEWS_QUEUE: Queue<NewsJob>;
  extract?: NewsExtractor;
  renderMarkdown?: (url: URL, source: NewsSource) => Promise<string>;
  fetcher?: typeof fetch;
  discover?: (job: DiscoveryJob) => Promise<void>;
  checkIssueSource?: (job: IssueSourceJob) => Promise<void>;
};

type CandidateHints = Pick<Article, 'eventDate' | 'governingBody'>;

type ReviewSnapshot = {
  tags?: string[];
  summary?: string;
  keyPoints?: string[];
  sourceCheckedAt?: string;
  curationMethod?: Article['curationMethod'];
  publishedAt: string | null;
  eventDate?: string;
  governingBody: string;
  jurisdiction: string;
  issueIds: string[];
  supportingSources: NonNullable<Article['supportingSources']>;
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
  review_json: string | null;
};

type PendingRow = ArticleRow & {
  publisher_kind: PendingArticle['publisherKind'];
  intake_kind: PendingArticle['intakeKind'];
  relevance_score: number;
  group_key: string | null;
  intake_hints_json: string | null;
  lead_title: string | null;
  lead_url: string | null;
};

const columns = `
  a.id, a.canonical_url, s.name, s.jurisdiction, v.title, v.published_at, v.approved_at, v.content_hash,
  v.extraction_status, v.evidence_json, v.issue_ids_json, v.review_json
`;
const fromPublished = `
  FROM news_articles a
  JOIN news_sources s ON s.id = a.source_id
  JOIN news_versions v ON v.article_id = a.id AND v.content_hash = a.published_hash
  WHERE v.approved_at IS NOT NULL
`;
const publicationOrder = `ORDER BY COALESCE(
  CASE WHEN v.review_json IS NULL THEN v.published_at ELSE json_extract(v.review_json, '$.publishedAt') END,
  v.approved_at
) DESC, a.id`;
export const newsCron = '0 */2 * * *';
const windowMs = 2 * 60 * 60 * 1000;

export async function contentHash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (it) => it.toString(16).padStart(2, '0')).join('');
}

function toArticle(row: ArticleRow): Article {
  const evidence = JSON.parse(row.evidence_json) as ExtractionEvidence[];
  const review = row.review_json ? JSON.parse(row.review_json) as ReviewSnapshot : null;
  const relatedIssueIds = review?.issueIds ?? JSON.parse(row.issue_ids_json) as string[];
  return {
    id: row.id,
    title: row.title,
    sourceName: row.name,
    sourceUrl: row.canonical_url,
    canonicalUrl: row.canonical_url,
    publishedAt: review ? review.publishedAt : row.published_at,
    excerpt: evidence.find((item) => ['civic_event', 'decision'].includes(item.kind))?.text ?? '',
    ...(review?.summary && { summary: review.summary, keyPoints: review.keyPoints,
      sourceCheckedAt: review.sourceCheckedAt, curationMethod: review.curationMethod }),
    jurisdictions: [...new Set([review?.jurisdiction ?? row.jurisdiction, 'Missouri'])],
    tags: review?.tags ?? [...new Set(issueCatalog.filter((item) => relatedIssueIds.includes(item.id)).map((item) => item.category))],
    evidence,
    relatedIssueIds,
    ...(review && { eventDate: review.eventDate, governingBody: review.governingBody, supportingSources: review.supportingSources }),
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

export async function getApprovedNewsVersion(db: D1Database, id: string, hash: string): Promise<Article | null> {
  const row = await db.prepare(`
    SELECT ${columns}
    FROM news_articles a
    JOIN news_sources s ON s.id = a.source_id
    JOIN news_versions v ON v.article_id = a.id
    WHERE a.id = ? AND v.content_hash = ? AND v.approved_at IS NOT NULL AND v.rejected_at IS NULL
  `).bind(id, hash).first<ArticleRow>();
  return row ? toArticle(row) : null;
}

export async function getIssueNews(db: D1Database, issueId: string): Promise<Article[]> {
  const rows = await db.prepare(`
    SELECT ${columns} ${fromPublished}
    AND v.extraction_status = 'grounded' AND EXISTS (
      SELECT 1 FROM json_each(COALESCE(json_extract(v.review_json, '$.issueIds'), v.issue_ids_json)) WHERE value = ?
    )
    ${publicationOrder} LIMIT 4
  `).bind(issueId).all<ArticleRow>();
  return rows.results.map(toArticle);
}

export async function getPendingNews(db: D1Database): Promise<PendingArticle[]> {
  const rows = await db.prepare(`
    SELECT ${columns}, s.publisher_kind, v.intake_kind, v.relevance_score, v.group_key, v.intake_hints_json,
      lead.title AS lead_title, existing.canonical_url AS lead_url
    FROM news_articles a
    JOIN news_sources s ON s.id = a.source_id
    JOIN news_versions v ON v.article_id = a.id AND v.content_hash = a.pending_hash
    LEFT JOIN news_versions lead ON lead.rowid = (
      SELECT v2.rowid FROM news_versions v2
      JOIN news_articles a2 ON a2.id = v2.article_id AND a2.published_hash = v2.content_hash
      WHERE v2.group_key = v.group_key AND v2.article_id <> a.id AND v2.approved_at IS NOT NULL LIMIT 1
    )
    LEFT JOIN news_articles existing ON existing.id = lead.article_id
    WHERE v.approved_at IS NULL AND v.rejected_at IS NULL
    ORDER BY v.relevance_score DESC, v.fetched_at DESC, a.id LIMIT 50
  `).all<PendingRow>();
  return rows.results.map((row) => ({
    ...toArticle(row),
    ...JSON.parse(row.intake_hints_json ?? '{}') as CandidateHints,
    versionHash: row.content_hash,
    extractionStatus: row.extraction_status,
    intakeKind: row.intake_kind,
    publisherKind: row.publisher_kind,
    relevanceScore: row.relevance_score,
    groupKey: row.group_key,
    ...(row.lead_title && row.lead_url && { publishedLead: { title: row.lead_title, url: row.lead_url } }),
  }));
}

export async function approveNews(
  db: D1Database, id: string, versionHash: string, reviewer: string, review: NewsReview,
): Promise<'invalid' | 'conflict' | Article> {
  const row = await db.prepare(`
    SELECT a.canonical_url, s.publisher_kind, v.group_key FROM news_articles a
    JOIN news_sources s ON s.id = a.source_id
    JOIN news_versions v ON v.article_id = a.id AND v.content_hash = a.pending_hash
    WHERE a.id = ? AND v.content_hash = ? AND v.approved_at IS NULL AND v.rejected_at IS NULL
  `).bind(id, versionHash).first<{ canonical_url: string; publisher_kind: string; group_key: string | null }>();
  if (!row) return 'conflict';
  const publishedAt = reviewDate(review.publishedOn);
  const eventDate = reviewDate(review.eventOn);
  const official = review.officialRecordUrl ? publisherLink(review.officialRecordUrl) : null;
  const coverage = review.supportingUrl ? publisherLink(review.supportingUrl) : null;
  if (!review.verified || !review.jurisdiction || !review.governingBody || !review.issueIds.length
    || review.issueIds.length > 4 || !review.issueIds.every((id) => issueCatalog.some((issue) => issue.id === id))
    || (review.publishedOn && (!publishedAt || publishedAt.slice(0, 10) > new Date().toISOString().slice(0, 10)))
    || (review.eventOn && !eventDate) || (review.officialRecordUrl && !official)
    || (review.supportingUrl && (!coverage || coverage.href === row.canonical_url || coverage.href === official?.href))
    || (row.publisher_kind === 'reporting' && !official)) return 'invalid';
  if (official && !isMissouriOffice(official)
    && !await db.prepare("SELECT 1 FROM news_sources WHERE origin = ? AND publisher_kind = 'official' LIMIT 1").bind(official.origin).first()) {
    return 'invalid';
  }

  const supportingSources = [];
  if (official && official.href !== row.canonical_url) supportingSources.push({ title: 'Official record', url: official.href });
  if (coverage) supportingSources.push({ title: 'Additional coverage', url: coverage.href });
  const snapshot: ReviewSnapshot = {
    publishedAt, eventDate: eventDate ?? undefined, governingBody: review.governingBody, jurisdiction: review.jurisdiction,
    issueIds: [...new Set(review.issueIds)], supportingSources,
  };
  const officialUrl = official?.href ?? row.canonical_url;
  const groupKey = row.group_key ?? `record:${await contentHash(officialUrl)}`;
  const time = new Date().toISOString();
  const [, published] = await db.batch([
    db.prepare(`
      UPDATE news_versions SET approved_at = ?, approved_by = ?, review_json = ?, group_key = ?
      WHERE article_id = ? AND content_hash = ? AND approved_at IS NULL AND rejected_at IS NULL
      AND EXISTS (SELECT 1 FROM news_articles WHERE id = ? AND pending_hash = ?)
      AND NOT EXISTS (
        SELECT 1 FROM news_articles other JOIN news_versions lead ON lead.article_id = other.id AND lead.content_hash = other.published_hash
        WHERE other.id <> ? AND lead.approved_at IS NOT NULL
        AND (lead.group_key = ? OR other.canonical_url = ? OR EXISTS (
          SELECT 1 FROM json_each(lead.review_json, '$.supportingSources') AS link
          WHERE json_extract(link.value, '$.title') = 'Official record' AND json_extract(link.value, '$.url') = ?
        ))
      )
    `).bind(time, reviewer, JSON.stringify(snapshot), groupKey, id, versionHash, id, versionHash, id, groupKey, officialUrl, officialUrl),
    db.prepare(`
      UPDATE news_articles SET published_hash = pending_hash, pending_hash = NULL
      WHERE id = ? AND pending_hash = ? AND EXISTS (
        SELECT 1 FROM news_versions WHERE article_id = ? AND content_hash = ? AND approved_at = ?
      )
    `).bind(id, versionHash, id, versionHash, time),
  ]);
  return published.meta.changes > 0 ? await getArticle(db, id) ?? 'conflict' : 'conflict';
}

export async function rejectNews(db: D1Database, id: string, versionHash: string, reviewer: string, reason: string): Promise<boolean> {
  const rejected = await db.prepare(`
    UPDATE news_versions SET rejected_at = ?, rejected_by = ?, rejection_reason = ?
    WHERE article_id = ? AND content_hash = ? AND approved_at IS NULL AND rejected_at IS NULL
    AND EXISTS (SELECT 1 FROM news_articles WHERE id = ? AND pending_hash = ?)
  `).bind(new Date().toISOString(), reviewer, reason, id, versionHash, id, versionHash).run();
  return rejected.meta.changes === 1;
}

export async function withdrawNews(db: D1Database, id: string, versionHash: string, reviewer: string, reason: string): Promise<boolean> {
  const decisionId = crypto.randomUUID();
  const [, updated] = await db.batch([
    db.prepare(`
      INSERT INTO news_withdrawals (decision_id, article_id, version_hash, reviewer, reason)
      SELECT ?, id, published_hash, ?, ? FROM news_articles WHERE id = ? AND published_hash = ?
    `).bind(decisionId, reviewer, reason, id, versionHash),
    db.prepare(`
      UPDATE news_articles SET published_hash = NULL WHERE id = ? AND published_hash = ?
      AND EXISTS (SELECT 1 FROM news_withdrawals WHERE decision_id = ?)
    `).bind(id, versionHash, decisionId),
  ]);
  return updated.meta.changes > 0;
}

export function reviewDate(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value ? date.toISOString() : null;
}

export function isMissouriOffice(url: URL): boolean {
  return url.hostname === 'mo.gov' || url.hostname.endsWith('.mo.gov');
}

export async function scheduleNews(env: NewsEnv, scheduledTime = Date.now()): Promise<number> {
  const windowStart = new Date(Math.floor(scheduledTime / windowMs) * windowMs).toISOString();
  const utcHour = new Date(windowStart).getUTCHours();
  const sources = await env.DB.prepare(`
    SELECT s.id FROM news_sources s LEFT JOIN news_official_indexes i ON i.source_id = s.id
    WHERE s.enabled = 1 AND (i.adapter IS NULL OR (
      s.publisher_kind = 'official' AND s.usage_mode = 'link_only' AND length(trim(coalesce(s.permission_note, ''))) > 0
      AND ? % i.poll_hours = 0
    ))
    ORDER BY s.id LIMIT 10
  `).bind(utcHour).all<{ id: string }>();
  const count = sources.results.length;
  if (!count) return 0;
  await env.NEWS_QUEUE.sendBatch(sources.results.map(({ id }, index) => ({
    body: { sourceId: id, windowStart, limit: Math.floor(10 / count) + Number(index < 10 % count) },
  })));
  return count;
}

function validJob(job: FeedJob): boolean {
  const time = Date.parse(job?.windowStart);
  return typeof job?.sourceId === 'string' && /^[a-z0-9-]{1,80}$/.test(job.sourceId)
    && Number.isInteger(job.limit) && job.limit >= 1 && job.limit <= 10
    && Number.isFinite(time) && time % windowMs === 0 && new Date(time).toISOString() === job.windowStart;
}

function relatedIssues(title: string): string[] {
  const normalized = title.normalize('NFKC').toLowerCase();
  return issueCatalog.filter((issue) => civicIssuePhrases(issue)
    .some((term) => term.length >= 8 && normalized.includes(term.toLowerCase()))).slice(0, 4).map((issue) => issue.id);
}

async function feedSelection(env: NewsEnv, source: IntakeSource, job: FeedJob): Promise<FeedEntry[]> {
  const headers = new Headers({ Accept: source.index_adapter ? 'text/html'
    : 'application/rss+xml, application/atom+xml, application/xml, text/xml' });
  if (!source.index_adapter && !modelAllowed(source)) {
    if (source.etag) headers.set('If-None-Match', source.etag);
    if (source.last_modified) headers.set('If-Modified-Since', source.last_modified);
  }
  const { response, url } = await permittedFetch(
    env.DB, source, source.feed_url, new URL(source.feed_url).pathname, headers, env.fetcher ?? fetch,
  );
  if (response.status === 304) return [];
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    if (response.status === 429 || response.status >= 500) throw new Error('The news source is temporarily unavailable.');
    throw new SourceDenied('The news feed is unavailable.');
  }
  const items = source.index_adapter ? await parseOfficialIndex(response, url, source, source.index_adapter, job.windowStart)
    : parseFeed(await readText(response), source);
  const scan = items.slice(0, 250);
  let eligible = scan;
  if (!modelAllowed(source) && scan.length) {
    const versions = await Promise.all(scan.map(async (item) => ({
      id: await contentHash(item.canonicalUrl),
      hash: await contentHash(JSON.stringify({ ...item, text: '' })),
    })));
    if (source.index_adapter && source.baseline_json === null) {
      const { meta } = await env.DB.prepare(`
        UPDATE news_official_indexes
        SET baseline_json = ?, baseline_at = ?
        WHERE source_id = ? AND baseline_json IS NULL
      `).bind(JSON.stringify(versions.map(({ hash }) => hash)), job.windowStart, source.id).run();
      if (meta.changes) return [];
      throw new Error('The index baseline changed while this check was running.');
    }
    const existing = await env.DB.prepare(`
      SELECT v.article_id, v.content_hash FROM json_each(?) j
      JOIN news_versions v ON v.article_id = json_extract(j.value, '$.id')
        AND v.content_hash = json_extract(j.value, '$.hash')
    `).bind(JSON.stringify(versions)).all<{ article_id: string; content_hash: string }>();
    const known = new Set(existing.results.map((row) => row.content_hash));
    for (const hash of JSON.parse(source.baseline_json ?? '[]') as string[]) known.add(hash);
    eligible = scan.filter((_, index) => !known.has(versions[index].hash));
  }
  // Persist validators after the feed's backlog is drained so later windows can catch up.
  if (!source.index_adapter && !eligible.length && items.length === scan.length) {
    await env.DB.prepare('UPDATE news_sources SET etag = ?, last_modified = ? WHERE id = ?')
      .bind(response.headers.get('etag'), response.headers.get('last-modified'), source.id).run();
  }
  return eligible.slice(0, job.limit);
}

export async function extractPublisherText(env: NewsEnv, source: NewsSource, url: URL, response: Response): Promise<string> {
  const htmlAvailable = response.ok && Boolean(response.headers.get('content-type')?.includes('text/html'));
  const text = await articleText(response, undefined, source.fetch_mode === 'browser');
  if (!text && htmlAvailable && source.fetch_mode === 'browser' && env.renderMarkdown) {
    await waitToRender(env.DB, source, url, env.fetcher ?? fetch);
    return browserText(await env.renderMarkdown(url, source));
  }
  return text;
}

export async function stageNewsVersion(env: NewsEnv, source: NewsSource, item: FeedEntry, options: {
  intakeKind: PendingArticle['intakeKind'];
  observedAt: string;
  text?: string;
  issueIds?: string[];
  score?: number;
  hints?: CandidateHints;
}): Promise<boolean> {
  const { intakeKind, observedAt, text = '', issueIds = relatedIssues(item.title), score = 0, hints } = options;
  const known = await env.DB.prepare('SELECT latest_window FROM news_articles WHERE canonical_url = ?')
    .bind(item.canonicalUrl).first<{ latest_window: string | null }>();
  if (known?.latest_window && known.latest_window > observedAt) return false;
  const hash = await contentHash(JSON.stringify({ ...item, text }));
  const articleId = await contentHash(item.canonicalUrl);
  const existing = await env.DB.prepare('SELECT 1 FROM news_versions WHERE article_id = ? AND content_hash = ?')
    .bind(articleId, hash).first();
  if (existing) {
    if (intakeKind === 'feed') {
      await env.DB.prepare(`
        UPDATE news_articles SET latest_window = ?, pending_hash = CASE WHEN published_hash = ? THEN NULL ELSE pending_hash END
        WHERE id = ? AND (latest_window IS NULL OR latest_window <= ?) AND (published_hash = ? OR pending_hash = ?)
      `).bind(observedAt, hash, articleId, observedAt, hash, hash).run();
    }
    return false;
  }

  const evidence = text && env.extract && modelAllowed(source) ? verifiedEvidence(await env.extract(text), text) : [];
  const suggestions: CandidateHints = {
    governingBody: hints?.governingBody ?? evidence.find((span) => span.kind === 'governing_body')?.text,
    eventDate: hints?.eventDate,
  };
  const fetched = new Date().toISOString();
  const [, inserted, queued] = await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO news_articles (id, source_id, canonical_url) VALUES (?, ?, ?)')
      .bind(articleId, source.id, item.canonicalUrl),
    env.DB.prepare(`
      INSERT OR IGNORE INTO news_versions
        (article_id, content_hash, title, published_at, fetched_at, extraction_status, evidence_json, issue_ids_json,
          intake_kind, relevance_score, group_key, intake_hints_json)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM news_articles WHERE id = ? AND (latest_window IS NULL OR latest_window <= ?))
    `).bind(articleId, hash, item.title, item.publishedAt, fetched, evidence.length ? 'grounded' : 'link_only',
      JSON.stringify(evidence), JSON.stringify(issueIds), intakeKind, score, publicationGroup(item.title, item.publishedAt),
      JSON.stringify(suggestions), articleId, observedAt),
    env.DB.prepare(`
      UPDATE news_articles SET pending_hash = ?, latest_window = ?
      WHERE id = ? AND (latest_window IS NULL OR latest_window <= ?) AND EXISTS (
        SELECT 1 FROM news_versions
        WHERE article_id = ? AND content_hash = ? AND fetched_at = ? AND approved_at IS NULL AND rejected_at IS NULL
      )
    `).bind(hash, observedAt, articleId, observedAt, articleId, hash, fetched),
  ]);
  return inserted.meta.changes > 0 && queued.meta.changes > 0;
}

async function processEntry(env: NewsEnv, source: IntakeSource, item: FeedEntry, windowStart: string): Promise<void> {
  let text = '';
  if (!source.index_adapter && env.extract && modelAllowed(source)) {
    try {
      const { url, response } = await permittedFetch(
        env.DB, source, item.canonicalUrl, source.article_path, { Accept: 'text/html' }, env.fetcher ?? fetch,
      );
      text = await extractPublisherText(env, source, url, response);
    } catch (error) {
      if (!(error instanceof SourceDenied)) throw error;
    }
  }
  const senateIndex = source.index_adapter === 'senate-daily-actions';
  await stageNewsVersion(env, source, item, {
    observedAt: windowStart, intakeKind: 'feed', text,
    issueIds: senateIndex ? ['government-and-civic-engagement-legislative-bill-tracking'] : undefined,
    hints: senateIndex ? { governingBody: 'Missouri Senate', eventDate: item.eventDate } : undefined,
  });
}

async function runJob(job: FeedJob, env: NewsEnv): Promise<void> {
  if (!validJob(job)) return;
  const { DB } = env;
  const source = await DB.prepare(`
    SELECT s.*, i.adapter AS index_adapter, i.baseline_json
    FROM news_sources s LEFT JOIN news_official_indexes i ON i.source_id = s.id
    WHERE s.id = ? AND s.enabled = 1 AND (i.adapter IS NULL OR (
      s.publisher_kind = 'official' AND s.usage_mode = 'link_only' AND length(trim(coalesce(s.permission_note, ''))) > 0
      AND ? % i.poll_hours = 0
    ))
  `).bind(job.sourceId, new Date(job.windowStart).getUTCHours()).first<IntakeSource>();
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
  let outcome = 'retrying';
  let reason: string | null = 'A temporary intake failure will be retried.';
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
    outcome = 'success';
    reason = null;
  } catch (error) {
    if (!(error instanceof SourceDenied)) throw error;
    console.warn('News source stopped by publisher or feed policy.', { sourceId: job.sourceId });
    completed = true;
    outcome = 'manual_review';
    reason = error.message.slice(0, 240);
  } finally {
    await DB.prepare(`UPDATE news_feed_runs SET completed = ?, lease_until = 0, outcome = ?, reason = ?, finished_at = ?
      WHERE source_id = ? AND window_start = ? AND lease_until = ?`)
      .bind(completed ? 1 : 0, outcome, reason, new Date().toISOString(), source.id, job.windowStart, lease).run();
  }
}

export async function consumeNews(batch: MessageBatch<NewsJob>, env: NewsEnv): Promise<void> {
  for (const message of batch.messages) {
    try {
      if (message.body && 'kind' in message.body) {
        if (message.body.kind === 'discovery') await env.discover?.(message.body);
        if (message.body.kind === 'issue-source') await env.checkIssueSource?.(message.body);
      } else {
        await runJob(message.body, env);
      }
      message.ack();
    } catch {
      console.warn('Retrying a civic intake job.', { attempt: message.attempts });
      message.retry({ delaySeconds: Math.min(900, 60 * 2 ** (message.attempts - 1)) });
    }
  }
}
