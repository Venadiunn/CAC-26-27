import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Article, NewsFeed, NewsReview, NewsSubmission, PendingArticle } from '../types';
import { aiMode } from './ai';
import { ApiError, getApiOrigin, requestApi } from './client-api';

const cacheKey = (origin: string) => `voice-pulse:last-news:${aiMode}:${origin}`;
let cachedFeed: { origin: string; feed: NewsFeed } | undefined;
let pendingFeed: { origin: string; request: Promise<NewsFeed> } | undefined;
export const newsReviewEnabled = process.env.EXPO_PUBLIC_NEWS_REVIEW === 'true';

function isArticle(article: Article | undefined): article is Article {
  return !!article && typeof article.id === 'string' && typeof article.title === 'string'
    && typeof article.sourceName === 'string' && typeof article.excerpt === 'string'
    && Array.isArray(article.tags) && article.tags.every(tag => typeof tag === 'string')
    && Array.isArray(article.jurisdictions) && article.jurisdictions.every(place => typeof place === 'string');
}

function isNewsFeed(feed: NewsFeed | null): feed is NewsFeed {
  return Array.isArray(feed?.articles) && feed.articles.every(isArticle);
}

export async function getCachedNews(cause: unknown): Promise<NewsFeed | null> {
  if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) return null;
  const origin = getApiOrigin();
  if (!origin) return null;
  if (cachedFeed?.origin === origin) return cachedFeed.feed;
  try {
    const raw = await AsyncStorage.getItem(cacheKey(origin));
    const stored = raw ? JSON.parse(raw) as NewsFeed : null;
    return isNewsFeed(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function getNews(): Promise<NewsFeed> {
  const origin = getApiOrigin();
  if (pendingFeed?.origin === origin) return pendingFeed.request;
  const request = requestApi<NewsFeed>('/api/news?limit=200').then(feed => {
    if (!isNewsFeed(feed)) {
      throw new ApiError('The news feed could not be loaded. Try again in a moment.', 502);
    }
    cachedFeed = { origin, feed };
    void AsyncStorage.setItem(cacheKey(origin), JSON.stringify(feed)).catch(() => undefined);
    return feed;
  }).finally(() => {
    if (pendingFeed?.request === request) pendingFeed = undefined;
  });
  pendingFeed = { origin, request };
  return request;
}

export async function getArticleById(id: string): Promise<Article | undefined> {
  try {
    const { article } = await requestApi<{ article: Article }>(`/api/news/${encodeURIComponent(id)}`);
    if (!isArticle(article) || article.id !== id) {
      throw new ApiError('The story could not be loaded. Try again in a moment.', 502);
    }
    return article;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return undefined;
    }
    throw error;
  }
}

export function formatNewsDate(value: string | null | undefined, timeZone = 'UTC'): string | null {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) {
    return null;
  }
  return date.toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', timeZone,
  });
}

export async function canReviewNews(): Promise<boolean> {
  const health = await requestApi<{ reviewer?: boolean }>('/api/health');
  return health.reviewer === true;
}

export type NewsReviewQueue = {
  intake?: { sourceId: string; name: string; windowStart: string | null; outcome: 'unknown' | 'success' | 'manual_review' | 'retrying' | null;
    reason: string | null; finishedAt: string | null; leaseUntil: number | null; baselineAt: string | null; baselineItems: number | null }[];
  articles: PendingArticle[];
  searchEnabled: boolean;
  modelCheck: boolean;
  issueReview?: boolean;
  availabilityEnabled?: boolean;
  discovery: { day: string; searches: number; scheduled: number; failed: number; inProgress: number; candidates: number } | null;
};

export function getPendingNews(): Promise<NewsReviewQueue> {
  return requestApi('/api/review/news');
}

export async function submitNews(submission: NewsSubmission): Promise<void> {
  await requestApi('/api/review/news/submit', submission);
}

export async function approveNews(id: string, versionHash: string, review: NewsReview): Promise<void> {
  await requestApi('/api/review/news', { ...review, id, versionHash, action: 'approve' });
}

export async function rejectNews(id: string, versionHash: string, reason: string): Promise<void> {
  await requestApi('/api/review/news', { id, versionHash, reason, action: 'reject' });
}
