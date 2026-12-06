import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const day = 86_400_000;
const kinds = ['content', 'missing', 'restored'];
const requiredSeedTypes = ['deadline', 'rule', 'responsible-body', 'official-link'];
const materialTypes = [...requiredSeedTypes, 'other'];

function timestamp(value) {
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== value) throw new Error('Use full ISO UTC timestamps.');
  return time;
}

export function scoreIssueShadow(ledger, exports) {
  const from = timestamp(ledger.from);
  const until = timestamp(ledger.until);
  if (from >= until || !['live', 'fixture'].includes(ledger.mode) || !exports.length) {
    throw new Error('Supply an observation window, one mode, and the reviewer exports.');
  }

  const alerts = new Map();
  let coveredUntil = from;
  for (const snapshot of [...exports].sort((a, b) => timestamp(a.from) - timestamp(b.from))) {
    const start = timestamp(snapshot.from);
    const end = timestamp(snapshot.until);
    if (start !== coveredUntil || end <= start || timestamp(snapshot.exportedAt) < end) {
      throw new Error('Reviewer exports must cover a contiguous UTC range starting at the ledger start.');
    }
    coveredUntil = end;
    for (const alert of snapshot.changes) {
      const queuedAt = timestamp(alert.queuedAt);
      if (!Number.isSafeInteger(alert.id) || alert.id <= 0 || alerts.has(alert.id)
        || !alert.watchId || !kinds.includes(alert.kind) || queuedAt < start || queuedAt >= end) {
        throw new Error('Invalid, duplicate, or out-of-window alert.');
      }
      alerts.set(alert.id, { ...alert, queuedAt });
    }
  }

  const referenceIds = new Set();
  const usedAlerts = new Set();
  const results = [];
  for (const row of ledger.references) {
    const firstSeen = timestamp(row.firstSeenAt);
    const earliest = row.availableNoEarlierThan === null ? null : timestamp(row.availableNoEarlierThan);
    if (typeof row.referenceId !== 'string' || !row.referenceId.trim() || referenceIds.has(row.referenceId)
      || typeof row.watchId !== 'string' || !row.watchId.trim() || !kinds.includes(row.kind)
      || !materialTypes.includes(row.materialType) || typeof row.evidence !== 'string' || !row.evidence.trim()
      || firstSeen < from || firstSeen >= until || (earliest !== null && (earliest < from || earliest > firstSeen))) {
      throw new Error('Invalid or duplicate independent material change.');
    }
    referenceIds.add(row.referenceId);
    const alert = row.alertId === null ? null : alerts.get(row.alertId);
    if (row.alertId !== null) {
      if (!alert || alert.watchId !== row.watchId || alert.kind !== row.kind || usedAlerts.has(row.alertId)
        || (earliest !== null && alert.queuedAt < earliest)) {
        throw new Error('Alert assignments must be unique, match the watch and change kind, and follow availability.');
      }
      usedAlerts.add(row.alertId);
    }
    const elapsedMs = alert && earliest !== null ? alert.queuedAt - earliest : null;
    const result = !alert ? 'missed' : elapsedMs === null ? 'uncertain' : elapsedMs <= day ? 'on-time' : 'late';
    results.push({ referenceId: row.referenceId, materialType: row.materialType, alertId: row.alertId, elapsedMs, result });
  }

  const onTime = results.filter(({ result }) => result === 'on-time');
  const rate = results.length ? onTime.length / results.length : null;
  const completeWindow = coveredUntil >= until + day;
  return {
    mode: ledger.mode, completeWindow, total: results.length, within24Hours: onTime.length, rate, results,
    passesFixtureCheck: ledger.mode === 'fixture' && completeWindow && rate >= 0.9
      && requiredSeedTypes.every((type) => onTime.some(({ materialType }) => materialType === type)),
    passesLiveTimingCheck: ledger.mode === 'live' && completeWindow && rate >= 0.9,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [ledgerPath, ...exportPaths] = process.argv.slice(2);
  if (!ledgerPath || !exportPaths.length) throw new Error('Supply the ledger and one or more reviewer exports.');
  const parse = async (path) => JSON.parse(await readFile(path, 'utf8'));
  const [ledger, ...exports] = await Promise.all([parse(ledgerPath), ...exportPaths.map(parse)]);
  const score = scoreIssueShadow(ledger, exports);
  console.log(JSON.stringify(score, null, 2));
  if (!score.passesFixtureCheck && !score.passesLiveTimingCheck) process.exitCode = 1;
}
