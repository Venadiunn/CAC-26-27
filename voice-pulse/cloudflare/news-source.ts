import { XMLParser, XMLValidator } from 'fast-xml-parser';
import robotsParser from 'robots-parser';

export type NewsSource = {
  id: string;
  name: string;
  origin: string;
  feed_url: string;
  article_path: string;
  jurisdiction: string;
  usage_mode: 'link_only' | 'extract';
  fetch_mode: 'html' | 'browser';
  permission_note: string | null;
  crawl_delay_seconds: number;
  etag: string | null;
  last_modified: string | null;
  publisher_kind?: 'official' | 'reporting';
  discovery_note?: string | null;
};

export type FeedEntry = { canonicalUrl: string; title: string; publishedAt: string | null; eventDate?: string };
export type ExtractionEvidence = { kind: string; text: string; start: number; end: number };

const crawler = 'VOICEPulseNews';
const extractKinds = new Set(['civic_event', 'decision', 'governing_body', 'event_date']);
const textLimit = 9_000;
const robotsByOrigin = new Map<string, { rules: ReturnType<typeof robotsParser>; expiresAt: number }>();

export class SourceDenied extends Error {}

function normalizeLink(url: URL): URL {
  url.hash = '';
  for (const name of [...url.searchParams.keys()]) {
    if (/^(utm_.+|fbclid|gclid)$/i.test(name)) url.searchParams.delete(name);
  }
  url.searchParams.sort();
  return url;
}

export function publisherLink(value: unknown): URL | undefined {
  if (typeof value !== 'string' || value.length > 1_000) return undefined;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.port
      || !/^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z]{2,}$/i.test(url.hostname)
      || /\.(?:local|internal|test|invalid|example|localhost|onion)$/i.test(url.hostname)
      || /(^|\.)(?:google\.[^.]+|google\.co\.[^.]+|google\.com\.[^.]+|bing\.com|search\.brave\.com|duckduckgo\.com|t\.co|bit\.ly|tinyurl\.com)$/i.test(url.hostname)
      || (url.pathname === '/' && !url.search)) return undefined;
    return normalizeLink(url);
  } catch {
    return undefined;
  }
}

export function matchesSource(url: URL, source: NewsSource, path: string): boolean {
  const pathMatches = path.endsWith('/')
    ? url.pathname.toLowerCase().startsWith(path.toLowerCase())
    : url.pathname.toLowerCase() === path.toLowerCase();
  return url.protocol === 'https:' && !url.username && !url.password && url.origin === source.origin && pathMatches;
}

export function inSource(value: string, source: NewsSource, path: string): URL {
  const url = new URL(value);
  if (!matchesSource(url, source, path)) {
    throw new SourceDenied('Destination is outside the approved source.');
  }
  url.hash = '';
  return url;
}

export function modelAllowed(source: NewsSource): boolean {
  // The county disallows AI crawler access to these feed and article paths.
  return source.usage_mode === 'extract' && Boolean(source.permission_note?.trim())
    && new URL(source.origin).hostname !== 'www.sccmo.org';
}

export function publicationGroup(title: string, publishedAt: string | null): string | null {
  const bill = title.match(/\b(HB|SB|HJR|SJR|HCR|SCR)\s*0*(\d{1,5})\b/i);
  return bill && publishedAt ? `bill:${publishedAt.slice(0, 4)}:${bill[1].toLowerCase()}${bill[2]}` : null;
}

function plain(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|apos|#39);/g, (match) => ({
    '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#39;': "'",
  })[match] ?? match).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function publicationDate(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
}

export function parseFeed(xml: string, source: NewsSource): FeedEntry[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) {
    throw new SourceDenied('The source did not return a supported feed.');
  }
  const parser = new XMLParser({ ignoreAttributes: false, processEntities: false, parseTagValue: false });
  const document = parser.parse(xml) as {
    rss?: { channel?: { item?: Record<string, unknown> | Record<string, unknown>[] } };
    feed?: { entry?: Record<string, unknown> | Record<string, unknown>[] };
  };
  if (!document.rss?.channel && !document.feed) throw new SourceDenied('The source did not return an RSS or Atom feed.');
  const entries = document.rss?.channel?.item ?? document.feed?.entry ?? [];
  const result = new Map<string, FeedEntry>();
  for (const entry of Array.isArray(entries) ? entries : [entries]) {
    if (!entry || typeof entry !== 'object') continue;
    const title = plain(entry.title).slice(0, 240);
    const linkItems = Array.isArray(entry.link) ? entry.link : [entry.link];
    const link = linkItems.find((candidate) => typeof candidate === 'string'
      || (candidate?.['@_href'] && (!candidate['@_rel'] || candidate['@_rel'] === 'alternate')));
    const href = plain(typeof link === 'string' ? link : link?.['@_href']);
    if (!title || !href) continue;
    try {
      const url = normalizeLink(inSource(new URL(href, source.origin).href, source, source.article_path));
      result.set(url.href, { canonicalUrl: url.href, title, publishedAt: publicationDate(entry.pubDate ?? entry.published) });
    } catch {
      continue;
    }
  }
  return [...result.values()].sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
}

async function reserveHost(db: D1Database, origin: string, seconds: number): Promise<void> {
  if (seconds > 60) throw new SourceDenied('The publisher requires a slower crawl than this pilot supports.');
  const delay = Math.max(seconds, 1) * 1000;
  const now = Date.now();
  const slot = await db.prepare(`
    INSERT INTO news_host_pace (origin, next_at_ms) VALUES (?, ? + ?)
    ON CONFLICT (origin) DO UPDATE SET next_at_ms = max(next_at_ms, ?) + ?
    RETURNING next_at_ms - ? AS start_at
  `).bind(origin, now, delay, now, delay, delay).first<{ start_at: number }>();
  if (!slot) throw new Error('Could not reserve a source request.');
  const wait = slot.start_at - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}

export async function waitToRender(db: D1Database, source: NewsSource, url: URL, fetcher: typeof fetch): Promise<void> {
  const rules = await sourceRules(db, source, fetcher);
  if (rules.isAllowed(url.href, crawler) !== true) throw new SourceDenied('The publisher disallows this path.');
  await reserveHost(db, source.origin, Math.max(source.crawl_delay_seconds, rules.getCrawlDelay(crawler) ?? 0));
}

export async function readText(response: Request | Response, limit = 1_000_000): Promise<string> {
  if (Number(response.headers.get('Content-Length')) > limit) {
    void response.body?.cancel().catch(() => undefined);
    throw new SourceDenied('Source response exceeds size limit.');
  }
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let length = 0;
  let text = '';
  try {
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      length += item.value.byteLength;
      if (length > limit) {
        void reader.cancel().catch(() => undefined);
        throw new SourceDenied('Source response exceeds size limit.');
      }
      text += decoder.decode(item.value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

async function sourceRules(db: D1Database, source: NewsSource, fetcher: typeof fetch) {
  const cached = robotsByOrigin.get(source.origin);
  if (cached && cached.expiresAt > Date.now()) return cached.rules;
  const url = new URL('/robots.txt', source.origin);
  if (url.protocol !== 'https:' || url.origin !== source.origin || url.username || url.password) {
    throw new SourceDenied('Invalid publisher origin.');
  }
  await reserveHost(db, source.origin, source.crawl_delay_seconds);
  const response = await fetcher(url, {
    redirect: 'manual',
    headers: { 'User-Agent': crawler },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok && response.status !== 404) {
    void response.body?.cancel().catch(() => undefined);
    if (response.status >= 500 || response.status === 429) throw new Error('Publisher rules are unavailable.');
    throw new SourceDenied('Publisher rules could not be confirmed.');
  }
  const rules = robotsParser(url.href, response.ok ? await readText(response, 256_000) : '');
  if (!response.ok) void response.body?.cancel().catch(() => undefined);
  robotsByOrigin.set(source.origin, { rules, expiresAt: Date.now() + 60 * 60 * 1000 });
  return rules;
}

export async function permittedFetch(
  db: D1Database, source: NewsSource, start: string, path: string,
  headers: HeadersInit, fetcher: typeof fetch,
): Promise<{ url: URL; response: Response }> {
  let url = inSource(start, source, path);
  const rules = await sourceRules(db, source, fetcher);
  const crawlDelay = Math.max(source.crawl_delay_seconds, rules.getCrawlDelay(crawler) ?? 0);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (rules.isAllowed(url.href, crawler) !== true) throw new SourceDenied('The publisher disallows this path.');
    await reserveHost(db, source.origin, crawlDelay);
    const requestHeaders = new Headers(headers);
    requestHeaders.set('User-Agent', crawler);
    const response = await fetcher(url, {
      headers: requestHeaders, redirect: 'manual', signal: AbortSignal.timeout(12_000),
    });
    if (![301, 302, 303, 307, 308].includes(response.status)) return { url, response };
    void response.body?.cancel().catch(() => undefined);
    const location = response.headers.get('Location');
    if (!location) throw new SourceDenied('Publisher redirected without a destination.');
    url = inSource(new URL(location, url).href, source, path);
  }
  throw new SourceDenied('Publisher redirected too many times.');
}

function cleanText(text: string): string {
  if (/\b(?:subscriber[s]? only|subscribe to (?:continue|read)|sign in to (?:continue|read)|verify you are human|enable javascript and cookies|access denied)\b/i.test(text)) return '';
  return text.replace(/\s+/g, ' ').trim().slice(0, textLimit);
}

export async function articleText(response: Response, selector = 'article, main, [role=main], #mainContent', allowBrowser = false): Promise<string> {
  if (!response.ok || !response.headers.get('content-type')?.toLowerCase().includes('text/html')) {
    void response.body?.cancel().catch(() => undefined);
    if (response.status >= 500 || response.status === 429) throw new Error('Publisher article is temporarily unavailable.');
    return '';
  }
  const html = await readText(response);
  let text = '';
  const rewriter = new HTMLRewriter()
    .on('script, style, aside, footer, nav, [hidden], [aria-hidden=true]', {
      element(element) { element.remove(); },
    })
    .on(selector, { text(chunk) { text += chunk.text; } })
    .on(`${selector.split(',').flatMap((root) => ['p', 'h1', 'h2', 'h3', 'li', 'br'].map((tag) => `${root.trim()} ${tag}`)).join(', ')}`, {
      element() { text += ' '; },
    });
  await rewriter.transform(new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })).arrayBuffer();
  const cleaned = cleanText(text);
  if (allowBrowser && !cleaned && /(?:captcha|paywall|subscribe to continue|access denied)/i.test(html)) {
    throw new SourceDenied('Publisher page is blocked or requires a subscription.');
  }
  return cleaned;
}

export function verifiedEvidence(value: unknown, text: string): ExtractionEvidence[] {
  if (!Array.isArray(value) || value.length > 12) throw new Error('Invalid extraction response.');
  const characters = Array.from(text);
  return value.map((entry) => {
    if (!entry || typeof entry !== 'object') throw new Error('Invalid evidence.');
    const { kind, text: excerpt, start, end } = entry;
    if (!extractKinds.has(kind) || typeof excerpt !== 'string' || !excerpt.trim() || excerpt.length > 350
      || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start
      || characters.slice(start, end).join('') !== excerpt) {
      throw new Error('Unverified evidence was rejected.');
    }
    return { kind, text: excerpt, start, end };
  });
}

export function browserText(value: string): string {
  return cleanText(value);
}
