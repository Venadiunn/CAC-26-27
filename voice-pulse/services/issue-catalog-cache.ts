import type { IssueGuide } from '../types/index.ts';
import type { IssueRecord } from './issues.ts';

export type Catalog = {
  records: IssueRecord[];
  source: 'published' | 'cached' | 'bundled';
  loading: boolean;
  downloadedAt: string | null;
};

function parseCatalog(data: unknown): IssueRecord[] {
  const guides = (data as { issues?: IssueGuide[] } | null)?.issues;
  if (!Array.isArray(guides) || guides.some((guide) => !guide?.id || !guide.title || !guide.category
    || typeof guide.summary !== 'string' || !['awaiting-review', 'has-reviewed-claims'].includes(guide.verificationStatus)
    || ![guide.subtopics, guide.keywords, guide.governmentLevels, guide.affectedGroups, guide.policyQuestions,
      guide.sources, guide.relatedIssues, guide.claims].every(Array.isArray))) {
    throw new Error('The issue catalog response was incomplete.');
  }
  return guides.map((guide) => ({ ...guide, lastVerified: guide.lastVerifiedAt ?? '' }));
}

type Options = {
  bundled: Catalog;
  read: () => Promise<string | null>;
  write: (value: string) => Promise<unknown>;
  request: () => Promise<unknown>;
  update: (catalog: Catalog) => void;
  now?: () => number;
};

/** Shared by the live hook and outage tests. Cache only approved API responses. */
export async function refreshIssueCatalog(initial: Catalog, options: Options): Promise<void> {
  let current = initial;
  const now = options.now ?? Date.now;
  const update = (catalog: Catalog) => { current = catalog; options.update(catalog); };
  if (initial.loading) {
    const raw = await options.read().catch(() => null);
    if (raw) {
      try {
        const stored = JSON.parse(raw);
        const versioned = stored?.version === 2;
        const downloadedAt = versioned && typeof stored.downloadedAt === 'string'
          && Number.isFinite(Date.parse(stored.downloadedAt)) && Date.parse(stored.downloadedAt) <= now()
          ? stored.downloadedAt : null;
        update({ records: parseCatalog(versioned ? stored.data : stored), source: 'cached', loading: true, downloadedAt });
      } catch {
        // Ignore incompatible storage; a live response can repopulate it.
      }
    }
  }
  try {
    const data = await options.request();
    const catalog: Catalog = { records: parseCatalog(data), source: 'published', loading: false,
      downloadedAt: new Date(now()).toISOString() };
    update(catalog);
    await options.write(JSON.stringify({ version: 2, downloadedAt: catalog.downloadedAt, data })).catch(() => undefined);
  } catch (error) {
    const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined;
    if (status === 401 || status === 403 || status === 404) {
      update(options.bundled);
    } else {
      update({ ...current, source: current.source === 'published' ? 'cached' : current.source, loading: false });
    }
  }
}
