import { civicIssuePhrases, dailyNewsTopics } from '../data/news-search.ts';
import { issueCatalog, issueCategories } from '../data/issues-data.js';
import { matchesSource, modelAllowed, permittedFetch, publisherLink, readText, type NewsSource } from './news-source.ts';
import { extractPublisherText, isMissouriOffice, stageNewsVersion, type DiscoveryJob, type NewsEnv } from './news.ts';

type Issue = typeof issueCatalog[number];
type PageMetadata = { title: string; description: string; publishedAt: string | null; canonical?: string };
type DiscoveryEnv = NewsEnv & { searchKey: string };

const searchEndpoint = 'https://api.search.brave.com/res/v1/web/search';
const civicAction = /\b(?:hearings?|bills?|budgets?|ordinances?|public notices?|public comments?|public meetings?|(?:city council|county commission|school board|board of education) decisions?|funding formulas?|grants?|rulemaking|permits?|ballot measures?|votes?|voted|adopted|approved|filed|enacted|proposed|tax credits?)\b/i;
const publicBody = /\b(?:Missouri (?:Department of [\w ]{3,45}|Senate|House of Representatives|General Assembly|State Board of Education|Secretary of State)|(?:city|county) (?:council|commission)|(?:school|education) (?:board|district)|board of education)\b/i;
const maxPublicationAge = 31 * 86_400_000;

function clean(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function assessRelevance(issue: Issue, text: string, source: NewsSource, publishedAt: string | null, now = Date.now()) {
  const stateMention = /\bMissouri\b|\bMo\.(?=\s|[,;)]|$)|\b(?:St\. Charles|St\. Louis|Jefferson City),?\s+MO\b/i.test(text);
  const wrongMissouriCity = /\bMissouri City(?:\s*,\s*|\s+)(?:Texas|TX)\b/i.test(text);
  if (wrongMissouriCity || (!stateMention && !isMissouriOffice(new URL(source.origin))) || !civicAction.test(text)) return null;

  const normalized = ` ${clean(text)} `;
  const topicMatch = civicIssuePhrases(issue).some((phrase) => phrase.length >= 8 && normalized.includes(` ${clean(phrase)} `));
  if (!topicMatch) return null;
  const governingBody = text.match(publicBody)?.[0];
  const age = publishedAt ? now - Date.parse(publishedAt) : Infinity;
  if (publishedAt && (age < 0 || age > maxPublicationAge)) return null;
  const score = 3 + 2 + (governingBody ? 2 : 0) + (publishedAt ? 1 : 0);
  return { score, governingBody };
}

function publishedTime(value: string | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value)) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && timestamp <= Date.now() ? new Date(timestamp).toISOString() : null;
}

async function readPublisherMetadata(html: string, source: NewsSource): Promise<PageMetadata> {
  const metadata = new Map<string, string>();
  let heading = '';
  let pageTitle = '';
  let calendarTitle = '';
  let releaseDate = '';
  let canonical: string | undefined;
  const handler = new HTMLRewriter()
    .on('meta', { element(element) {
      const key = element.getAttribute('property') ?? element.getAttribute('name') ?? element.getAttribute('itemprop');
      const content = element.getAttribute('content')?.trim();
      if (key && content && !metadata.has(key)) metadata.set(key, content);
    } })
    .on('time[itemprop="datePublished"]', { element(element) {
      const value = element.getAttribute('datetime');
      if (value) metadata.set('datePublished', value);
    } })
    .on('link[rel="canonical"]', { element(element) { canonical ??= element.getAttribute('href') ?? undefined; } })
    .on('main h1:not([hidden]):not(.sr-only):not(.visually-hidden)', { text(chunk) { if (heading.length < 240) heading += chunk.text; } })
    .on('title', { text(chunk) { if (pageTitle.length < 240) pageTitle += chunk.text; } });
  if (source.origin === 'https://dnr.mo.gov') {
    handler.on('main .cal-title a', { text(chunk) { if (calendarTitle.length < 240) calendarTitle += chunk.text; } });
  }
  if (source.origin === 'https://dese.mo.gov') {
    handler.on('main .field--name-field-news-date', { text(chunk) { if (releaseDate.length < 40) releaseDate += chunk.text; } });
  }
  await handler.transform(new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })).arrayBuffer();
  function visible(value: string) {
    return value.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, code: string) => ({
      amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ',
    })[code] ?? '').replace(/\s+/g, ' ').trim();
  }
  const visibleDate = visible(releaseDate);
  const releaseTimestamp = /^[a-z]{3} \d{1,2}, \d{4}$/i.test(visibleDate) ? Date.parse(`${visibleDate} 00:00 UTC`) : NaN;
  return {
    title: visible(calendarTitle.trim() || metadata.get('og:title') || heading.trim() || pageTitle).slice(0, 240),
    description: visible(metadata.get('description') ?? metadata.get('og:description') ?? '').slice(0, 1_200),
    publishedAt: publishedTime(metadata.get('article:published_time') ?? metadata.get('datePublished'))
      ?? (Number.isFinite(releaseTimestamp) && releaseTimestamp <= Date.now() ? new Date(releaseTimestamp).toISOString() : null),
    canonical,
  };
}

async function searchLinks(key: string, query: string, fetcher: typeof fetch): Promise<URL[]> {
  const url = new URL(searchEndpoint);
  url.search = new URLSearchParams({
    q: query, count: '10', country: 'US', search_lang: 'en', freshness: 'pm', safesearch: 'strict',
    extra_snippets: 'false', result_filter: 'web',
  }).toString();
  const response = await fetcher(url, {
    headers: { Accept: 'application/json', 'X-Subscription-Token': key },
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    throw new Error('The search provider is unavailable.');
  }
  const payload = JSON.parse(await readText(response, 160_000)) as { web?: { results?: { url?: string }[] } };
  if (!payload || (payload.web && !Array.isArray(payload.web.results))) throw new Error('Invalid provider response.');
  return (payload.web?.results ?? []).slice(0, 10).flatMap((result) => {
    const link = publisherLink(result?.url);
    return link ? [link] : [];
  });
}

async function inspectPublisher(env: DiscoveryEnv, link: URL, source: NewsSource, approved: NewsSource[], issue: Issue, observedAt: string) {
  const { url, response } = await permittedFetch(
    env.DB, source, link.href, source.article_path, { Accept: 'text/html' }, env.fetcher ?? fetch,
  );
  const contentType = response.headers.get('content-type') ?? '';
  if (!response.ok || !contentType.toLowerCase().includes('text/html')) {
    void response.body?.cancel().catch(() => undefined);
    return undefined;
  }
  const html = await readText(response, 750_000);
  const page = await readPublisherMetadata(html, source);
  if (!page.title || /\b(?:verify you are human|attention required|access denied|sign in to continue)\b/i.test(page.title)) return undefined;
  const advertised = page.canonical ? publisherLink(new URL(page.canonical, url).href) : undefined;
  if (page.canonical && (!advertised || advertised.origin !== source.origin
    || !approved.some((item) => matchesSource(advertised, item, item.article_path)))) return undefined;
  const canonical = advertised ?? publisherLink(url.href);
  if (!canonical) return undefined;
  const text = env.extract && modelAllowed(source)
    ? await extractPublisherText(env, source, url, new Response(html, { headers: { 'Content-Type': contentType } }))
    : '';
  const relevance = assessRelevance(issue, [page.title, page.description, text].join(' '), source, page.publishedAt);
  if (!relevance) return undefined;
  return {
    source,
    item: { canonicalUrl: canonical.href, title: page.title, publishedAt: page.publishedAt },
    options: {
      observedAt, intakeKind: 'search' as const, text, issueIds: [issue.id], score: relevance.score,
      hints: { governingBody: relevance.governingBody },
    },
  };
}

export async function scheduleDiscovery(env: NewsEnv, now: number): Promise<number> {
  const day = new Date(now).toISOString().slice(0, 10);
  const jobs = dailyNewsTopics(day);
  if (!jobs.length) return 0;
  await env.NEWS_QUEUE.sendBatch(jobs.map(({ issue }) => ({ body: { kind: 'discovery', day, issueId: issue.id } })));
  return jobs.length;
}

export async function runDiscovery(env: DiscoveryEnv, job: DiscoveryJob): Promise<void> {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  if (job.day !== today) return;
  const topic = dailyNewsTopics(today).find(({ issue }) => issue.id === job.issueId);
  if (!topic) return;
  // Claim a daily category before contacting the provider. Redeliveries never spend another search call.
  const claim = await env.DB.prepare(`
    INSERT OR IGNORE INTO news_discovery_runs (day, category, issue_id, status) VALUES (?, ?, ?, 'started')
  `).bind(today, topic.category, topic.issue.id).run();
  if (!claim.meta.changes) return;

  let count = 0;
  let status = 'complete';
  try {
    const { results: sources } = await env.DB.prepare(`
      SELECT * FROM news_sources WHERE discovery_note IS NOT NULL AND trim(discovery_note) <> '' ORDER BY id LIMIT 30
    `).all<NewsSource>();
    if (!sources.length) throw new Error('No approved metadata sources are configured.');
    const links = await searchLinks(env.searchKey, topic.query, env.fetcher ?? fetch);
    const candidates = new Map<string, NonNullable<Awaited<ReturnType<typeof inspectPublisher>>>>();
    for (const link of new Map(links.map((url) => [url.href, url])).values()) {
      const source = sources.find((item) => matchesSource(link, item, item.article_path));
      if (!source) continue;
      try {
        const candidate = await inspectPublisher(env, link, source, sources, topic.issue, now.toISOString());
        if (candidate) candidates.set(candidate.item.canonicalUrl, candidate);
      } catch {
        // Crawler policy stops, blocked pages and bad metadata leave this URL out of the queue.
        continue;
      }
    }
    const ranked = [...candidates.values()].sort((left, right) => right.options.score - left.options.score
      || (right.item.publishedAt ?? '').localeCompare(left.item.publishedAt ?? ''));
    for (const { source, item, options } of ranked) {
      if (await stageNewsVersion(env, source, item, options)) count += 1;
      if (count === 2) break;
    }
  } catch {
    status = 'failed';
    console.warn('A scheduled civic search did not complete.', { category: topic.category });
  }
  await env.DB.prepare(`
    UPDATE news_discovery_runs SET status = ?, candidate_count = ? WHERE day = ? AND category = ?
  `).bind(status, count, today, topic.category).run();
}

export async function discoveryStatus(db: D1Database) {
  const row = await db.prepare(`
    SELECT day, count(*) AS searches, sum(candidate_count) AS candidates,
      sum(status = 'failed') AS failed, sum(status = 'started') AS inProgress
    FROM news_discovery_runs GROUP BY day ORDER BY day DESC LIMIT 1
  `).first<{ day: string; searches: number; candidates: number; failed: number; inProgress: number }>();
  return row ? { ...row, scheduled: issueCategories.length } : null;
}
