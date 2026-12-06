import { AiError } from '../server/ai.ts';
import type { Article, IssueGuide } from '../types/index.ts';

/** One instance per AI request; never share context or response bodies between users. */
export function approvedAiContext(app: Pick<Fetcher, 'fetch'>) {
  const issues = new Map<string, Promise<{ issue: IssueGuide; relatedStories: Article[] } | null>>();
  async function read(path: string): Promise<Record<string, unknown> | null> {
    const response = await app.fetch('https://approved.internal' + path);
    if (response.status === 404) {
      void response.body?.cancel().catch(() => undefined);
      return null;
    }
    if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) {
      void response.body?.cancel().catch(() => undefined);
      throw new AiError(503, 'Approved civic context is unavailable.', undefined, 'AI_CONTEXT_UNAVAILABLE');
    }
    return response.json<Record<string, unknown>>();
  }
  function issue(id: string) {
    let pending = issues.get(id);
    if (!pending) {
      pending = read('/api/issues/' + encodeURIComponent(id)).then((data) => {
        if (data === null) return null;
        const guide = data.issue as IssueGuide | undefined;
        if (guide?.id !== id || !Array.isArray(guide.claims) || !Array.isArray(data.relatedStories)) {
          throw new AiError(503, 'Approved issue context is incomplete.', undefined, 'AI_CONTEXT_UNAVAILABLE');
        }
        return { issue: guide, relatedStories: data.relatedStories as Article[] };
      });
      issues.set(id, pending);
    }
    return pending;
  }
  return {
    loadIssue: async (id: string) => (await issue(id))?.issue ?? null,
    loadIssueEvidence: async (id: string) => ((await issue(id))?.relatedStories ?? [])
      .filter((article) => Array.isArray(article.evidence) && article.evidence.length > 0),
    loadArticle: async (id: string) => {
      const data = await read('/api/news/' + encodeURIComponent(id));
      if (data === null) return null;
      const article = data.article as Article | undefined;
      if (article?.id !== id) throw new AiError(503, 'Approved story context is incomplete.', undefined, 'AI_CONTEXT_UNAVAILABLE');
      return article;
    },
  };
}
