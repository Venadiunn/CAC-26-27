import type { Article, NewsFeed } from '../types/index.ts';

type ArticlePayload = { payload_json: string };

export function publishedNewsApi(db: D1Database) {
  return {
    loadNews: async (limit: number): Promise<NewsFeed> => {
      const [feed, last] = await db.batch<ArticlePayload | { last_updated: string | null }>([
        db.prepare(`
          SELECT payload_json FROM approved_content
          WHERE kind = 'news' AND payload_json IS NOT NULL
          ORDER BY COALESCE(json_extract(payload_json, '$.publishedAt'), released_at) DESC, item_id
          LIMIT ?
        `).bind(limit),
        db.prepare("SELECT max(released_at) AS last_updated FROM approved_content WHERE kind = 'news'"),
      ]);
      return {
        articles: (feed.results as ArticlePayload[]).map(({ payload_json }) => JSON.parse(payload_json) as Article),
        lastUpdatedAt: (last.results[0] as { last_updated: string | null }).last_updated,
      };
    },
    loadArticle: async (id: string): Promise<Article | null> => {
      const row = await db.prepare(`
        SELECT payload_json FROM approved_content WHERE kind = 'news' AND item_id = ? AND payload_json IS NOT NULL
      `).bind(id).first<ArticlePayload>();
      return row ? JSON.parse(row.payload_json) as Article : null;
    },
  };
}

export async function getPublishedIssueNews(db: D1Database, issueId: string, requireEvidence = true): Promise<Article[]> {
  const rows = await db.prepare(`
    SELECT payload_json FROM approved_content
    WHERE kind = 'news' AND payload_json IS NOT NULL
    AND (? = 0 OR json_array_length(payload_json, '$.evidence') > 0)
    AND EXISTS (SELECT 1 FROM json_each(payload_json, '$.relatedIssueIds') WHERE value = ?)
    ORDER BY COALESCE(json_extract(payload_json, '$.publishedAt'), released_at) DESC, item_id LIMIT 4
  `).bind(Number(requireEvidence), issueId).all<ArticlePayload>();
  return rows.results.map(({ payload_json }) => JSON.parse(payload_json) as Article);
}
