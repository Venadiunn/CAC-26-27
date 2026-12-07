import { AiError, DEFAULT_AI_MODEL, handleAi, type ModelMessages } from '../server/ai.ts';
import { json, notFound } from '../server/web-api.ts';
import { publishedIssuesApi } from './published-issues.ts';
import { getPublishedIssueNews, publishedNewsApi } from './published-news.ts';
import { ModelQuota, reserveModelUsage, settleModelUsage } from './quota.ts';
import type { ModelGenerationOptions } from '../lib/ai-detail.ts';

export { ModelQuota };

type Env = { AI: Ai; AI_QUOTA: DurableObjectNamespace; PUBLISHED_DB: D1Database };
const utf8 = new TextEncoder();

export async function generateModel(env: Pick<Env, 'AI' | 'AI_QUOTA'>, messages: ModelMessages, actor: string, options: ModelGenerationOptions = { maxOutputTokens: 1_600 }): Promise<unknown> {
  const maxOutputTokens = options.maxOutputTokens;
  // UTF-8 bytes plus chat-template overhead give a conservative pilot estimate.
  const input = 256 + messages.reduce((bytes, message) => bytes + utf8.encode(message.content).length, 0);
  const neurons = Math.ceil((input * 31_818 + maxOutputTokens * 68_182) / 1_000_000);
  const reservationId = await reserveModelUsage(env.AI_QUOTA, actor, neurons);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      env.AI.run(DEFAULT_AI_MODEL, {
        messages,
        max_tokens: maxOutputTokens,
        reasoning_effort: 'low',
        temperature: 0,
        stream: false,
        response_format: { type: 'json_object' },
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new AiError(504, 'The AI service took too long to respond. Try again.')), 25_000);
      }),
    ]);
    await settleModelUsage(env.AI_QUOTA, reservationId, result).catch(() => undefined);
    return result;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (!['/usage', '/api/ai'].includes(path)) return notFound();
    const actor = request.headers.get('X-Voice-Actor');
    if (!actor || !/^[a-f0-9]{64}$/.test(actor)) return json({ error: 'The pilot identity is unavailable.' }, 401);
    if (path === '/usage' && request.method === 'GET') {
      return env.AI_QUOTA.getByName('model-quota').fetch('https://quota.internal/usage', {
        headers: { 'X-Voice-Actor': actor },
      });
    }
    if (path !== '/api/ai') return notFound();
    const db = env.PUBLISHED_DB;
    return handleAi(request, {
      mode: 'pilot',
      actor,
      loadArticle: publishedNewsApi(db).loadArticle,
      loadIssue: publishedIssuesApi(db).loadIssue,
      loadIssueEvidence: (id) => getPublishedIssueNews(db, id),
      generate: (messages, subject, options) => generateModel(env, messages, subject, options),
    });
  },
} satisfies ExportedHandler<Env>;
