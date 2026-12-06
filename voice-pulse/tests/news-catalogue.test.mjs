import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { selectNews } from '../data/news-catalogue.ts';
import { getNews, getArticle } from '../cloudflare/news.ts';
import { catalogueImport } from '../scripts/news-catalogue-import.mjs';
import { issueCatalog } from '../data/issues-data.js';

const { records } = JSON.parse(readFileSync(new URL('../data/news-catalogue-2026-12-06.json', import.meta.url), 'utf8'));
const articles = records.map((record) => record.article);

test('research batch has 100 distinct sourced summaries, dates, key details and valid issue links', () => {
  assert.equal(articles.length, 100);
  assert.equal(new Set(articles.map((a) => a.id)).size, 100);
  assert.equal(new Set(articles.map((a) => a.canonicalUrl)).size, 100);
  for (const { article: a, sourceAudit } of records) {
    assert.ok(['dnr.mo.gov', 'dese.mo.gov', 'ded.mo.gov', 'www.sccmo.org'].includes(new URL(a.canonicalUrl).hostname));
    assert.ok(a.summary.length > 60);
    assert.equal(a.keyPoints.length, 2);
    assert.ok(Date.parse(a.publishedAt) <= Date.parse('2026-12-06T23:59:59Z'));
    assert.equal(sourceAudit.status, 200);
    assert.match(sourceAudit.sourceTextHash, /^[a-f0-9]{64}$/);
    assert.ok(a.relatedIssueIds.every((id) => issueCatalog.some((issue) => issue.id === id)));
    assert.deepEqual(a.evidence, [], 'Editorial summaries must not impersonate source evidence spans');
  }
});

test('news search combines words, details, publisher, place and topic without mutating the feed', () => {
  assert.equal(selectNews(articles, 'st. peters king', '', 'newest').length, 1);
  assert.equal(selectNews(articles, 'H2Ozarks failing septic', 'Environment', 'newest').length, 1);
  assert.equal(selectNews(articles, 'natural resources', 'Education', 'newest').some((a) => /Bus Grant/.test(a.title)), true);
  assert.equal(selectNews(articles, 'not-a-real-story-zzzz', '', 'newest').length, 0);
  const original = articles.map((a) => a.id);
  const newest = selectNews(articles, '', '', 'newest');
  const oldest = selectNews(articles, '', '', 'oldest');
  assert.ok(Date.parse(newest[0].publishedAt) > Date.parse(newest.at(-1).publishedAt));
  assert.ok(Date.parse(oldest[0].publishedAt) < Date.parse(oldest.at(-1).publishedAt));
  const unknown = { ...articles[0], id: 'unknown', publishedAt: null };
  assert.equal(selectNews([...articles, unknown], '', '', 'oldest').at(-1).id, 'unknown');
  assert.equal(selectNews([...articles, unknown], '', '', 'newest').at(-1).id, 'unknown');
  assert.deepEqual(articles.map((a) => a.id), original);
});

test('catalogue import is idempotent and public detail returns editorial summaries separately from evidence', async () => {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of ['0001_news.sql', '0003_news_discovery.sql']) sqlite.exec(readFileSync(new URL('../cloudflare/migrations/' + file, import.meta.url), 'utf8'));
  sqlite.exec("INSERT INTO news_sources (id,name,origin,feed_url,article_path,jurisdiction,enabled) VALUES ('editorial-sccmo','St. Charles County Government','https://www.sccmo.org','https://www.sccmo.org/#editorial-2026-12-06','/m/newsflash/','St. Charles County',0)");
  const statements = catalogueImport(records);
  for (let repeat = 0; repeat < 2; repeat++) for (const query of statements) sqlite.prepare(query.sql).run(...query.params);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM news_articles').get().n, 100);
  const prepare = (sql, params = []) => ({ bind: (...values) => prepare(sql, values),
    all: async () => ({ results: sqlite.prepare(sql).all(...params) }), first: async () => sqlite.prepare(sql).get(...params) });
  const feed = await getNews({ prepare }, 200);
  assert.equal(feed.length, 100);
  const detail = await getArticle({ prepare }, articles[0].id);
  assert.equal(detail.summary, articles[0].summary);
  assert.deepEqual(detail.keyPoints, articles[0].keyPoints);
  assert.deepEqual(detail.evidence, []);
  assert.deepEqual(detail.tags, articles[0].tags);
  sqlite.close();
});
