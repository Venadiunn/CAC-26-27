import { DurableObject } from 'cloudflare:workers';
import { DEFAULT_AI_MODEL, handleAi } from '../server/ai.ts';
import { handleWebApi, json, methodNotAllowed, notFound } from '../server/web-api.ts';
import { getIdentity, isSameOrigin } from './access.ts';
import { renderMarkdown, type BrowserBinding } from './news-browser.ts';
import { newsApi } from './news-api.ts';
import { runDiscovery, scheduleDiscovery } from './news-discovery.ts';
import { handleNewsReview, requestObject } from './news-review.ts';
import { readText, verifiedEvidence } from './news-source.ts';
import { consumeNews, contentHash, getIssueNews, scheduleNews,
  type NewsEnv, type NewsJob } from './news.ts';
import { ModelQuota, reserveModelCall } from './quota.ts';

export { ModelQuota };

type Env = {
  ASSETS: Fetcher;
  DB: D1Database;
  NEWS_QUEUE: Queue<NewsJob>;
  EXTRACTOR?: DurableObjectNamespace;
  AI_QUOTA?: DurableObjectNamespace;
  BROWSER?: BrowserBinding;
  CF_ACCOUNT_ID?: string;
  CF_ACCESS_TEAM_ORIGIN?: string;
  CF_ACCESS_AUD?: string;
  REVIEWER_EMAILS?: string;
  WORKERS_AI_API_TOKEN?: string;
  AI_MODEL?: string;
  EXTRACTOR_REVISION?: string;
  EXTRACTION_PROMPT_JSON?: string;
  LIVE_AI_ENABLED?: string;
  NEWS_EXTRACTION_ENABLED?: string;
  NEWS_INGESTION_ENABLED?: string;
  NEWS_DISCOVERY_ENABLED?: string;
  BRAVE_SEARCH_API_KEY?: string;
};

export class NewsExtractorContainer extends DurableObject<Env> {
  private starting?: Promise<void>;

  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/extract') return notFound();
    const container = this.ctx.container;
    if (!container) return json({ error: 'The extractor is unavailable.' }, 503);
    this.starting ??= this.ready(container).finally(() => { this.starting = undefined; });
    await this.starting;
    const forwarded = new Request('http://container/extract', request);
    forwarded.headers.delete('Host');
    return container.getTcpPort(8080).fetch(forwarded);
  }

  private async ready(container: Container): Promise<void> {
    if (!container.running) {
      container.start({
        image: container.images.base,
        instance: 'basic',
        enableInternet: true,
        env: {
          CF_ACCOUNT_ID: this.env.CF_ACCOUNT_ID ?? '',
          WORKERS_AI_API_TOKEN: this.env.WORKERS_AI_API_TOKEN ?? '',
          AI_MODEL: this.env.AI_MODEL ?? DEFAULT_AI_MODEL,
          EXTRACTION_PROMPT_JSON: this.env.EXTRACTION_PROMPT_JSON ?? 'false',
        },
      });
      this.ctx.waitUntil(container.monitor().catch(() => console.warn('The civic news extractor stopped unexpectedly.')));
    }
    await container.setInactivityTimeout(30_000);
    const port = container.getTcpPort(8080);
    const deadline = Date.now() + 25_000;
    while (Date.now() < deadline) {
      try {
        const health = await port.fetch('http://container/health', { signal: AbortSignal.timeout(1_000) });
        await health.body?.cancel();
        if (health.ok) return;
      } catch {
        // The port is unavailable while the container initializes.
      }
      await scheduler.wait(300);
    }
    throw new Error('The civic news extractor did not become ready.');
  }
}

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
function configured(env: Env): boolean {
  return Boolean(env.AI_QUOTA && env.WORKERS_AI_API_TOKEN && /^[a-f0-9]{32}$/.test(env.CF_ACCOUNT_ID ?? ''));
}

async function extract(text: string, env: Env): Promise<unknown> {
  if (!configured(env) || !env.EXTRACTOR || !env.AI_QUOTA || !await reserveModelCall(env.AI_QUOTA, 'ingestion')) {
    throw new Error('Civic news extraction is unavailable or at its daily limit.');
  }
  const container = env.EXTRACTOR.getByName(`news-extractor-${env.EXTRACTOR_REVISION ?? '1'}`);
  const response = await container.fetch('http://extractor.internal/extract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(55_000),
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    throw new Error('The extractor did not return grounded evidence.');
  }
  const payload = JSON.parse(await readText(response, 24_000)) as { evidence?: unknown };
  return payload.evidence;
}

function ingestion(env: Env): NewsEnv {
  const { BROWSER: browser, BRAVE_SEARCH_API_KEY: searchKey } = env;
  const options: NewsEnv = {
    DB: env.DB,
    NEWS_QUEUE: env.NEWS_QUEUE,
    extract: env.NEWS_EXTRACTION_ENABLED === 'true' && env.EXTRACTOR && configured(env) ? (text) => extract(text, env) : undefined,
    renderMarkdown: browser ? (url, source) => renderMarkdown(browser, url, source) : undefined,
  };
  if (searchKey && env.NEWS_DISCOVERY_ENABLED === 'true') {
    options.discover = (job) => runDiscovery({ ...options, searchKey }, job);
  }
  return options;
}

async function review(request: Request, env: Env, actor: string): Promise<Response> {
  const path = new URL(request.url).pathname;
  const options = ingestion(env);
  if (path === '/api/review/poll') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    return json({ scheduled: await scheduleNews(options) }, 202);
  }
  if (path === '/api/review/search') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    if (!options.discover) return json({ error: 'Automated search is disabled.' }, 503);
    return json({ scheduled: await scheduleDiscovery(options, Date.now()) }, 202);
  }

  if (path === '/api/review/smoke') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    if (!env.EXTRACTOR || !configured(env)) return json({ error: 'The model is unavailable.' }, 503);
    const sample = 'The Example City Council will hold a public meeting on March 8 to discuss a park plan.';
    const evidence = verifiedEvidence(await extract(sample, env), sample);
    if (!evidence.length) return json({ error: 'The extraction check returned no exact evidence.' }, 502);
    const reply = await handleAi(new Request('https://pilot.internal/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'ask_civic_helper', question: 'How does a bill become law in Missouri?' }),
    }), aiOptions(env, actor));
    const result = await reply.json<{ grounding?: string }>();
    return json({ extractionPassed: true, aiPassed: reply.ok && result.grounding === 'interpretation' },
      reply.ok && result.grounding === 'interpretation' ? 200 : 502);
  }
  return handleNewsReview(request, options, actor, {
    searchEnabled: Boolean(options.discover),
    modelCheck: Boolean(env.EXTRACTOR && configured(env)),
  });
}

function aiOptions(env: Env, actor: string) {
  return {
    mode: 'pilot' as const,
    actor,
    token: env.WORKERS_AI_API_TOKEN,
    accountId: env.CF_ACCOUNT_ID,
    model: env.AI_MODEL,
    loadArticle: newsApi(env.DB).loadArticle,
    loadIssueEvidence: (id: string) => getIssueNews(env.DB, id),
    reserve: (id: string) => env.AI_QUOTA ? reserveModelCall(env.AI_QUOTA, id) : Promise.resolve(false),
  };
}

async function report(request: Request, env: Env, actor: string): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed('POST');
  const data = await requestObject(request);
  if (typeof data?.requestId !== 'string' || !uuid.test(data.requestId) || typeof data.reason !== 'string'
    || !['incorrect', 'unsafe', 'other'].includes(data.reason)) {
    return json({ error: 'Choose a report reason for a recent AI response.' }, 400);
  }
  const receipt = await env.DB.prepare(`
    SELECT 1 FROM ai_response_receipts WHERE id = ? AND actor = ?
      AND julianday(created_at) >= julianday('now', '-7 days')
  `).bind(data.requestId, actor).first();
  if (!receipt) return json({ error: 'This response can no longer be reported.' }, 404);
  await env.DB.prepare('INSERT OR IGNORE INTO ai_reports (request_id, reason) VALUES (?, ?)')
    .bind(data.requestId, data.reason).run();
  return json({ ok: true }, 202);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const identity = await getIdentity(request, env);
    if (!identity) return json({ error: 'Sign in to the VOICE Pulse pilot.' }, 401);
    const pathname = new URL(request.url).pathname;
    if (request.method === 'POST' && !isSameOrigin(request)) {
      return json({ error: 'This request must come from the pilot site.' }, 403);
    }
    if ((pathname === '/review' || pathname.startsWith('/review/')) && !identity.reviewer) return notFound();
    if (pathname !== '/api' && !pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

    try {
      const actor = await contentHash(identity.subject);
      if (pathname.startsWith('/api/review/')) {
        return identity.reviewer ? await review(request, env, actor) : json({ error: 'Reviewer access required.' }, 403);
      }
      if (pathname === '/api/ai/report') return await report(request, env, actor);
      return await handleWebApi(request, {
        ...newsApi(env.DB),
        reviewer: identity.reviewer,
        ai: env.LIVE_AI_ENABLED === 'true' && configured(env) ? aiOptions(env, actor) : { mode: 'disabled' },
        onAiResult: async (response) => {
          const result = await response.json<{ requestId?: string }>();
          if (result.requestId && uuid.test(result.requestId)) {
            await env.DB.prepare('INSERT OR IGNORE INTO ai_response_receipts (id, actor) VALUES (?, ?)')
              .bind(result.requestId, actor).run();
          }
        },
      });
    } catch {
      return json({ error: 'The pilot service is temporarily unavailable.' }, 503);
    }
  },
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    const options = ingestion(env);
    if (controller.cron === '0 13 * * *') {
      if (options.discover) await scheduleDiscovery(options, controller.scheduledTime);
      return;
    }
    await env.DB.batch([
      env.DB.prepare("DELETE FROM ai_response_receipts WHERE julianday(created_at) < julianday('now', '-7 days')"),
      env.DB.prepare("DELETE FROM ai_reports WHERE julianday(reported_at) < julianday('now', '-30 days')"),
      env.DB.prepare("DELETE FROM news_feed_runs WHERE completed = 1 AND julianday(window_start) < julianday('now', '-14 days')"),
      env.DB.prepare("DELETE FROM news_discovery_runs WHERE day < date('now', '-30 days')"),
    ]);
    if (env.NEWS_INGESTION_ENABLED === 'true') await scheduleNews(options, controller.scheduledTime);
  },
  async queue(batch: MessageBatch<NewsJob>, env: Env): Promise<void> {
    await consumeNews(batch, ingestion(env));
  },
} satisfies ExportedHandler<Env, NewsJob>;
