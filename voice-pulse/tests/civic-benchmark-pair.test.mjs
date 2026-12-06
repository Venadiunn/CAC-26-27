import assert from 'node:assert/strict';
import test from 'node:test';
import { compareAdapters } from '../benchmark/compare-adapters.mjs';

function sample(format) {
  const cases = Array.from({ length: 10 }, (_, index) => ({
    id: `holdout-${index}`, kind: 'official', split: 'holdout', format,
    expected: { outcome: 'review', fields: { recordId: String(index) } },
  }));
  const accurate = new Map(cases.map(({ id, expected }) => [id, {
    outcome: 'review', fields: expected.fields, traceVerified: true, reviewSeconds: 40,
    sourceHash: 'a'.repeat(64), inputHash: 'b'.repeat(64),
  }]));
  return { cases, accurate };
}

test('acquisition requires a ten-point gain and excludes synthetic and navigation-only records', () => {
  const { cases, accurate } = sample('javascript');
  const baseline = new Map(accurate);
  baseline.set('holdout-0', { outcome: 'follow-up', sourceHash: 'a'.repeat(64) });
  const menu = { ...cases[0], id: 'menu', expected: { outcome: 'follow-up', fields: {} } };
  const fixture = { ...cases[0], id: 'fixture', kind: 'synthetic', split: 'regression' };
  const report = compareAdapters([...cases, menu, fixture], baseline, accurate, 'acquisition');
  assert.equal(report.eligible, 10);
  assert.equal(report.recallGain, 0.1);
  assert.equal(report.meetsToolThreshold, true);
  assert.equal(compareAdapters(cases.slice(1), baseline, accurate, 'acquisition').meetsToolThreshold, false);
});

test('adoption cannot use missing source versions, changed documents or different extraction text', () => {
  for (const mode of ['acquisition', 'extraction']) {
    const { cases, accurate } = sample(mode === 'acquisition' ? 'javascript' : 'pdf-text');
    const baseline = new Map([...accurate].map(([id, row]) => [id, { ...row, reviewSeconds: 100 }]));
    if (mode === 'acquisition') baseline.set('holdout-0', { outcome: 'follow-up', sourceHash: 'a'.repeat(64) });
    const candidate = new Map([...accurate].map(([id, row]) => [id, { ...row, reviewSeconds: 50 }]));
    assert.equal(compareAdapters(cases, baseline, candidate, mode).meetsToolThreshold, true);
    for (const sourceHash of [undefined, 'not-a-digest', 'c'.repeat(64)]) {
      const unverified = new Map(candidate);
      unverified.set('holdout-1', { ...unverified.get('holdout-1'), sourceHash });
      const report = compareAdapters(cases, baseline, unverified, mode);
      assert.equal(report.attemptedByBoth, 10);
      assert.equal(report.comparablePairs, 9);
      assert.equal(report.meetsToolThreshold, false);
      assert.deepEqual(report.excludedPairs, [{ id: 'holdout-1', reason: 'source-version-unverified-or-different' }]);
    }
    const differentText = new Map(candidate);
    differentText.set('holdout-1', { ...differentText.get('holdout-1'), inputHash: 'd'.repeat(64) });
    const report = compareAdapters(cases, baseline, differentText, mode);
    assert.equal(report.meetsToolThreshold, mode === 'acquisition');
    if (mode === 'extraction') assert.equal(report.excludedPairs[0].reason, 'extraction-input-unverified-or-different');
  }
});

test('extraction requires ten equally grounded timing pairs and a 25% median improvement', () => {
  const { cases, accurate } = sample('pdf-text');
  const candidate = new Map([...accurate].map(([id, record]) => [id, { ...record, reviewSeconds: 30 }]));
  assert.equal(compareAdapters(cases, accurate, candidate, 'extraction').meetsToolThreshold, true);
  candidate.set('holdout-0', { ...candidate.get('holdout-0'), traceVerified: false });
  const regressed = compareAdapters(cases, accurate, candidate, 'extraction');
  assert.equal(regressed.timedPairs, 9);
  assert.deepEqual(regressed.lostUsable, ['holdout-0']);
  assert.equal(regressed.meetsToolThreshold, false);
});
