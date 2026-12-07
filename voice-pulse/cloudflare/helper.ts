import { isSameOrigin } from './access.ts';
import { getAccountIdentity } from './account-auth.ts';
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
  NEWS_APP: Fetcher;
  REPORTS_DB: D1Database;
  CF_ACCESS_TEAM_ORIGIN: string;
  CF_ACCESS_AUD: string;
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === '/review' || path.startsWith('/review/') || path.startsWith('/api/review')) {
      return json({ error: 'Not found.' }, 404);
    }
    if (path === '/api/ai' || path === '/api/ai/report' || path === '/api/ai/usage') {
      if (!isSameOrigin(request)) return json({ error: 'Use Civic Helper from this site.' }, 403);
      let identity;
      try { identity = await getAccountIdentity(request); }
      catch (error) {
        // Log only the exception category, never the token, user record or prompt.
        console.warn('Account verification unavailable', error instanceof Error ? error.name : 'Unknown');
        return json({ error: 'Account verification is temporarily unavailable. Please try again.' }, 503);
      }
      if (!identity) return json({ error: 'Sign in or create a VOICE Pulse account to use AI.', code: 'AUTH_REQUIRED' }, 401);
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
    // Browsing uses the public catalogue; AI context remains on the reviewed service.
    if (path === '/api/news' || path.startsWith('/api/news/')) {
      if (request.method !== 'GET') {
        return new Response(JSON.stringify({ error: 'Method not allowed.' }), {
          status: 405, headers: { 'Content-Type': 'application/json', Allow: 'GET' },
        });
      }
      try {
        const url = new URL(request.url);
        return await env.NEWS_APP.fetch(new Request(`https://public-news.internal${path}${url.search}`, {
          headers: { Accept: 'application/json' },
        }));
      } catch {
        return json({ error: 'The news feed is temporarily unavailable. Please try again.' }, 503);
      }
    }
    if (path === '/api/health') return json({ reviewer: false });
    if (path === '/api/issues' || path.startsWith('/api/issues/')) {
      if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
      const url = new URL(request.url);
      return env.PUBLIC_APP.fetch(new Request(`https://approved.internal${path}${url.search}`));
    }
    if (path.startsWith('/api/')) return json({ error: 'Not found.' }, 404);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
