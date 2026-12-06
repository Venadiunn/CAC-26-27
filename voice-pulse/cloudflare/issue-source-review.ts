import { json, methodNotAllowed } from '../server/web-api.ts';
import type { IssueSourceChange } from '../types/index.ts';
import { requestObject } from './news-review.ts';
import { shadowExportRange } from './news-shadow.ts';

export async function exportIssueSourceChanges(request: Request, db: D1Database): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed('GET');
  const range = shadowExportRange(request);
  if (!range) return json({ error: 'Choose a past UTC range of up to 31 days with full ISO timestamps.' }, 400);
  const rows = await db.prepare(`
    SELECT c.id, w.id AS watchId, w.issue_id AS issueId, w.source_url AS sourceUrl,
      c.change_kind AS kind, c.before_fingerprint AS previousVersion, c.after_fingerprint AS version,
      c.detected_at AS queuedAt, c.resolution, c.resolved_at AS resolvedAt
    FROM issue_source_changes c JOIN issue_source_watches w ON w.id = c.watch_id
    WHERE c.detected_at >= ? AND c.detected_at < ?
    ORDER BY c.detected_at, c.id LIMIT 501
  `).bind(range.from, range.until).all();
  if (rows.results.length > 500) return json({ error: 'Use smaller non-overlapping time ranges to export all changes.' }, 413);
  return json({ ...range, exportedAt: new Date().toISOString(), changes: rows.results });
}

export async function handleIssueSourceReview(request: Request, db: D1Database, actor: string): Promise<Response> {
  if (request.method === 'GET') {
    const [changes, watches, manual] = await Promise.all([
      db.prepare(`
        SELECT c.id, w.issue_id AS issueId, json_extract(i.payload_json, '$.title') AS issueTitle,
          w.source_url AS sourceUrl, c.change_kind AS kind, c.detected_at AS detectedAt
        FROM issue_source_changes c
        JOIN issue_source_watches w ON w.id = c.watch_id
        JOIN issue_baselines i ON i.issue_id = w.issue_id
        WHERE c.resolution IS NULL ORDER BY c.detected_at, c.id LIMIT 50
      `).all<IssueSourceChange>(),
      db.prepare(`
        SELECT count(*) AS registered, count(*) FILTER (WHERE enabled = 1) AS enabled,
          count(*) FILTER (WHERE enabled = 1 AND last_status = 'manual') AS manual
        FROM issue_source_watches
      `).first(),
      db.prepare(`
        SELECT w.id, w.source_url AS sourceUrl, json_extract(i.payload_json, '$.title') AS issueTitle,
          w.last_checked_at AS checkedAt
        FROM issue_source_watches w JOIN issue_baselines i ON i.issue_id = w.issue_id
        WHERE w.enabled = 1 AND w.last_status = 'manual' ORDER BY w.last_checked_at, w.id LIMIT 25
      `).all<{ id: string; sourceUrl: string; issueTitle: string; checkedAt: string }>(),
    ]);
    return json({ changes: changes.results, watches, manual: manual.results });
  }
  if (request.method !== 'POST') return methodNotAllowed('GET, POST');
  const data = await requestObject(request);
  if (!data || typeof data.id !== 'number' || !Number.isSafeInteger(data.id) || data.id <= 0
    || (data.resolution !== 'claim-reviewed' && data.resolution !== 'no-claim-change')) {
    return json({ error: 'Select a source change and its review outcome.' }, 400);
  }
  const updated = await db.prepare(`
    UPDATE issue_source_changes SET resolution = ?, resolved_by = ?, resolved_at = ?
    WHERE id = ? AND resolution IS NULL AND (? = 'no-claim-change' OR EXISTS (
      SELECT 1 FROM issue_claim_proposals p JOIN issue_source_watches w ON w.issue_id = p.issue_id
      WHERE w.id = issue_source_changes.watch_id AND p.decision = 'approved' AND p.decided_at >= issue_source_changes.detected_at
    ))
  `).bind(data.resolution, actor, new Date().toISOString(), data.id, data.resolution).run();
  return updated.meta.changes ? json({ resolved: true })
    : json({ error: 'This change is already reviewed or needs an approved claim decision for this guide.' }, 409);
}
