import { DurableObject } from 'cloudflare:workers';
import { json } from '../server/web-api.ts';
import { nextUsage, type DailyUsage } from './quota-policy.ts';

export class ModelQuota extends DurableObject {
  async fetch(request: Request): Promise<Response> {
    const actor = request.headers.get('X-Voice-Actor');
    if (request.method !== 'POST' || !actor) return json({ allowed: false }, 400);
    const day = new Date().toISOString().slice(0, 10);
    const allowed = await this.ctx.storage.transaction(async (transaction) => {
      const usage = nextUsage(await transaction.get<DailyUsage>('usage'), day, actor);
      if (!usage) return false;
      await transaction.put('usage', usage);
      return true;
    });
    return json({ allowed }, allowed ? 200 : 429);
  }
}

export async function reserveModelCall(binding: DurableObjectNamespace, actor: string): Promise<boolean> {
  const response = await binding.getByName('model-quota').fetch('https://quota.internal/reserve', {
    method: 'POST',
    headers: { 'X-Voice-Actor': actor },
  });
  if (response.status === 429) return false;
  if (!response.ok) throw new Error('Model quota is unavailable.');
  return true;
}
