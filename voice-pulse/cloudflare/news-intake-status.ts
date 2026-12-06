export async function newsIntakeStatus(db: D1Database) {
  const rows = await db.prepare(`
    SELECT s.id AS sourceId, s.name, r.window_start AS windowStart, r.outcome, r.reason,
      r.finished_at AS finishedAt, r.lease_until AS leaseUntil, i.baseline_at AS baselineAt,
      json_array_length(i.baseline_json) AS baselineItems
    FROM news_sources s
    LEFT JOIN news_official_indexes i ON i.source_id = s.id
    LEFT JOIN news_feed_runs r ON r.source_id = s.id AND r.window_start = (
      SELECT max(latest.window_start) FROM news_feed_runs latest WHERE latest.source_id = s.id
    )
    WHERE s.enabled = 1 ORDER BY s.id LIMIT 30
  `).all();
  return rows.results;
}
