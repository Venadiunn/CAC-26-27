import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const hour = 3_600_000;
const day = 24 * hour;
const central = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
});

function localDate(time) {
  const { year, month, day: date } = Object.fromEntries(central.formatToParts(time).map(({ type, value }) => [type, value]));
  return `${year}-${month}-${date}`;
}

export function nextWeekday(time) {
  const next = new Date(localDate(time) + 'T00:00:00.000Z');
  do {
    next.setUTCDate(next.getUTCDate() + 1);
  } while ([0, 6].includes(next.getUTCDay()));
  return next.toISOString().slice(0, 10);
}

function timestamp(value) {
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== value) throw new Error('Use full ISO UTC timestamps.');
  return time;
}

const key = ({ url, versionHash }) => JSON.stringify([url, versionHash]);
const comparable = (value) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const rate = (passed, total) => total ? passed / total : null;

export function scoreNewsShadow(ledger, exports, requiredSources) {
  const start = timestamp(ledger.from);
  const until = timestamp(ledger.until);
  if (until <= start || !['live', 'fixture'].includes(ledger.mode)) throw new Error('Invalid observation window or mode.');
  const snapshots = [...exports].sort((a, b) => timestamp(a.from) - timestamp(b.from));
  if (!snapshots.length) throw new Error('Provide at least one candidate export.');
  let cursor = start;
  const byKey = new Map();
  for (const snapshot of snapshots) {
    const from = timestamp(snapshot.from), end = timestamp(snapshot.until);
    if (from !== cursor || end <= from || timestamp(snapshot.exportedAt) < end) throw new Error('Candidate exports must cover a contiguous UTC range.');
    cursor = end;
    for (const entry of snapshot.candidates) {
      const queued = timestamp(entry.queuedAt);
      if (queued < from || queued >= end || byKey.has(key(entry))) throw new Error('Candidate timestamp is outside its export or the revision is duplicated.');
      byKey.set(key(entry), entry);
    }
  }
  const observations = [...byKey.values()].sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
  const cohort = observations.filter((entry) => timestamp(entry.queuedAt) < until);
  const asOf = Math.min(...snapshots.map((snapshot) => timestamp(snapshot.exportedAt)));
  const sourceIds = new Set(requiredSources);
  const covered = new Set(ledger.sources.filter((source) =>
    sourceIds.has(source.sourceId) && timestamp(source.from) <= start && timestamp(source.until) >= until
      && typeof source.evidence === 'string' && source.evidence.trim()).map(({ sourceId }) => sourceId));
  const audits = new Map();
  for (const audit of ledger.audits) {
    const id = key(audit);
    if (!byKey.has(id) || audits.has(id) || typeof audit.relevant !== 'boolean'
      || (audit.activeSeconds !== null && (!Number.isFinite(audit.activeSeconds) || audit.activeSeconds <= 0))) {
      throw new Error('Invalid or duplicate candidate audit.');
    }
    audits.set(id, audit);
  }

  const referenceIds = new Set();
  const matched = new Set();
  let withinSixHours = 0;
  let unmatched = 0;
  let uncertain = 0;
  for (const row of [...ledger.references].sort((a, b) => a.firstSeenAt.localeCompare(b.firstSeenAt))) {
    const firstSeen = timestamp(row.firstSeenAt);
    const bound = row.availableNoEarlierThan === null ? null : timestamp(row.availableNoEarlierThan);
    const identity = JSON.stringify([row.sourceId, row.referenceId]);
    if (!sourceIds.has(row.sourceId) || !row.referenceId || referenceIds.has(identity) || firstSeen < start || firstSeen >= until
      || (bound !== null && (bound < start || bound > firstSeen))) throw new Error('Invalid or duplicate independent observation.');
    referenceIds.add(identity);
    if (bound === null) uncertain += 1;
    const candidate = observations.find((entry) => !matched.has(key(entry))
      && entry.url === row.url && comparable(entry.title) === comparable(row.title)
      && (bound === null || timestamp(entry.queuedAt) >= bound)
      && (row.publishedAt === undefined || entry.publishedAt === row.publishedAt));
    if (!candidate) {
      unmatched += 1;
      continue;
    }
    matched.add(key(candidate));
    if (bound !== null && timestamp(candidate.queuedAt) - bound <= 6 * hour) withinSixHours += 1;
  }

  const cohortAudits = cohort.map((entry) => audits.get(key(entry)));
  const relevant = cohortAudits.filter((audit) => audit?.relevant).length;
  let mature = 0;
  let decidedOnTime = 0;
  const reviewTimes = [];
  for (const entry of cohort) {
    const decision = entry.approvedAt ?? entry.rejectedAt;
    const deadline = nextWeekday(timestamp(entry.queuedAt));
    if (decision && timestamp(decision) <= asOf && timestamp(decision) >= timestamp(entry.queuedAt)) {
      const active = audits.get(key(entry))?.activeSeconds;
      if (active !== null && active !== undefined) reviewTimes.push(active);
      if (localDate(timestamp(decision)) <= deadline) decidedOnTime += 1;
      mature += 1;
    } else if (localDate(asOf) > deadline) {
      mature += 1;
    }
  }
  reviewTimes.sort((a, b) => a - b);
  const midpoint = Math.floor(reviewTimes.length / 2);
  const median = !reviewTimes.length ? null : reviewTimes.length % 2 ? reviewTimes[midpoint]
    : (reviewTimes[midpoint - 1] + reviewTimes[midpoint]) / 2;
  const windowReady = until - start >= 14 * day && cursor >= until + 6 * hour && covered.size === sourceIds.size;
  const enough = referenceIds.size >= 30 && cohort.length >= 30;
  return {
    mode: ledger.mode, windowReady, observedSources: covered.size, expectedSources: sourceIds.size,
    freshness: { total: referenceIds.size, withinSixHours, unmatched, uncertain, rate: rate(withinSixHours, referenceIds.size) },
    relevance: { total: cohort.length, relevant, labeled: cohortAudits.filter(Boolean).length, rate: rate(relevant, cohort.length) },
    review: { total: cohort.length, mature, decidedOnTime, rate: rate(decidedOnTime, mature),
      timed: reviewTimes.length, medianActiveSeconds: median },
    eligibleForNewsShadowGate: ledger.mode === 'live' && windowReady && enough
      && rate(withinSixHours, referenceIds.size) >= 0.95 && rate(relevant, cohort.length) >= 0.90
      && cohortAudits.every(Boolean) && mature === cohort.length && rate(decidedOnTime, mature) >= 0.90
      && reviewTimes.length >= 30 && median <= 300,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [ledgerPath, ...snapshotPaths] = process.argv.slice(2);
  if (!ledgerPath || !snapshotPaths.length) throw new Error('Usage: npm run score:news-shadow -- ledger.json candidate-export.json [next-export.json]');
  const registry = JSON.parse(await readFile(new URL('../benchmark/sources.json', import.meta.url), 'utf8'));
  const parse = async (path) => JSON.parse(await readFile(path, 'utf8'));
  const [ledger, ...snapshots] = await Promise.all([parse(ledgerPath), ...snapshotPaths.map(parse)]);
  console.log(JSON.stringify(scoreNewsShadow(ledger, snapshots, registry.sources.map(({ id }) => id)), null, 2));
}
