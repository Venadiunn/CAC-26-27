import { DurableObject } from 'cloudflare:workers';
import { AiError } from '../server/ai.ts';
import { json } from '../server/web-api.ts';
import { nextUsage, notifyNeurons, quotaFailure, settledUsage, type DailyUsage } from './quota-policy.ts';

export class ModelQuota extends DurableObject {
  async fetch(request: Request): Promise<Response> {
    const day = new Date().toISOString().slice(0, 10);
    const path = new URL(request.url).pathname;
    if (request.method === 'GET' && path === '/usage') {
      const usage = await this.ctx.storage.get<DailyUsage>('usage');
      const current = usage?.day === day ? usage : undefined;
      const actor = request.headers.get('X-Voice-Actor') ?? '';
      return json({ day, calls: current?.total ?? 0, reservedNeurons: current?.reservedNeurons ?? 0,
        testerCalls: current?.actors[actor] ?? 0, testerLimit: 50, computeLimit: 8000,
        settledCalls: Object.values(current?.reservations ?? {}).filter((item) => item.settled).length,
        resetAt: new Date(Date.parse(day) + 86_400_000).toISOString() });
    }
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    if (path === '/settle') {
      const body = await request.json<{ reservationId: string; neurons: number }>();
      if (typeof body.reservationId !== 'string' || !Number.isFinite(body.neurons) || body.neurons < 0 || body.neurons > 1_000_000) return json({ error: 'Invalid settlement.' }, 400);
      await this.ctx.storage.transaction(async (tx) => {
        const usage = await tx.get<DailyUsage>('usage');
        const settled = settledUsage(usage, day, body.reservationId, body.neurons);
        if (settled) await tx.put('usage', settled);
      });
      return json({ ok: true });
    }
    if (path !== '/reserve') return json({ error: 'Route not found.' }, 404);
    const actor = request.headers.get('X-Voice-Actor') ?? '';
    const neurons = Number(request.headers.get('X-Voice-Neurons'));
    if ((actor !== 'ingestion' && !/^[a-f0-9]{64}$/.test(actor)) || !Number.isSafeInteger(neurons) || neurons <= 0) return json({ allowed: false }, 400);
    const result = await this.ctx.storage.transaction(async (tx) => {
      const previous = await tx.get<DailyUsage>('usage');
      const failure = quotaFailure(previous, day, actor, neurons, Date.now());
      if (failure) return { allowed: false, ...failure };
      const usage = nextUsage(previous, day, actor, neurons, Date.now());
      if (!usage) return { allowed: false, reason: 'shared_compute_limit', error: 'Shared daily AI compute budget exhausted.', resetAt: new Date(Date.parse(day) + 86_400_000).toISOString() };
      const reservationId = crypto.randomUUID();
      usage.reservations = { ...usage.reservations, [reservationId]: { estimate: neurons, settled: false } };
      await tx.put('usage', usage);
      return { allowed: true, reservationId, alert: (usage.reservedNeurons ?? 0) >= notifyNeurons && (previous?.day === day ? previous.reservedNeurons ?? 0 : 0) < notifyNeurons };
    });
    if ('alert' in result && result.alert) console.warn('VOICE Pulse reached 70% of its daily AI compute allowance.');
    return json(result, result.allowed ? 200 : 429);
  }
}

export async function reserveModelUsage(binding: DurableObjectNamespace, actor: string, neurons: number): Promise<string> {
  const response = await binding.getByName('model-quota').fetch('https://quota.internal/reserve', {
    method: 'POST', headers: { 'X-Voice-Actor': actor, 'X-Voice-Neurons': String(neurons) },
  });
  const data = await response.json<{ reservationId?: string; reason?: string; error?: string; resetAt?: string }>();
  if (response.status === 429) throw new AiError(429, data.error ?? 'AI allowance reached.', data.reason && data.resetAt ? { reason: data.reason, resetAt: data.resetAt } : undefined);
  if (!response.ok || !data.reservationId) throw new AiError(503, 'Model quota is unavailable.');
  return data.reservationId;
}

export async function settleModelUsage(binding: DurableObjectNamespace, reservationId: string, result: unknown): Promise<void> {
  const usage = (result as { usage?: { neurons?: number; prompt_tokens?: number; completion_tokens?: number } } | null)?.usage;
  let neurons = usage?.neurons;
  if (neurons === undefined && Number.isSafeInteger(usage?.prompt_tokens) && Number.isSafeInteger(usage?.completion_tokens)
    && usage!.prompt_tokens! >= 0 && usage!.completion_tokens! >= 0) {
    neurons = (usage!.prompt_tokens! * 31_818 + usage!.completion_tokens! * 68_182) / 1_000_000;
  }
  // Unknown usage, provider failures and timeouts retain their full reservation.
  if (typeof neurons !== 'number' || !Number.isFinite(neurons) || neurons < 0 || neurons > 1_000_000) return;
  const response = await binding.getByName('model-quota').fetch('https://quota.internal/settle', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reservationId, neurons }),
  });
  if (!response.ok) throw new Error('Usage reconciliation unavailable.');
}

export async function reserveModelCall(binding: DurableObjectNamespace, actor: string, neurons = 500): Promise<boolean> {
  try { await reserveModelUsage(binding, actor, neurons); return true; }
  catch (error) { if (error instanceof AiError && error.status === 429) return false; throw error; }
}
