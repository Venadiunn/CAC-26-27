import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

// Produces parameterized statements for the owner-authorized research publication.
// Execution is separate; the output contains no credentials or original article bodies.
export function catalogueImport(records, approvedAt = new Date().toISOString()) {
  const sources = { 'dnr.mo.gov': 'mo-dnr', 'dese.mo.gov': 'mo-dese', 'ded.mo.gov': 'mo-ded', 'www.sccmo.org': 'editorial-sccmo' };
  return records.flatMap(({ article: a, sourceAudit }) => {
    const version = createHash('sha256').update(JSON.stringify({ article: a, sourceAudit })).digest('hex');
    const review = { publishedAt: a.publishedAt, eventDate: a.eventDate, governingBody: a.governingBody,
      jurisdiction: a.jurisdictions[0], issueIds: a.relatedIssueIds, supportingSources: [],
      summary: a.summary, keyPoints: a.keyPoints, sourceCheckedAt: a.sourceCheckedAt, curationMethod: a.curationMethod, tags: a.tags,
      sourceAudit, batchId: 'editorial-2026-12-06' };
    const sourceId = sources[new URL(a.canonicalUrl).hostname];
    if (!sourceId) throw new Error('Publisher is outside the approved research batch.');
    return [
      { sql: 'INSERT INTO news_articles (id, source_id, canonical_url, published_hash, latest_window) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
        params: [a.id, sourceId, a.canonicalUrl, version, 'editorial-2026-12-06'] },
      { sql: `INSERT INTO news_versions (article_id, content_hash, title, published_at, fetched_at, approved_at, approved_by, extraction_status, evidence_json, issue_ids_json, intake_kind, review_json, group_key)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'link_only', '[]', ?, 'submitted', ?, ?) ON CONFLICT(article_id, content_hash) DO NOTHING`,
        params: [a.id, version, a.title, a.publishedAt, a.sourceCheckedAt, approvedAt,
          'assistant-editorial:owner-request:2026-12-06', JSON.stringify(a.relatedIssueIds), JSON.stringify(review), `record:${a.id}`] },
    ];
  });
}

if (process.argv[1]?.endsWith('news-catalogue-import.mjs')) {
  const { records } = JSON.parse(await readFile(new URL('../data/news-catalogue-2026-12-06.json', import.meta.url), 'utf8'));
  await writeFile('.wrangler/news-catalogue-import.json', JSON.stringify({ batch: catalogueImport(records) }));
  console.log(`Prepared ${records.length} articles. Existing records are not overwritten. Verify publisher profiles and URL conflicts before remote execution.`);
}
