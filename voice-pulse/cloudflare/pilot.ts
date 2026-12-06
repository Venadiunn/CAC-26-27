import { DurableObject } from 'cloudflare:workers';
import { recordAiFailure, recordAiReceipt, reportAiResponse } from './ai-reports.ts';
import { DEFAULT_AI_MODEL } from '../server/ai.ts';
import { handleWebApi, json, methodNotAllowed, notFound } from '../server/web-api.ts';
import { getIdentity, isSameOrigin } from './access.ts';
import { availabilityCron, collectAvailability, handleAvailability } from './release-availability.ts';
import { publicationCron, publishContent } from './content-publication.ts';
import { auditPublication } from './publication-audit.ts';
import { handleIssueReview } from './issue-review.ts';
import { checkIssueSource, scheduleIssueSources } from './issue-source-monitor.ts';
import { exportIssueSourceChanges, handleIssueSourceReview } from './issue-source-review.ts';
import { auditIssueClaims } from './issue-claim-audit.ts';
import { renderMarkdown, type BrowserBinding } from './news-browser.ts';
import { newsApi } from './news-api.ts';
import { runDiscovery, scheduleDiscovery } from './news-discovery.ts';
import { handleNewsReview } from './news-review.ts';
import { handleNewsShadowExport } from './news-shadow.ts';
import { readText, verifiedEvidence } from './news-source.ts';
import { publishedIssuesApi } from './published-issues.ts';
import { publishedNewsApi } from './published-news.ts';
import { consumeNews, contentHash, newsCron, scheduleNews,
  type NewsEnv, type NewsJob } from './news.ts';
import { ModelQuota, reserveModelCall } from './quota.ts';

export { ModelQuota };

type Env = {
  ASSETS: Fetcher;
  DB: D1Database;
  PUBLISHED_DB?: D1Database;
  INFERENCE?: Fetcher;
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
  AI_EVALUATION_MODE?: string;
  NEWS_EXTRACTION_ENABLED?: string;
  NEWS_INGESTION_ENABLED?: string;
  ISSUE_SOURCE_MONITOR_ENABLED?: string;
  NEWS_DISCOVERY_ENABLED?: string;
  RELEASE_PROBE_ORIGIN?: string;
  RELEASE_PROBE_STORY_ID?: string;
  RELEASE_PROBE_ISSUE_ID?: string;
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
  if (env.PUBLISHED_DB && env.ISSUE_SOURCE_MONITOR_ENABLED === 'true') {
    options.checkIssueSource = (job) => checkIssueSource(options, job);
  }
  return options;
}

async function review(request: Request, env: Env, actor: string): Promise<Response> {
  const path = new URL(request.url).pathname;
  if (path === '/api/review/availability') return handleAvailability(request, env);
  if (path === '/api/review/issues') {
    if (!env.PUBLISHED_DB) return notFound();
    return handleIssueReview(request, env.DB, actor);
  }
  if (path === '/api/review/issue-sources') {
    if (!env.PUBLISHED_DB) return notFound();
    return handleIssueSourceReview(request, env.DB, actor);
  }
  if (path === '/api/review/issue-source-shadow') {
    if (!env.PUBLISHED_DB) return notFound();
    return exportIssueSourceChanges(request, env.DB);
  }
  if (path === '/api/review/issue-claim-audit') {
    if (!env.PUBLISHED_DB) return notFound();
    return auditIssueClaims(request, env.DB, env.PUBLISHED_DB);
  }
  if (path === '/api/review/news-shadow') {
    if (!env.PUBLISHED_DB) return notFound();
    return handleNewsShadowExport(request, env.DB);
  }
  if (path === '/api/review/publication-audit') {
    if (!env.PUBLISHED_DB) return notFound();
    return auditPublication(request, env.DB, env.PUBLISHED_DB);
  }
  const options = ingestion(env);
  if (path === '/api/review/publish') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    if (!env.PUBLISHED_DB) return json({ error: 'Approved-only publication is not configured.' }, 503);
    const result = await publishContent(env.DB, env.PUBLISHED_DB);
    return json(result, result.failed ? 503 : 200);
  }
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
    if (!env.INFERENCE && (!env.EXTRACTOR || !configured(env))) return json({ error: 'The model is unavailable.' }, 503);
    let extractionPassed: boolean | null = null;
    if (env.EXTRACTOR && configured(env)) {
      const sample = 'The Example City Council will hold a public meeting on March 8 to discuss a park plan.';
      extractionPassed = verifiedEvidence(await extract(sample, env), sample).length > 0;
      if (!extractionPassed) return json({ error: 'The extraction check returned no exact evidence.' }, 502);
    }
    if (!env.INFERENCE) return json({ extractionPassed, aiPassed: null });
    const reply = await callInference(new Request('https://pilot.internal/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'ask_civic_helper', question: 'How does a bill become law in Missouri?' }),
    }), env.INFERENCE, actor);
    const result = await reply.json<{ grounding?: string }>();
    return json({ extractionPassed, aiPassed: reply.ok && result.grounding === 'interpretation' },
      reply.ok && result.grounding === 'interpretation' ? 200 : 502);
  }
  if (path === '/api/review/ai-usage' && env.INFERENCE) {
    return request.method === 'GET' ? env.INFERENCE.fetch('https://inference.internal/usage', {
      headers: { 'X-Voice-Actor': actor },
    }) : methodNotAllowed('GET');
  }
  return handleNewsReview(request, options, actor, {
    searchEnabled: Boolean(options.discover),
    modelCheck: Boolean(env.INFERENCE || env.EXTRACTOR && configured(env)),
    issueReview: Boolean(env.PUBLISHED_DB),
    availabilityEnabled: Boolean(env.RELEASE_PROBE_ORIGIN),
  });
}

function callInference(request: Request, service: Fetcher, actor: string): Promise<Response> {
  const headers = new Headers({ 'X-Voice-Actor': actor });
  const contentType = request.headers.get('Content-Type');
  if (contentType) headers.set('Content-Type', contentType);
  return service.fetch('https://inference.internal/api/ai', {
    method: request.method, body: request.body, headers,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const identity = await getIdentity(request, env);
    if (!identity) return json({ error: 'Sign in to the VOICE Pulse pilot.' }, 401);
    if (env.AI_EVALUATION_MODE === 'true' && !identity.reviewer) return json({ error: 'Evaluation reviewer access required.' }, 403);
    const pathname = new URL(request.url).pathname;
    if (env.AI_EVALUATION_MODE === 'true' && !['/api/ai', '/api/ai/report', '/api/review/ai-usage', '/api/health'].includes(pathname)) {
      return notFound();
    }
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
      if (pathname === '/api/ai/report') return await reportAiResponse(request, env.DB, actor);
      if (pathname === '/api/ai' && env.LIVE_AI_ENABLED === 'true' && env.INFERENCE) {
        const response = await callInference(request, env.INFERENCE, actor);
        await recordAiReceipt(response, env.DB, actor).catch(() => undefined);
        return recordAiFailure(response, env.DB);
      }
      const news = env.PUBLISHED_DB ? publishedNewsApi(env.PUBLISHED_DB) : newsApi(env.DB);
      const issues = env.PUBLISHED_DB ? publishedIssuesApi(env.PUBLISHED_DB) : {};
      return await handleWebApi(request, {
        ...news,
        ...issues,
        reviewer: identity.reviewer,
        ai: { mode: 'disabled' },
      });
    } catch {
      return json({ error: 'The pilot service is temporarily unavailable.' }, 503);
    }
  },
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    if (controller.cron === availabilityCron) {
      await collectAvailability(env, controller.scheduledTime, 'scheduled');
      return;
    }
    if (controller.cron === publicationCron) {
      if (env.PUBLISHED_DB) {
        const result = await publishContent(env.DB, env.PUBLISHED_DB);
        if (result.failed) console.warn('Approved civic publication will retry.', result.failed);
      }
      return;
    }
    const options = ingestion(env);
    if (controller.cron === newsCron) {
      if (env.NEWS_INGESTION_ENABLED === 'true') await scheduleNews(options, controller.scheduledTime);
      if (options.checkIssueSource) await scheduleIssueSources(options, controller.scheduledTime);
      return;
    }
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
    if (options.checkIssueSource) await scheduleIssueSources(options, controller.scheduledTime);
  },
  async queue(batch: MessageBatch<NewsJob>, env: Env): Promise<void> {
    await consumeNews(batch, ingestion(env));
  },
} satisfies ExportedHandler<Env, NewsJob>;
