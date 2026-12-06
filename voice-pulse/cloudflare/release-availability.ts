import { probeCivicRelease } from '../server/civic-probe.mjs';
import { json, methodNotAllowed } from '../server/web-api.ts';
import { shadowExportRange } from './news-shadow.ts';

export const availabilityCron = '*/15 * * * *';
const interval = 15 * 60_000;
export type AvailabilityEnv = {
  DB: D1Database;
  RELEASE_PROBE_ORIGIN?: string;
  RELEASE_PROBE_STORY_ID?: string;
  RELEASE_PROBE_ISSUE_ID?: string;
};

function config(env: AvailabilityEnv) {
  return { origin: env.RELEASE_PROBE_ORIGIN, storyId: env.RELEASE_PROBE_STORY_ID, issueId: env.RELEASE_PROBE_ISSUE_ID };
}

export async function collectAvailability(env: AvailabilityEnv, scheduledTime: number, trigger: 'scheduled' | 'manual', fetcher = fetch) {
  if (!env.RELEASE_PROBE_ORIGIN) return { recorded: false, reason: 'disabled' };
  const slot = Math.floor(scheduledTime / interval) * interval;
  const now = Date.now();
  if (!Number.isFinite(slot) || now < slot || now >= slot + interval) return { recorded: false, reason: 'outside-slot' };
  const slotStart = new Date(slot).toISOString();
  const startedAt = new Date(now).toISOString();
  const { meta } = await env.DB.prepare(`
    INSERT OR IGNORE INTO release_availability (origin, slot_start, trigger_kind, started_at)
    VALUES (?, ?, ?, ?)
  `).bind(env.RELEASE_PROBE_ORIGIN, slotStart, trigger, startedAt).run();
  if (!meta.changes) return { recorded: false, reason: 'already-recorded' };
  // A crashed collector leaves an incomplete row. Never replace its failure with a retry success.
  const observation = await probeCivicRelease(config(env), fetcher);
  await env.DB.prepare(`
    UPDATE release_availability SET finished_at = ?, results_json = ?
    WHERE origin = ? AND slot_start = ? AND trigger_kind = ? AND results_json IS NULL
  `).bind(new Date().toISOString(), JSON.stringify(observation.results), env.RELEASE_PROBE_ORIGIN, slotStart, trigger).run();
  return { recorded: true, trigger, ...observation };
}

export async function handleAvailability(request: Request, env: AvailabilityEnv): Promise<Response> {
  if (request.method === 'POST') {
    if (!env.RELEASE_PROBE_ORIGIN) return json({ error: 'Release probes are not configured.' }, 503);
    return json(await collectAvailability(env, Date.now(), 'manual'));
  }
  if (request.method !== 'GET') return methodNotAllowed('GET, POST');
  const range = shadowExportRange(request);
  if (!range) return json({ error: 'Choose a past UTC range of up to 31 days.' }, 400);
  const rows = await env.DB.prepare(`
    SELECT origin, slot_start, started_at, results_json FROM release_availability
    WHERE trigger_kind = 'scheduled' AND origin = ? AND slot_start >= ? AND slot_start < ?
    ORDER BY slot_start LIMIT 3001
  `).bind(env.RELEASE_PROBE_ORIGIN ?? '', range.from, range.until).all<{
    origin: string; slot_start: string; started_at: string; results_json: string | null;
  }>();
  if (rows.results.length > 3000) return json({ error: 'Use a shorter export window.' }, 413);
  const lines = rows.results.map((row) => JSON.stringify({ origin: row.origin, scheduledAt: row.slot_start,
    startedAt: row.started_at, results: row.results_json ? JSON.parse(row.results_json) : [] }));
  return new Response(lines.join('\n') + (lines.length ? '\n' : ''), {
    headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
