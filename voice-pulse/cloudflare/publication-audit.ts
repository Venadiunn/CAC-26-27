import { json, methodNotAllowed } from '../server/web-api.ts';
import { loadPublicationPayload, type PublicationJob } from './content-publication.ts';

type Projected = { item_id: string; revision: number; payload_json: string | null; released_at: string };
type Expected = PublicationJob & { dead_lettered_at: string | null; editorial_hash: string | null };
const pageSize = 10;

async function watermark(db: D1Database): Promise<number> {
  const row = await db.prepare('SELECT coalesce(max(revision), 0) AS revision FROM content_publication_jobs')
    .first<{ revision: number }>();
  return row?.revision ?? 0;
}

export async function auditPublication(request: Request, editorial: D1Database, publicDb: D1Database): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed('GET');
  const params = new URL(request.url).searchParams;
  const kind = params.get('kind');
  const after = params.get('after') ?? '';
  const expectedWatermark = params.get('watermark');
  if ((kind !== 'news' && kind !== 'issue') || !/^[a-z0-9-]{0,120}$/.test(after)
    || (after && expectedWatermark === null)
    || (expectedWatermark !== null && !/^\d{1,15}$/.test(expectedWatermark))) {
    return json({ error: 'Select news or issue. Use the returned cursor and watermark for later pages.' }, 400);
  }
  const revision = await watermark(editorial);
  const changed = () => json({ error: 'Editorial content changed during the audit. Start again.' }, 409);
  if (expectedWatermark !== null && Number(expectedWatermark) !== revision) return changed();
  const orphanedEditorial = !after && (kind === 'news'
    ? editorial.prepare(`SELECT count(*) AS total FROM news_articles a WHERE a.published_hash IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM content_publication_jobs j WHERE j.kind = 'news' AND j.item_id = a.id)`)
    : editorial.prepare(`SELECT count(*) AS total FROM issue_baselines a
      WHERE NOT EXISTS (SELECT 1 FROM content_publication_jobs j WHERE j.kind = 'issue' AND j.item_id = a.issue_id)`));
  const [jobs, projection, missingJobs] = await Promise.all([
    editorial.prepare(`
      SELECT job.kind, job.item_id, job.revision, job.version_hash, job.created_at, job.dead_lettered_at,
        CASE WHEN job.kind = 'news' THEN (
          SELECT a.published_hash FROM news_articles a WHERE a.id = job.item_id
        ) ELSE job.version_hash END AS editorial_hash
      FROM content_publication_jobs job
      WHERE job.kind = ? AND job.item_id > ? AND job.revision = (
        SELECT max(history.revision) FROM content_publication_jobs history
        WHERE history.kind = job.kind AND history.item_id = job.item_id
      )
      ORDER BY job.item_id LIMIT ?
    `).bind(kind, after, pageSize + 1).all<Expected>(),
    publicDb.prepare(`
      SELECT item_id, revision, payload_json, released_at FROM approved_content
      WHERE kind = ? AND item_id > ? ORDER BY item_id LIMIT ?
    `).bind(kind, after, pageSize + 1).all<Projected>(),
    orphanedEditorial ? orphanedEditorial.first<{ total: number }>() : null,
  ]);
  const byId = new Map(jobs.results.map((job) => [job.item_id, job]));
  const publicById = new Map(projection.results.map((row) => [row.item_id, row]));
  const ids = [...new Set([...byId.keys(), ...publicById.keys()])].sort();
  const page = ids.slice(0, pageSize);
  const findings = [];
  for (const id of page) {
    const job = byId.get(id);
    const projected = publicById.get(id);
    if (!job) {
      findings.push({ id, status: 'untracked-public-content' });
      continue;
    }
    if (job.editorial_hash !== job.version_hash) {
      findings.push({ id, status: 'editorial-approval-mismatch' });
      continue;
    }
    const expected = await loadPublicationPayload(editorial, job);
    if (job.version_hash !== null && !expected) {
      findings.push({ id, status: 'missing-approved-version' });
    } else if (projected?.revision !== job.revision) {
      findings.push({ id, status: job.dead_lettered_at ? 'publication-failed' : 'publication-out-of-sync' });
    } else if (projected.released_at !== job.created_at
      || projected.payload_json !== (expected === null ? null : JSON.stringify(expected))) {
      findings.push({ id, status: 'public-payload-mismatch' });
    }
  }
  if (await watermark(editorial) !== revision) return changed();
  return json({ kind, checked: page.length, findings, missingPublicationJobs: missingJobs?.total ?? null,
    watermark: revision, next: ids.length > pageSize ? page.at(-1) : null });
}
