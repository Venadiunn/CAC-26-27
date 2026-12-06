import { getApprovedNewsVersion } from './news.ts';
import { getIssueRelease } from './issue-review.ts';

type Publication = {
  kind: 'news' | 'issue';
  itemId: string;
  revision: number;
  releasedAt: string;
  payload: object | null;
};

export type PublicationJob = {
  kind: Publication['kind'];
  item_id: string;
  revision: number;
  version_hash: string | null;
  created_at: string;
};

export const publicationCron = '*/2 * * * *';

export function loadPublicationPayload(db: D1Database, job: PublicationJob): Promise<object | null> {
  if (job.version_hash === null) return Promise.resolve(null);
  return job.kind === 'news' ? getApprovedNewsVersion(db, job.item_id, job.version_hash)
    : getIssueRelease(db, job.item_id, job.version_hash);
}

export async function projectApprovedContent(db: D1Database, publication: Publication): Promise<boolean> {
  const { kind, itemId, revision, releasedAt, payload } = publication;
  const result = await db.prepare(
    'INSERT INTO approved_content (kind, item_id, revision, payload_json, released_at) VALUES (?, ?, ?, ?, ?) ' +
    'ON CONFLICT (kind, item_id) DO UPDATE SET revision = excluded.revision, payload_json = excluded.payload_json, ' +
    'released_at = excluded.released_at WHERE excluded.revision > approved_content.revision',
  ).bind(kind, itemId, revision, payload === null ? null : JSON.stringify(payload), releasedAt).run();
  return result.meta.changes === 1;
}

export async function publishContent(editorial: D1Database, publicDb: D1Database) {
  const pending = await editorial.prepare(`
    SELECT job.kind, job.revision, job.item_id, job.version_hash, job.created_at
    FROM content_publication_jobs job
    WHERE job.projected_at IS NULL AND job.dead_lettered_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM content_publication_jobs newer
      WHERE newer.kind = job.kind AND newer.item_id = job.item_id AND newer.revision > job.revision
    )
    ORDER BY job.revision LIMIT 10
  `).all<PublicationJob>();

  let applied = 0;
  let failed = 0;
  for (const job of pending.results) {
    try {
      const payload = await loadPublicationPayload(editorial, job);
      if (job.version_hash !== null && !payload) throw new Error('Approved publication version is missing.');
      if (await projectApprovedContent(publicDb, {
        kind: job.kind, itemId: job.item_id, revision: job.revision, releasedAt: job.created_at, payload,
      })) applied += 1;
      // If acknowledgement fails, the projection safely rejects a repeated revision.
      await editorial.prepare(`
        UPDATE content_publication_jobs SET projected_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE kind = ? AND item_id = ? AND revision <= ? AND projected_at IS NULL
      `).bind(job.kind, job.item_id, job.revision).run();
    } catch {
      failed += 1;
      await editorial.prepare(`
        UPDATE content_publication_jobs
        SET failed_attempts = failed_attempts + 1, dead_lettered_at = CASE
          WHEN failed_attempts >= 3 THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') END
        WHERE revision = ? AND projected_at IS NULL AND dead_lettered_at IS NULL
      `).bind(job.revision).run();
    }
  }
  return { selected: pending.results.length, applied, failed };
}
