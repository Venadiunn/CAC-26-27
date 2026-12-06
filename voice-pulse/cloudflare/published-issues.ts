import type { IssueGuide, IssueSummary } from '../types/index.ts';
import { getPublishedIssueNews } from './published-news.ts';

export function publishedIssuesApi(db: D1Database) {
  return {
    loadRelatedNews: (id: string) => getPublishedIssueNews(db, id, false),
    loadIssueCatalog: async (): Promise<IssueGuide[]> => {
      const rows = await db.prepare(`
        SELECT payload_json FROM approved_content WHERE kind = 'issue' AND payload_json IS NOT NULL
        ORDER BY item_id
      `).all<{ payload_json: string }>();
      return rows.results.map(({ payload_json }) => JSON.parse(payload_json) as IssueGuide);
    },
    loadIssues: async (query: string, category: string): Promise<IssueSummary[]> => {
      const rows = await db.prepare(`
        SELECT json_extract(payload_json, '$.id') AS id, json_extract(payload_json, '$.title') AS title,
          json_extract(payload_json, '$.category') AS category, json_extract(payload_json, '$.summary') AS summary,
          json_extract(payload_json, '$.verificationStatus') AS verificationStatus,
          json_extract(payload_json, '$.lastVerifiedAt') AS lastVerifiedAt
        FROM approved_content
        WHERE kind = 'issue' AND payload_json IS NOT NULL
        AND (? = '' OR lower(json_extract(payload_json, '$.category')) = ?)
        AND (? = '' OR instr(lower(json_extract(payload_json, '$.title') || ' '
          || json_extract(payload_json, '$.summary') || ' ' || json_extract(payload_json, '$.subtopics')
          || ' ' || json_extract(payload_json, '$.keywords')), ?) > 0)
        ORDER BY category, title, item_id
      `).bind(category, category, query, query).all<IssueSummary>();
      return rows.results;
    },
    loadIssue: async (id: string): Promise<IssueGuide | null> => {
      const row = await db.prepare(`
        SELECT payload_json FROM approved_content WHERE kind = 'issue' AND item_id = ? AND payload_json IS NOT NULL
      `).bind(id).first<{ payload_json: string }>();
      return row ? JSON.parse(row.payload_json) as IssueGuide : null;
    },
  };
}
