import { getArticle, getNews, getNewsUpdatedAt } from './news.ts';

export function newsApi(db: D1Database) {
  return {
    loadNews: async (limit: number) => {
      const [articles, lastUpdatedAt] = await Promise.all([getNews(db, limit), getNewsUpdatedAt(db)]);
      return { articles, lastUpdatedAt };
    },
    loadArticle: (id: string) => getArticle(db, id),
  };
}
