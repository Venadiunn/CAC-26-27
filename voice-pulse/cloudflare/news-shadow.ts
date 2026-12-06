import { json, methodNotAllowed } from '../server/web-api.ts';

const dayMs = 86_400_000;
const toIso = (value: string) => {
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString() === value ? ms : Number.NaN;
};

export function shadowExportRange(request: Request) {
  const { searchParams } = new URL(request.url);
  const from = searchParams.get('from') ?? '';
  const until = searchParams.get('until') ?? '';
  const start = toIso(from), end = toIso(until);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > 31 * dayMs || end > Date.now()) {
    return null;
  }
  return { from, until };
}

export async function handleNewsShadowExport(request: Request, db: D1Database): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed('GET');
  const range = shadowExportRange(request);
  if (!range) return json({ error: 'Choose a past UTC range of up to 31 days with full ISO timestamps.' }, 400);
  const { from, until } = range;
  const rows = await db.prepare(`
    SELECT a.canonical_url AS url, q.version_hash AS versionHash, v.title, v.published_at AS publishedAt,
      q.queued_at AS queuedAt, v.intake_kind AS intakeKind, v.approved_at AS approvedAt, v.rejected_at AS rejectedAt
    FROM news_queue_observations q
    JOIN news_versions v ON v.article_id = q.article_id AND v.content_hash = q.version_hash
    JOIN news_articles a ON a.id = q.article_id
    WHERE q.queued_at >= ? AND q.queued_at < ?
    ORDER BY q.queued_at, q.article_id, q.version_hash LIMIT 501
  `).bind(from, until).all();
  if (rows.results.length > 500) return json({ error: 'Use smaller non-overlapping time ranges to export all candidates.' }, 413);
  return json({ from, until, exportedAt: new Date().toISOString(), candidates: rows.results });
}
