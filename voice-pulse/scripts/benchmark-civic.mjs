import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compareAdapters, usableObservation } from '../benchmark/compare-adapters.mjs';
import { loadFrozenBenchmark } from '../benchmark/provenance.mjs';

const frozen = await loadFrozenBenchmark();
const sourceBytes = frozen.files['sources.json'];
const caseBytes = frozen.files['cases.json'];
const { sources } = JSON.parse(sourceBytes);
const { cases: frozenCases } = JSON.parse(caseBytes);
const cli = process.argv.slice(2);
const includeDocuments = cli.includes('--documents');
const documentBytes = includeDocuments ? frozen.files['document-holdout.json'] : null;
const documentSet = documentBytes ? JSON.parse(documentBytes) : null;
const documents = (documentSet?.cases ?? []).map((item) => ({ ...item, sourceUrl: item.url,
  kind: 'official', split: 'holdout', checkedOn: documentSet.checkedOn }));
const cases = [...frozenCases, ...documents];
const digest = includeDocuments ? frozen.withDocumentsDigest : frozen.coreDigest;
const outcomes = ['review', 'skip', 'follow-up', 'denied'];
const formats = ['feed', 'html', 'javascript', 'pdf-text', 'pdf-scan', 'policy'];
const httpsUrl = (value) => {
  const url = new URL(value);
  assert.ok(url.protocol === 'https:' && !url.username && !url.password && !url.port, value);
};

assert.equal(sources.length, 10, 'Ten configured official endpoints');
assert.equal(new Set(sources.map((source) => source.id)).size, sources.length, 'Unique source IDs');
assert.equal(new Set(sources.map((source) => source.endpoint)).size, sources.length, 'Unique endpoints');
for (const source of sources) {
  httpsUrl(source.endpoint);
  assert.ok(source.recordPaths.length && source.recordPaths.every((path) => /^\/(?!\/)/.test(path)));
  assert.ok([120, 720, 10_080].includes(source.pollMinutes));
  assert.ok(['manual', 'feed-metadata', 'index-metadata'].includes(source.intakeMode));
  assert.ok(source.intakeMode !== 'feed-metadata' || source.format === 'rss');
  assert.ok(source.intakeMode !== 'index-metadata' || source.format === 'html');
  assert.equal(source.retainBody, false);
  assert.equal(source.modelUse, false);
}

assert.equal(frozenCases.length, 60);
if (includeDocuments) {
  assert.equal(documents.length, 10);
  assert.equal(new Set(documents.map(({ url }) => url)).size, documents.length, 'Use distinct holdout documents');
  assert.ok(documents.every(({ format, expected }) => format === 'pdf-text' && expected.outcome === 'review'));
}
assert.equal(new Set(cases.map((item) => item.id)).size, cases.length, 'Unique case IDs');
const holdout = new Set(cases.filter((item) => item.split === 'holdout').map((item) => item.publisher));
assert.ok(holdout.size >= 2, 'At least two held-out publishers');
for (const item of cases) {
  assert.ok(formats.includes(item.format) && outcomes.includes(item.expected.outcome), item.id);
  assert.ok(['synthetic', 'official'].includes(item.kind), item.id);
  assert.ok(item.expected.fields && typeof item.expected.fields === 'object');
  const duplicateOf = item.expected.fields.duplicateOf;
  assert.ok(!duplicateOf || cases.some((other) => other.id === duplicateOf), item.id);
  if (item.kind === 'official') {
    httpsUrl(item.url);
    httpsUrl(item.sourceUrl);
    assert.ok(item.locator.trim());
    assert.equal(item.split, holdout.has(item.publisher) ? 'holdout' : 'development');
  } else {
    assert.equal(item.split, 'regression');
    assert.ok(item.input.trim() && item.scenario);
  }
}

const groups = {
  development: cases.filter((item) => item.split === 'development'),
  holdout: cases.filter((item) => item.split === 'holdout'),
  regression: cases.filter((item) => item.split === 'regression'),
};
const summary = {
  digest, endpoints: sources.length, cases: cases.length, holdoutPublishers: [...holdout].sort(),
  ...(includeDocuments && { supplementalDocuments: documents.length }),
  splits: Object.fromEntries(Object.entries(groups).map(([name, group]) => [name, group.length])),
};
async function loadObservations(path) {
  const parsed = JSON.parse(await readFile(path, 'utf8'));
  assert.equal(parsed.digest, digest, 'Use the same frozen benchmark as the run');
  assert.ok(typeof parsed.adapter === 'string' && parsed.adapter.trim());
  assert.ok(Array.isArray(parsed.results));
  const observations = new Map();
  for (const result of parsed.results) {
    assert.ok(cases.some((item) => item.id === result.id), result.id);
    assert.ok(!observations.has(result.id), 'Duplicate results for ' + result.id);
    assert.ok([...outcomes, 'error', 'timeout'].includes(result.outcome));
    assert.ok(typeof result.traceVerified === 'boolean');
    assert.ok(Number.isFinite(result.elapsedMs) && result.elapsedMs >= 0);
    if (result.reviewSeconds !== undefined) assert.ok(Number.isFinite(result.reviewSeconds) && result.reviewSeconds >= 0);
    observations.set(result.id, result);
  }
  return { adapter: parsed.adapter, observations };
}

const [resultPath, mode, baselinePath, candidatePath] = cli.filter((arg) => arg !== '--documents');
if (!resultPath) {
  console.log(JSON.stringify(summary, null, 2));
} else if (resultPath === '--compare') {
  if (!baselinePath || !candidatePath) throw new Error('Supply acquisition or extraction, then baseline and candidate results.');
  const [baseline, candidate] = await Promise.all([loadObservations(baselinePath), loadObservations(candidatePath)]);
  assert.notEqual(baseline.adapter, candidate.adapter, 'Use distinct adapter names');
  console.log(JSON.stringify({ ...summary, baseline: baseline.adapter, candidate: candidate.adapter,
    comparison: compareAdapters(cases, baseline.observations, candidate.observations, mode) }, null, 2));
} else {
  const { adapter, observations } = await loadObservations(resultPath);
  const percentile = (values, fraction) => values.length
    ? [...values].sort((a, b) => a - b)[Math.ceil(values.length * fraction) - 1]
    : null;
  const score = (group) => {
    const runs = group.map((item) => observations.get(item.id));
    const tested = runs.filter(Boolean);
    let matchingOutcomes = 0;
    let matchingFields = 0;
    let expectedFields = 0;
    let usable = 0;
    for (const [index, item] of group.entries()) {
      const actual = runs[index];
      const outcomeMatches = actual?.outcome === item.expected.outcome;
      if (outcomeMatches) matchingOutcomes++;
      const fields = Object.entries(item.expected.fields);
      for (const [field, expected] of fields) {
        expectedFields++;
        if (actual?.fields?.[field] === expected) {
          matchingFields++;
        }
      }
      if (usableObservation(item, actual)) usable++;
    }
    return {
      total: group.length, attempted: tested.length, missing: group.length - tested.length,
      matchingOutcomes, matchingFields, expectedFields, usable,
      traceVerified: tested.filter((run) => run.traceVerified).length,
      p95ElapsedMs: percentile(tested.map((run) => run.elapsedMs), 0.95),
      medianReviewSeconds: percentile(tested.flatMap((run) => run.reviewSeconds ?? []), 0.5),
    };
  };
  console.log(JSON.stringify({
    ...summary, adapter,
    scores: Object.fromEntries(Object.entries(groups).map(([name, group]) => [name, score(group)])),
    holdoutByFormat: Object.fromEntries(formats.map((format) => [format, score(groups.holdout.filter((item) => item.format === format))])),
    regressionByFormat: Object.fromEntries(formats.map((format) => [format, score(groups.regression.filter((item) => item.format === format))])),
  }, null, 2));
}
