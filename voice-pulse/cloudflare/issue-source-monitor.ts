import { SourceDenied, permittedFetch, publisherLink, readText, type NewsSource } from './news-source.ts';
import { contentHash, isMissouriOffice, type IssueSourceJob, type NewsEnv } from './news.ts';

type Watch = {
  id: string;
  source_url: string;
  selector: string;
  fingerprint: string | null;
  last_checked_at: string | null;
};

type MonitorEnv = Pick<NewsEnv, 'DB' | 'NEWS_QUEUE' | 'fetcher'>;

export async function scheduleIssueSources(env: MonitorEnv, time = Date.now()): Promise<number> {
  const observedAt = new Date(time).toISOString();
  const due = await env.DB.prepare(`
    SELECT id FROM issue_source_watches WHERE enabled = 1
    AND (last_checked_at IS NULL OR julianday(last_checked_at) + poll_hours / 24.0 <= julianday(?))
    ORDER BY last_checked_at, id LIMIT 25
  `).bind(observedAt).all<{ id: string }>();
  if (due.results.length) {
    await env.NEWS_QUEUE.sendBatch(due.results.map(({ id }) => ({
      body: { kind: 'issue-source' as const, watchId: id, observedAt },
    })));
  }
  return due.results.length;
}

export async function issueSourceFingerprint(response: Response, selector: string, base: URL): Promise<string | null> {
  if (!response.headers.get('Content-Type')?.toLowerCase().includes('text/html')) {
    void response.body?.cancel().catch(() => undefined);
    return null;
  }
  const html = await readText(response, 750_000);
  let text = '';
  const links = new Set<string>();
  const rewriter = new HTMLRewriter()
    .on('script, style, aside, footer, nav, [hidden], [aria-hidden=true]', { element(tag) { tag.remove(); } })
    .on(selector, { text(chunk) { text += chunk.text; } })
    .on(['p', 'div', 'li', 'tr', 'h1', 'h2', 'h3', 'h4', 'br'].map((tag) => `${selector} ${tag}`).join(', '), {
      element() { text += ' '; },
    })
    .on(`${selector} a[href]`, { element(tag) {
      try {
        const href = tag.getAttribute('href');
        if (!href || href.startsWith('#')) return;
        const link = publisherLink(new URL(href, base).href);
        if (link) links.add(link.href);
      } catch {
        // Unparseable markup contributes no link.
      }
    } });
  await rewriter.transform(new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })).arrayBuffer();
  const normalized = text.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (normalized.length < 30 || /^(?:access denied|verify you are human|enable javascript and cookies)/i.test(normalized)) return null;
  return contentHash(JSON.stringify([normalized, [...links].sort()]));
}

export async function checkIssueSource(
  env: MonitorEnv, job: IssueSourceJob, fingerprint = issueSourceFingerprint, now = Date.now,
): Promise<void> {
  if (!/^[\w-]{1,100}$/.test(job.watchId) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(job.observedAt)) return;
  const watch = await env.DB.prepare('SELECT * FROM issue_source_watches WHERE enabled = 1 AND id = ?')
    .bind(job.watchId).first<Watch>();
  if (!watch || (watch.last_checked_at && watch.last_checked_at >= job.observedAt)) return;
  const url = publisherLink(watch.source_url);
  if (!url || !isMissouriOffice(url) || !/^[#.]?[A-Za-z][\w-]*$/.test(watch.selector)) {
    throw new SourceDenied('Invalid official source watch.');
  }
  const source: NewsSource = {
    id: watch.id, name: watch.id, origin: url.origin, feed_url: url.href, article_path: url.pathname,
    jurisdiction: 'Missouri', usage_mode: 'link_only', fetch_mode: 'html', permission_note: null,
    crawl_delay_seconds: 1, etag: null, last_modified: null,
  };
  let status: 'ok' | 'missing' | 'manual';
  let hash = watch.fingerprint;
  try {
    const result = await permittedFetch(env.DB, source, url.href, url.pathname, { Accept: 'text/html' }, env.fetcher ?? fetch);
    if (result.response.ok) {
      const captured = await fingerprint(result.response, watch.selector, result.url);
      status = captured ? 'ok' : 'manual';
      hash = captured ?? hash;
    } else {
      void result.response.body?.cancel().catch(() => undefined);
      if (result.response.status === 429 || result.response.status >= 500) throw new Error('Official source is temporarily unavailable.');
      status = [404, 410].includes(result.response.status) ? 'missing' : 'manual';
    }
  } catch (error) {
    if (!(error instanceof SourceDenied)) throw error;
    status = 'manual';
  }
  const observed = status === 'ok' || status === 'missing';
  const detectedAt = observed ? new Date(now()).toISOString() : null;
  await env.DB.prepare(`
    UPDATE issue_source_watches
    SET last_checked_at = ?, last_status = ?, fingerprint = ?,
      observed_at = coalesce(?, observed_at), observed_status = coalesce(?, observed_status)
    WHERE id = ? AND enabled = 1 AND (last_checked_at IS NULL OR last_checked_at < ?)
  `).bind(job.observedAt, status, hash, detectedAt, observed ? status : null, watch.id, job.observedAt).run();
}
