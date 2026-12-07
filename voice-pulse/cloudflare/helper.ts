import { getIdentity, isSameOrigin } from './access.ts';
import { generateModel } from './inference.ts';
import { handleAi } from '../server/ai.ts';
import { json } from '../server/web-api.ts';
import { recordAiFailure, recordAiReceipt, reportAiResponse } from './ai-reports.ts';
import { aiFailureMessages } from '../lib/ai-errors.ts';
import { approvedAiContext } from './helper-context.ts';
export { ModelQuota } from './quota.ts';

type Env = {
  AI: Ai;
  AI_QUOTA: DurableObjectNamespace;
  ASSETS: Fetcher;
  PUBLIC_APP: Fetcher;
  REPORTS_DB: D1Database;
  CF_ACCESS_TEAM_ORIGIN: string;
  CF_ACCESS_AUD: string;
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const identity = await getIdentity(request, env);
    if (!identity) return json({ error: 'Sign in to the VOICE Pulse pilot.' }, 401);
    const path = new URL(request.url).pathname;
    if (path === '/api/ai' || path === '/api/ai/report' || path === '/api/ai/usage') {
      if (!isSameOrigin(request)) return json({ error: 'Use Civic Helper from this site.' }, 403);
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity.subject));
      const actor = [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
      try {
        if (path === '/api/ai/usage') {
          if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
          return env.AI_QUOTA.getByName('model-quota').fetch('https://quota.internal/usage', { headers: { 'X-Voice-Actor': actor } });
        }
        if (path === '/api/ai/report') return await reportAiResponse(request, env.REPORTS_DB, actor);
        const response = await handleAi(request, {
          mode: 'pilot', actor,
          ...approvedAiContext(env.PUBLIC_APP),
          generate: (messages, subject, options) => generateModel(env, messages, subject, options),
        });
        await recordAiReceipt(response, env.REPORTS_DB, actor).catch(() => undefined);
        return recordAiFailure(response, env.REPORTS_DB);
      } catch {
        const failure = json({ error: aiFailureMessages.AI_INTERNAL_ERROR, code: 'AI_INTERNAL_ERROR',
          requestId: crypto.randomUUID(), stage: 'request', feature: 'unknown', elapsedMs: 0 }, 503);
        return path === '/api/ai' ? recordAiFailure(failure, env.REPORTS_DB) : failure;
      }
    }
    if (path.startsWith('/api/')) return env.PUBLIC_APP.fetch(request);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
