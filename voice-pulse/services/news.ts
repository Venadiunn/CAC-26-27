import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Article, NewsFeed, NewsReview, NewsSubmission, PendingArticle } from '../types';
import { aiMode } from './ai';
import { ApiError, requestApi } from './client-api';

const cacheKey = `voice-pulse:last-news:${aiMode}`;
let cachedFeed: NewsFeed | null = null;
export const newsReviewEnabled = process.env.EXPO_PUBLIC_NEWS_REVIEW === 'true' || aiMode === 'pilot';

export async function getCachedNews(cause: unknown): Promise<NewsFeed | null> {
  if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) return null;
  if (cachedFeed) return cachedFeed;
  try {
    const raw = await AsyncStorage.getItem(cacheKey);
    const stored = raw ? JSON.parse(raw) as NewsFeed : null;
    return Array.isArray(stored?.articles) ? stored : null;
  } catch {
    return null;
  }
}

export async function getNews(): Promise<NewsFeed> {
  const feed = await requestApi<NewsFeed>('/api/news?limit=200');
  if (!Array.isArray(feed.articles)) {
    throw new ApiError('The news feed could not be loaded. Try again in a moment.', 502);
  }
  cachedFeed = feed;
  await AsyncStorage.setItem(cacheKey, JSON.stringify(feed)).catch(() => undefined);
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
