import assert from 'node:assert/strict';
import test from 'node:test';
import { scoreIssueShadow } from '../scripts/score-issue-shadow.mjs';

const from = '2026-11-01T00:00:00.000Z';
const until = '2026-11-04T00:00:00.000Z';
const closed = '2026-11-05T00:00:00.000Z';
const references = ['deadline', 'rule', 'responsible-body', 'official-link'].map((materialType, index) => ({
  referenceId: materialType, watchId: `watch-${index}`, kind: 'content', materialType,
  evidence: `publisher snapshot ${index}`, availableNoEarlierThan: from, firstSeenAt: from, alertId: index + 1,
}));
const changes = references.map(({ watchId, kind, alertId }) => ({
  watchId, kind, id: alertId, queuedAt: '2026-11-02T00:00:00.000Z',
}));
const fixture = { from, until, mode: 'fixture', references };
const sample = { from, until: closed, exportedAt: closed, changes };

test('exactly 24 hours qualifies and seeded evidence stays separate from live evidence', () => {
  const simulated = scoreIssueShadow(fixture, [sample]);
  assert.equal(simulated.within24Hours, 4);
  assert.equal(simulated.passesFixtureCheck, true);
  assert.equal(simulated.passesLiveTimingCheck, false);
  const live = scoreIssueShadow({ ...fixture, mode: 'live' }, [sample]);
  assert.equal(live.passesLiveTimingCheck, true);
  assert.equal(live.passesFixtureCheck, false);
  assert.equal(scoreIssueShadow(fixture, [{ ...sample, until }]).passesFixtureCheck, false);
  assert.equal(scoreIssueShadow({ ...fixture, references: [] }, [sample]).rate, null);
});

test('timing uncertainty, misses, and late alerts count against the score', () => {
  const ledger = { ...fixture, references: [references[0], { ...references[1], availableNoEarlierThan: null },
    { ...references[2], alertId: null }, references[3]] };
  const report = scoreIssueShadow(ledger, [{ ...sample, changes: [...changes.slice(0, -1),
    { ...changes.at(-1), queuedAt: '2026-11-02T00:00:00.001Z' }] }]);
  assert.equal(report.rate, 0.25);
  assert.deepEqual(report.results.map(({ result }) => result), ['on-time', 'uncertain', 'missed', 'late']);
});

test('a reference cannot reuse an alert or match another watch, and snapshots cannot omit time', () => {
  const duplicate = { ...references[0], referenceId: 'second independent change' };
  assert.throws(() => scoreIssueShadow({ ...fixture, references: [...references, duplicate] }, [sample]), /unique/);
  const wrongWatch = { ...references[0], alertId: 2 };
  assert.throws(() => scoreIssueShadow({ ...fixture, references: [wrongWatch] }, [sample]), /match the watch/);
  assert.throws(() => scoreIssueShadow(fixture, [{ ...sample, from: until }]), /contiguous/);
});
