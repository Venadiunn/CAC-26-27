import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import { issueCatalog } from '../data/issues-data.js';

function originOf(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Provide an HTTPS release origin without credentials or a path.');
  }
  return url.origin;
}

function indexed(items, label) {
  if (!Array.isArray(items)) throw new Error(`Invalid ${label} list.`);
  const found = new Map();
  for (const item of items) {
    if (typeof item?.id !== 'string' || !/^[a-z0-9-]{1,120}$/.test(item.id) || found.has(item.id)) {
      throw new Error(`Invalid or duplicate ID in ${label}.`);
    }
    found.set(item.id, item);
  }
  return found;
}

export async function checkReleaseParity(liveUrl, candidateUrl, hiddenIds = [], fetcher = fetch) {
  const liveOrigin = originOf(liveUrl);
  const candidateOrigin = originOf(candidateUrl);
  if (liveOrigin === candidateOrigin) throw new Error('Compare two separate deployments.');
  const get = async (origin, path, expectedStatus = 200) => {
    const response = await fetcher(origin + path, { headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(10_000) });
    if (response.status !== expectedStatus) throw new Error(`${path} on ${origin} returned HTTP ${response.status}; expected ${expectedStatus}.`);
    if (!response.headers.get('content-type')?.includes('application/json')) throw new Error(`${path} did not return JSON.`);
    return response.json();
  };
  const [live, candidate, catalog] = await Promise.all([
    get(liveOrigin, '/api/news?limit=50'),
    get(candidateOrigin, '/api/news?limit=50'),
    get(candidateOrigin, '/api/issues'),
  ]);
  const before = indexed(live.articles, 'live news');
  const after = indexed(candidate.articles, 'candidate news');
  if (before.size >= 50 || after.size >= 50) throw new Error('A News feed reached its response limit. Use a full inventory for cutover comparison.');
  if (!before.size) throw new Error('The live News baseline is empty.');
  const issues = indexed(catalog.issues, 'candidate issues');
  const expectedIssues = new Set(issueCatalog.map(({ id }) => id));
  const missingStories = [...before.keys()].filter((id) => !after.has(id));
  const extraStories = [...after.keys()].filter((id) => !before.has(id));
  const changedStories = [];
  for (const [id, article] of before) {
    if (!after.has(id)) continue;
    const [publicDetail, stagingDetail] = await Promise.all([
      get(liveOrigin, '/api/news/' + id), get(candidateOrigin, '/api/news/' + id),
    ]);
    if (!isDeepStrictEqual(article, after.get(id)) || !isDeepStrictEqual(publicDetail.article, article)
      || !isDeepStrictEqual(stagingDetail.article, article)) changedStories.push(id);
  }
  const missingIssues = [...expectedIssues].filter((id) => !issues.has(id));
  const extraIssues = [...issues.keys()].filter((id) => !expectedIssues.has(id));
  const inaccessibleIssues = [];
  for (const id of expectedIssues) {
    if (!issues.has(id)) continue;
    try {
      const { issue } = await get(candidateOrigin, '/api/issues/' + id);
      if (issue?.id !== id || issues.get(id).verificationStatus !== issue.verificationStatus) inaccessibleIssues.push(id);
    } catch {
      inaccessibleIssues.push(id);
    }
  }
  const exposedHiddenStories = [];
  for (const id of hiddenIds) {
    if (!/^[a-z0-9-]{1,120}$/.test(id) || before.has(id)) throw new Error('Use an unpublished story ID as a negative control.');
    try {
      await get(candidateOrigin, '/api/news/' + id, 404);
      if (after.has(id)) exposedHiddenStories.push(id);
    } catch {
      exposedHiddenStories.push(id);
    }
  }
  return {
    liveOrigin, candidateOrigin, liveStoryCount: before.size, candidateStoryCount: after.size, expectedIssueCount: expectedIssues.size,
    missingStories, extraStories, changedStories, missingIssues, extraIssues, inaccessibleIssues, hiddenStoryChecks: hiddenIds.length,
    exposedOrUnverifiedHiddenStories: exposedHiddenStories,
    matchesPublicBaseline: ![missingStories, extraStories, changedStories, missingIssues, extraIssues, inaccessibleIssues].some((items) => items.length),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [live, candidate, ...hiddenIds] = process.argv.slice(2);
  if (!live || !candidate) throw new Error('Supply the live and staging origins, followed by optional unpublished story IDs.');
  const report = await checkReleaseParity(live, candidate, hiddenIds);
  console.log(JSON.stringify(report, null, 2));
  if (!report.matchesPublicBaseline || report.exposedOrUnverifiedHiddenStories.length) process.exitCode = 1;
}
