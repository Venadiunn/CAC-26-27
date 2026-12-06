import assert from 'node:assert/strict';
import test from 'node:test';
import { issueCatalog } from '../data/issues-data.js';
import { checkReleaseParity } from '../scripts/check-release-parity.mjs';

const live = 'https://live.example';
const staging = 'https://staging.example';
const article = { id: 'story-a', title: 'County meeting', relatedIssueIds: [] };
const draft = 'draft-a';
const summaries = issueCatalog.map(({ id }) => ({ id, verificationStatus: 'awaiting-review' }));

function deployment({ changed = false, missing = false, leaked = false } = {}) {
  const candidateArticle = changed ? { ...article, title: 'Different approved version' } : article;
  return async (url, options) => {
    const { origin, pathname } = new URL(url);
    assert.equal(options.redirect, 'error');
    assert.equal(new Headers(options.headers).has('Authorization'), false);
    if (pathname === '/api/news') return Response.json({
      articles: origin === live ? [article] : [candidateArticle, ...(leaked ? [{ id: draft }] : [])],
    });
    if (pathname === '/api/news/story-a') return Response.json({ article: origin === live ? article : candidateArticle });
    if (pathname === '/api/news/' + draft && leaked) return Response.json({ article: { id: draft } });
    if (pathname === '/api/issues') return Response.json({ issues: missing ? summaries.slice(1) : summaries });
    const issue = summaries.find(({ id }) => pathname === '/api/issues/' + id);
    return issue ? Response.json({ issue }) : Response.json({ error: 'Unavailable' }, { status: 404 });
  };
}

test('parity verifies approved story details, all legacy issue links, and negative controls anonymously', async () => {
  const result = await checkReleaseParity(live, staging, [draft], deployment());
  assert.equal(result.matchesPublicBaseline, true);
  assert.equal(result.expectedIssueCount, 100);
  assert.equal(result.hiddenStoryChecks, 1);
  assert.deepEqual(result.exposedOrUnverifiedHiddenStories, []);
});

test('parity reports changed stories, missing issue IDs, and a draft visible on staging', async () => {
  const result = await checkReleaseParity(live, staging, [draft], deployment({ changed: true, missing: true, leaked: true }));
  assert.equal(result.matchesPublicBaseline, false);
  assert.deepEqual(result.changedStories, [article.id]);
  assert.deepEqual(result.missingIssues, [summaries[0].id]);
  assert.deepEqual(result.exposedOrUnverifiedHiddenStories, [draft]);
});
