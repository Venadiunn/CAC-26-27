import type { Article, NewsFeed, PendingArticle } from '../types';
import { ApiError, requestApi } from './client-api';

let cachedFeed: NewsFeed | null = null;

export function getCachedNews(): NewsFeed | null {
  return cachedFeed;
}

export async function getNews(): Promise<NewsFeed> {
  const feed = await requestApi<NewsFeed>('/api/news');
  if (!Array.isArray(feed.articles)) {
    throw new ApiError('The news feed could not be loaded. Try again in a moment.', 502);
  }
  cachedFeed = feed;
  return feed;
}

export async function getArticleById(id: string): Promise<Article | undefined> {
  try {
    const { article } = await requestApi<{ article: Article }>(`/api/news/${encodeURIComponent(id)}`);
    return article;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return undefined;
    }
    throw error;
  }
}

export function formatNewsDate(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) {
    return null;
  }
  return date.toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC',
  });
}

export async function canReviewNews(): Promise<boolean> {
  const health = await requestApi<{ reviewer?: boolean }>('/api/health');
  return health.reviewer === true;
}

export async function getPendingNews(): Promise<PendingArticle[]> {
  const { articles } = await requestApi<{ articles: PendingArticle[] }>('/api/review/news');
  return articles;
}

export async function approveNews(id: string, versionHash: string): Promise<void> {
  await requestApi('/api/review/news', { id, versionHash });
}
