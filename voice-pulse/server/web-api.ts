import { handleAi, type AiOptions } from './ai.ts';
import { getPreviewArticle, previewNews } from './fixtures.ts';
import type { Article, IssueGuide, IssueSummary, NewsFeed } from '../types/index.ts';

export function json(data: unknown, status = 200, extra?: HeadersInit): Response {
  const headers = new Headers(extra);
  if (!headers.has('Cache-Control')) headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  return Response.json(data, { status, headers });
}

export const notFound = () => json({ error: 'Route not found.' }, 404);
export const methodNotAllowed = (method: string) => json({ error: 'Method not allowed.' }, 405, { Allow: method });

type WebApiOptions = {
  ai: AiOptions;
  reviewer?: boolean;
  loadNews: (limit: number) => Promise<NewsFeed>;
  loadArticle: (id: string) => Promise<Article | null | undefined>;
  loadIssues?: (query: string, category: string) => Promise<IssueSummary[]>;
  loadIssueCatalog?: () => Promise<IssueGuide[]>;
  loadIssue?: (id: string) => Promise<IssueGuide | null>;
  loadRelatedNews?: (id: string) => Promise<Article[]>;
};

export async function handleWebApi(request: Request, options: WebApiOptions, path?: string): Promise<Response> {
  const url = new URL(request.url);
  const pathname = path ?? url.pathname;
  if (pathname === '/api/health') {
    return request.method === 'GET'
      ? json({ ok: true, service: 'VOICE Pulse', reviewer: options.reviewer === true })
      : methodNotAllowed('GET');
  }
  if (pathname === '/api/ai') {
    return handleAi(request, options.ai);
  }
  if (pathname === '/api/news') {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const limit = url.searchParams.get('limit') ?? '30';
    if (!/^[1-9]\d{0,2}$/.test(limit) || Number(limit) > 200) {
      return json({ error: 'Choose a news limit from 1 to 200.' }, 400);
    }
    return json(await options.loadNews(Number(limit)));
  }

  const articleRoute = pathname.match(/^\/api\/news\/([a-z\d][a-z\d-]{0,119})$/i);
  if (articleRoute) {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const article = await options.loadArticle(articleRoute[1]);
    return article ? json({ article }) : json({ error: 'This story is unavailable.' }, 404);
  }

  if (pathname === '/api/issues' && options.loadIssues) {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    if (url.searchParams.get('view') === 'guides' && options.loadIssueCatalog) {
      return json({ issues: await options.loadIssueCatalog() });
    }
    const query = url.searchParams.get('q')?.trim().toLowerCase() ?? '';
    const category = url.searchParams.get('category')?.trim().toLowerCase() ?? '';
    if (query.length > 100 || category.length > 60) return json({ error: 'Use a shorter Issues search.' }, 400);
    return json({ issues: await options.loadIssues(query, category) });
  }
  const issueRoute = pathname.match(/^\/api\/issues\/([a-z\d][a-z\d-]{0,119})$/);
  if (issueRoute && options.loadIssue) {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const issue = await options.loadIssue(issueRoute[1]);
    if (!issue) return json({ error: 'This issue guide is unavailable.' }, 404);
    const relatedStories = await options.loadRelatedNews?.(issue.id) ?? [];
    return json({ issue, relatedStories: relatedStories.map(({ id, title, sourceName, publishedAt }) => ({
      id, title, sourceName, publishedAt,
    })) });
  }
  return notFound();
}

export function handlePreviewApi(request: Request, fixture: boolean, path?: string): Promise<Response> {
  const articles = fixture ? previewNews : [];
  const loadArticle = async (id: string) => fixture ? getPreviewArticle(id) : undefined;
  return handleWebApi(request, {
    ai: {
      mode: fixture ? 'mock' : 'disabled',
      loadArticle,
      loadIssueEvidence: async (issueId) => articles.filter((article) => article.relatedIssueIds?.includes(issueId)),
    },
    loadNews: async (limit) => ({ articles: articles.slice(0, limit), lastUpdatedAt: articles[0]?.publishedAt ?? null }),
    loadArticle,
  }, path);
}
