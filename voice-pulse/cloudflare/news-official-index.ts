import { publisherLink, readText, SourceDenied, type FeedEntry, type NewsSource } from './news-source.ts';

type Match = (url: URL, label: string, asOf: string, indexUrl: URL) => Omit<FeedEntry, 'canonicalUrl'> | undefined;
const labelDate = /^(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), (20\d{2})$/i;
const notice = /\b(?:public comment|bid opportunity|grant application period|loan application period|draft permit)\b/i;
const missouriCalendar = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
});

const entry = (title: string, publishedAt: string | null = null) => ({ title, publishedAt });

function calendarDate(label: string): string | null {
  const pieces = label.match(labelDate);
  if (!pieces) return null;
  const result = new Date(label + ' UTC');
  return Number.isFinite(result.valueOf()) && result.getUTCDate() === Number(pieces[2]) ? result.toISOString() : null;
}

export const senateDailyActionMetadata: Match = (url, label, asOf, indexUrl) => {
  if (url.origin !== indexUrl.origin || url.pathname.toLowerCase() !== indexUrl.pathname.toLowerCase()
    || url.searchParams.size !== 3 || url.searchParams.get('session') !== 'R' || indexUrl.searchParams.get('session') !== 'R') return;
  const year = indexUrl.searchParams.get('year');
  if (!year || !/^20\d{2}$/.test(year) || url.searchParams.get('year') !== year) return;
  const date = calendarDate(label)?.slice(0, 10);
  if (!date || date > asOf || ![year, String(Number(year) - 1)].includes(date.slice(0, 4))
    || url.searchParams.get('selectedId') !== date.replaceAll('-', '')) return;
  return { ...entry(`Missouri Senate Daily Actions · ${label}`), eventDate: date };
};

export function officialIndexLink(raw: string, indexUrl: URL): URL | undefined {
  // HTMLRewriter exposes literal attribute entities. Decode query separators once
  // before URL parsing, then apply the usual publisher URL restrictions.
  return publisherLink(new URL(raw.replace(/&(?:amp|#0*38|#x0*26);/gi, '&'), indexUrl).href);
}

export function sosRegisterMetadata(url: URL, label: string) {
  const match = label.match(/^(.+?)\s*[-–—]\s*Volume (\d+), Number (\d+)$/i);
  const publishedAt = match && calendarDate(match[1]);
  if (!match || !publishedAt) return;
  const legacy = url.pathname.toLowerCase() === '/default.aspx' && /^\?PageID=\d+$/i.test(url.search);
  const issuePath = /^\/adrules\/moreg\/(20\d{2})\/v(\d+)\/n(\d+)\/?$/i.exec(url.pathname);
  const current = issuePath && !url.search && issuePath[1] === publishedAt.slice(0, 4)
    && Number(issuePath[2]) === Number(match[2]) && Number(issuePath[3]) === Number(match[3]);
  if (legacy || current) return { title: `Missouri Register · Volume ${match[2]}, Number ${match[3]}`, publishedAt };
}

const profiles: Record<string, Match> = {
  'senate-daily-actions': senateDailyActionMetadata,
  'dese-board': (url, label) => {
    const match = url.pathname.match(/^\/(?:media\/pdf\/|state-board-education\/)?(agenda|minutes|notice)-[a-z\d-]+$/i);
    if (!match || !calendarDate(label) || /closed/i.test(url.pathname)) return;
    return entry(`State Board of Education ${match[1].toLowerCase()} · ${label}`);
  },
  'dese-finance': (url, label) => {
    if (url.hostname !== 'content.govdelivery.com' || !/^\/accounts\/MOGOVDESE\/bulletins\/[a-z\d]+$/i.test(url.pathname)
      || !/^[a-z]+ 20\d{2}$/i.test(label)) return;
    return entry(`School finance memo · ${label}`);
  },
  'dnr-notices': (url, label) => {
    if (/^\/(?:calendar\/event|public-notice)\/\d+\/?$/i.test(url.pathname) && notice.test(label)) return entry(label);
  },
  'dnr-calendar': (url, label) => {
    if (/^\/calendar\/event\/\d+\/?$/i.test(url.pathname) && !notice.test(label)
      && /\b(?:meeting|hearing|commission|council|forum|advisory board|rulemaking)\b/i.test(label)) return entry(label);
  },
  'dmh-commission': (url, label) => {
    const match = url.pathname.match(/^\/media\/pdf\/([a-z]+)-(\d{1,2})-(20\d{2})-(?:(?:mh-)?commission-)?(meeting-notice|agenda|minutes)$/i);
    if (!match || !/^\d{2}-\d{2} (?:meeting notice|agenda|minutes)$/i.test(label)) return;
    const date = match[1][0].toUpperCase() + match[1].slice(1) + ' ' + match[2] + ', ' + match[3];
    if (calendarDate(date)) return entry(`Mental Health Commission ${match[4].replaceAll('-', ' ')} · ${date}`);
  },
  'ded-broadband': (url, label) => {
    if (/^\/media\/pdf\/bead-[a-z\d-]+$/i.test(url.pathname)
      && /\b(?:notice|award|challenge|public comment|final proposal)\b/i.test(label)) return entry(label);
  },
  'sos-register': sosRegisterMetadata,
};

export async function parseOfficialIndex(
  response: Response, indexUrl: URL, source: NewsSource, adapter: string, asOf: string,
): Promise<FeedEntry[]> {
  const match = Object.hasOwn(profiles, adapter) ? profiles[adapter] : undefined;
  if (!match || !response.headers.get('Content-Type')?.toLowerCase().includes('text/html')) {
    void response.body?.cancel().catch(() => undefined);
    throw new SourceDenied('The official index format is unsupported.');
  }
  const html = await readText(response);
  const { year, month, day } = Object.fromEntries(missouriCalendar.formatToParts(new Date(asOf))
    .map(({ type, value }) => [type, value]));
  const today = `${year}-${month}-${day}`;
  const seen = new Map<string, FeedEntry>();
  let upcomingRegisterIssue = false;
  let anchor: { target: URL; text: string } | undefined;
  const rewriter = new HTMLRewriter()
    .on('nav, footer, script, style, aside, [hidden], [aria-hidden=true]', { element(element) { element.remove(); } })
    .on('a[href]', {
      element(element) {
        const raw = element.getAttribute('href');
        anchor = undefined;
        if (!raw || raw.startsWith('#')) return;
        try {
          const target = officialIndexLink(raw, indexUrl);
          if (!target || target.origin !== source.origin && adapter !== 'dese-finance') return;
          anchor = { target, text: '' };
          const current = anchor;
          element.onEndTag(() => {
            const label = current.text.normalize('NFKC').replace(/\s+/g, ' ').trim();
            const metadata = label.length >= 3 ? match(current.target, label, today, indexUrl) : undefined;
            if (adapter === 'sos-register' && metadata?.publishedAt && metadata.publishedAt.slice(0, 10) > today) {
              upcomingRegisterIssue = true;
            } else if (metadata && seen.size < 250) {
              seen.set(current.target.href, {
                canonicalUrl: current.target.href, ...metadata, title: metadata.title.slice(0, 240),
              });
            }
            if (anchor === current) anchor = undefined;
          });
        } catch {
          // Ignore non-URL anchors.
        }
      },
      text(chunk) { if (anchor && anchor.text.length < 500) anchor.text += chunk.text; },
    });
  await rewriter.transform(new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })).arrayBuffer();
  if (!seen.size && !upcomingRegisterIssue) throw new SourceDenied('The official index needs manual review or an updated adapter.');
  return [...seen.values()];
}
