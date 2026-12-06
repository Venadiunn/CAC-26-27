import { issueCatalog } from '../data/issues-data.js';
import { json, methodNotAllowed, notFound } from '../server/web-api.ts';
import type { NewsReview } from '../types/index.ts';
import { discoveryStatus } from './news-discovery.ts';
import { newsIntakeStatus } from './news-intake-status.ts';
import { publisherLink, readText, type NewsSource } from './news-source.ts';
import { approveNews, contentHash, getPendingNews, isMissouriOffice, rejectNews, reviewDate, stageNewsVersion, withdrawNews, type NewsEnv } from './news.ts';

const sha256 = /^[a-f0-9]{64}$/;

export async function requestObject(request: Request): Promise<Record<string, unknown> | undefined> {
  if (request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') return undefined;
  try {
    const value: unknown = JSON.parse(await readText(request, 4_096));
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
  } catch {
    return undefined;
  }
}

function field(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length > max) return '';
  return value.replace(/\s+/g, ' ').trim();
}

function readAudit(data: Record<string, unknown>): NewsReview | undefined {
  if (!Array.isArray(data.issueIds) || data.issueIds.length > 4 || !data.issueIds.every((id) => typeof id === 'string')) return undefined;
  for (const [key, max] of [['publishedOn', 10], ['eventOn', 10], ['officialRecordUrl', 1_000], ['supportingUrl', 1_000]] as const) {
    if (data[key] !== undefined && (typeof data[key] !== 'string' || data[key].length > max)) return undefined;
  }
  return {
    issueIds: data.issueIds,
    jurisdiction: field(data.jurisdiction, 100),
    governingBody: field(data.governingBody, 150),
    publishedOn: field(data.publishedOn, 10),
    eventOn: field(data.eventOn, 10),
    officialRecordUrl: field(data.officialRecordUrl, 1_000),
    supportingUrl: field(data.supportingUrl, 1_000),
    verified: data.verified === true,
  };
}

async function submitLink(env: NewsEnv, data: Record<string, unknown>): Promise<Response> {
  const url = publisherLink(data.url);
  const title = field(data.title, 240);
  const issue = issueCatalog.find(({ id }) => id === data.issueId);
  const date = typeof data.publishedOn === 'string' ? data.publishedOn.trim() : '';
  const publishedAt = reviewDate(date);
  if (!url || !title || !issue || (date && (!publishedAt || date > new Date().toISOString().slice(0, 10)))) {
    return json({ error: 'Use the original HTTPS publisher link, a headline, an issue, and a valid publication date when known.' }, 400);
  }
  let source = await env.DB.prepare('SELECT * FROM news_sources WHERE origin = ? ORDER BY enabled DESC, id LIMIT 1')
    .bind(url.origin).first<NewsSource>();
  if (!source) {
    const publisher = field(data.publisher, 120);
    if (!publisher) return json({ error: 'Enter the publisher name shown on the original page.' }, 400);
    const id = `publisher-${await contentHash(url.origin)}`;
    await env.DB.prepare(`
      INSERT OR IGNORE INTO news_sources (id, name, origin, feed_url, article_path, jurisdiction, enabled, publisher_kind)
      VALUES (?, ?, ?, ?, '/', 'Missouri', 0, ?)
    `).bind(id, publisher, url.origin, url.origin, isMissouriOffice(url) ? 'official' : 'reporting').run();
    source = await env.DB.prepare('SELECT * FROM news_sources WHERE id = ?').bind(id).first<NewsSource>();
    if (!source) throw new Error('Could not register publisher.');
  }

  // A reviewer-submitted link is never fetched or sent to a model at submission time.
  const queued = await stageNewsVersion(env, source, { canonicalUrl: url.href, title, publishedAt }, {
    observedAt: new Date().toISOString(), intakeKind: 'submitted', issueIds: [issue.id],
  });
  return queued ? json({ queued }, 202) : json({ error: 'This story version is already in the review history.' }, 409);
}

export async function handleNewsReview(
  request: Request, env: NewsEnv, reviewer: string, capabilities: { searchEnabled: boolean; modelCheck: boolean; issueReview?: boolean; availabilityEnabled?: boolean },
): Promise<Response> {
  const path = new URL(request.url).pathname;
  if (path !== '/api/review/news' && path !== '/api/review/news/submit') return notFound();
  if (path === '/api/review/news' && request.method === 'GET') {
    const [articles, discovery, intake] = await Promise.all([getPendingNews(env.DB), discoveryStatus(env.DB), newsIntakeStatus(env.DB)]);
    return json({ articles, discovery, intake, ...capabilities });
  }
  if (request.method !== 'POST') return methodNotAllowed(path.endsWith('/submit') ? 'POST' : 'GET, POST');
  const data = await requestObject(request);
  if (!data) return json({ error: 'Send a valid review request.' }, 400);
  if (path.endsWith('/submit')) return submitLink(env, data);

  if (typeof data.id !== 'string' || !sha256.test(data.id) || typeof data.versionHash !== 'string' || !sha256.test(data.versionHash)) {
    return json({ error: 'Select the exact story version.' }, 400);
  }
  const conflict = () => json({ error: 'This version changed, was reviewed, or already has published lead coverage. Refresh the queue.' }, 409);
  if (data.action === 'withdraw') {
    const reason = field(data.reason, 400);
    if (!reason) return json({ error: 'Enter a short withdrawal reason.' }, 400);
    return await withdrawNews(env.DB, data.id, data.versionHash, reviewer, reason) ? json({ withdrawn: true }) : conflict();
  }
  if (data.action === 'reject') {
    const reason = field(data.reason, 400);
    if (!reason) return json({ error: 'Enter a short rejection reason.' }, 400);
    return await rejectNews(env.DB, data.id, data.versionHash, reviewer, reason) ? json({ rejected: true }) : conflict();
  }
  const audit = readAudit(data);
  if (data.action !== 'approve' || !audit) return json({ error: 'Complete the audit before publishing.' }, 400);
  const result = await approveNews(env.DB, data.id, data.versionHash, reviewer, audit);
  if (result === 'invalid') {
    return json({ error: 'Check the Missouri location, responsible body, topic tags, dates, and official record before publishing.' }, 400);
  }
  return result === 'conflict' ? conflict() : json({ article: result });
}
