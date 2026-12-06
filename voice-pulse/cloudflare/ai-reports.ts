import { json, methodNotAllowed } from '../server/web-api.ts';
import { requestObject } from './news-review.ts';
import { isAiEvidenceDiagnostic, isAiFailureCode } from '../lib/ai-errors.ts';

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

/** Record fixed diagnostic fields only; never persist prompts, answers or exception text. */
export async function recordAiFailure(response: Response, db: D1Database): Promise<Response> {
  if (response.status < 500) return response;
  const data = await response.clone().json<Record<string, unknown>>().catch(() => null);
  if (!data || !isAiFailureCode(data.code) || typeof data.requestId !== 'string' || !uuid.test(data.requestId)) return response;
  const stage = ['request', 'context', 'provider', 'validation'].includes(String(data.stage)) ? String(data.stage) : 'request';
  const features = ['summarize_article', 'explain_issue', 'ask_companion', 'ask_civic_helper', 'generate_advocacy_draft'];
  const feature = features.includes(String(data.feature)) ? String(data.feature) : 'unknown';
  const elapsed = typeof data.elapsedMs === 'number' && Number.isFinite(data.elapsedMs)
    ? Math.min(300_000, Math.max(0, Math.round(data.elapsedMs))) : 0;
  let autoReport = 'unavailable';
  try {
    const legacy = () => db.prepare(`INSERT OR IGNORE INTO ai_failures
      (request_id, code, stage, feature, http_status, elapsed_ms) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(data.requestId, data.code, stage, feature, response.status, elapsed).run();
    if (data.code === 'AI_EVIDENCE_INVALID' && isAiEvidenceDiagnostic(data.diagnostic)) {
      try {
        await db.prepare(`INSERT OR IGNORE INTO ai_failures
          (request_id, code, stage, feature, http_status, elapsed_ms, diagnostic) VALUES (?, ?, ?, ?, ?, ?, ?)`)
          .bind(data.requestId, data.code, stage, feature, response.status, elapsed, data.diagnostic).run();
      } catch {
        // Preserve basic reporting while a deployment is waiting for the additive migration.
        await legacy();
      }
    } else await legacy();
    autoReport = 'recorded';
    await db.prepare("DELETE FROM ai_failures WHERE created_at < datetime('now', '-30 days')").run().catch(() => undefined);
  } catch {
    // A diagnostic outage must never replace the original, actionable failure.
  }
  const headers = new Headers(response.headers);
  headers.delete('Content-Length');
  return Response.json({ ...data, autoReport }, { status: response.status, headers });
}

export async function recordAiReceipt(response: Response, db: D1Database, actor: string): Promise<void> {
  if (!response.ok) return;
  const { requestId } = await response.clone().json<{ requestId?: string }>();
  if (requestId && uuid.test(requestId)) {
    await db.prepare('INSERT OR IGNORE INTO ai_response_receipts (id, actor) VALUES (?, ?)')
      .bind(requestId, actor).run();
  }
}

export async function reportAiResponse(request: Request, db: D1Database, actor: string): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed('POST');
  const data = await requestObject(request);
  if (typeof data?.requestId !== 'string' || !uuid.test(data.requestId) || typeof data.reason !== 'string'
    || !['incorrect', 'unsafe', 'other'].includes(data.reason)) {
    return json({ error: 'Choose a report reason for a recent AI response.' }, 400);
  }
  const receipt = await db.prepare(`
    SELECT 1 FROM ai_response_receipts WHERE id = ? AND actor = ?
      AND julianday(created_at) >= julianday('now', '-7 days')
  `).bind(data.requestId, actor).first();
  if (!receipt) return json({ error: 'This response can no longer be reported.' }, 404);
  await db.prepare('INSERT OR IGNORE INTO ai_reports (request_id, reason) VALUES (?, ?)')
    .bind(data.requestId, data.reason).run();
  return json({ ok: true }, 202);
}
