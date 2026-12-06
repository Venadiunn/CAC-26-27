import assert from 'node:assert/strict';
import test from 'node:test';
import { nextWeekday, scoreNewsShadow } from '../scripts/score-news-shadow.mjs';

const from = '2026-11-01T00:00:00.000Z';
const until = '2026-11-15T00:00:00.000Z';
const end = '2026-11-15T06:00:00.000Z';
const exportedAt = '2026-11-19T00:00:00.000Z';
const expectedSources = Array.from({ length: 10 }, (_, index) => 'source-' + index);

function trial(mode = 'live') {
  const references = Array.from({ length: 30 }, (_, index) => ({
    referenceId: String(index), sourceId: expectedSources[index % 10], url: `https://agency.mo.gov/notices/${index}`,
    title: `Notice ${index}`, availableNoEarlierThan: '2026-11-06T17:00:00.000Z', firstSeenAt: '2026-11-06T18:00:00.000Z',
  }));
  const candidates = references.map((ref, index) => ({
    url: ref.url, title: ref.title, versionHash: index.toString(16).padStart(64, '0'),
    queuedAt: '2026-11-06T19:00:00.000Z', approvedAt: '2026-11-10T05:59:59.000Z',
  }));
  return {
    ledger: { mode, from, until, references,
      sources: expectedSources.map((sourceId) => ({ sourceId, from, until, evidence: 'independent observer record' })),
      audits: candidates.map(({ url, versionHash }, index) => ({ url, versionHash, activeSeconds: 120 + index, relevant: true })),
    },
    snapshot: { from, until: end, exportedAt, candidates },
  };
}

test('news shadow gates require live evidence, all sources, complete audits and next-weekday decisions', () => {
  const { ledger, snapshot } = trial();
  const passed = scoreNewsShadow(ledger, [snapshot], expectedSources);
  assert.equal(passed.eligibleForNewsShadowGate, true);
  assert.equal(passed.review.medianActiveSeconds, 134.5);
  assert.equal(passed.review.decidedOnTime, 30);
  assert.equal(scoreNewsShadow({ ...ledger, mode: 'fixture' }, [snapshot], expectedSources).eligibleForNewsShadowGate, false);
  ledger.sources.pop();
  assert.equal(scoreNewsShadow(ledger, [snapshot], expectedSources).windowReady, false);
  assert.equal(nextWeekday(Date.parse('2026-11-07T04:00:00Z')), '2026-11-09');
});

test('news shadow retains missed, uncertain and unlabeled records in the denominators', () => {
  const { ledger, snapshot } = trial();
  snapshot.candidates[0].title = 'A different item';
  ledger.references[1].availableNoEarlierThan = null;
  snapshot.candidates[2].approvedAt = '2026-11-10T06:00:00.000Z';
  ledger.audits.pop();
  const scored = scoreNewsShadow(ledger, [snapshot], expectedSources);
  assert.deepEqual(scored.freshness, { total: 30, withinSixHours: 28, unmatched: 1, uncertain: 1, rate: 28 / 30 });
  assert.equal(scored.relevance.rate, 29 / 30);
  assert.equal(scored.review.rate, 29 / 30);
  assert.equal(scored.eligibleForNewsShadowGate, false);
  assert.throws(() => scoreNewsShadow(ledger, [{ ...snapshot, from: '2026-11-01T01:00:00.000Z' }], expectedSources), /contiguous/);
  snapshot.candidates.push(snapshot.candidates[0]);
  assert.throws(() => scoreNewsShadow(ledger, [snapshot], expectedSources), /duplicated/);
});
