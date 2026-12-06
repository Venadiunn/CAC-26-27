import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const targetMs = 300_000;

// Object key order is a transport detail. Array order is part of the published record.
function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, ordered(value[key])]));
  }
  return value;
}

export function contentDigest(value) {
  return createHash('sha256').update(JSON.stringify(ordered(value))).digest('hex');
}

function route(config) {
  const origin = new URL(config.origin);
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash
    || !['news', 'issue'].includes(config.kind) || typeof config.id !== 'string' || !/^[a-z0-9-]{1,120}$/.test(config.id)) {
    throw new Error('Provide an HTTPS origin, news or issue, and a civic record ID.');
  }
  const collection = config.kind === 'news' ? 'news' : 'issues';
  return new URL('/api/' + collection + '/' + config.id, origin);
}

export async function observePublication(config, fetcher = fetch, now = Date.now) {
  const url = route(config);
  const startedAt = new Date(now()).toISOString();
  let state = 'unavailable';
  let digest = null;
  let status = null;
  try {
    const response = await fetcher(url, { headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(8_000) });
    status = response.status;
    if (response.headers.get('content-type')?.includes('application/json')) {
      const body = await response.json();
      const key = config.kind === 'news' ? 'article' : 'issue';
      if (status === 200 && body?.[key]?.id === config.id) {
        digest = contentDigest(body[key]);
        state = 'visible';
      } else if (status === 404 && body?.error === (config.kind === 'news' ? 'This story is unavailable.' : 'This issue guide is unavailable.')) {
        state = 'absent';
      }
    }
  } catch {
    // An outage, redirect, or malformed payload provides no visibility evidence.
  }
  return { url: url.href, startedAt, observedAt: new Date(now()).toISOString(), status, state, digest };
}

export function scorePublicationLag(config, observations) {
  const url = route(config);
  const approved = Date.parse(config.approvedAt);
  const expected = config.expectedDigest ?? null;
  const previous = config.previousDigest;
  const validDigest = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  if (!Number.isFinite(approved) || !validDigest(previous) || (expected !== null && (!validDigest(expected) || previous === expected))) {
    throw new Error('Provide the editorial decision time, previous digest, and a distinct expected digest for a correction.');
  }
  let baseline = false;
  let firstSeen = null;
  let reverted = false;
  for (const row of [...observations].sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt))) {
    const started = Date.parse(row.startedAt);
    const time = Date.parse(row.observedAt);
    if (row.url !== url.href || !Number.isFinite(started) || !Number.isFinite(time) || started > time) {
      throw new Error('Invalid probe time or mismatched deployment and record.');
    }
    if (time < approved) {
      if (row.state === 'visible' && row.status === 200 && row.digest === previous) baseline = true;
      continue;
    }
    if (started < approved) continue;
    const visible = row.state === 'visible' && row.status === 200;
    const matched = expected === null ? row.state === 'absent' && row.status === 404 : visible && row.digest === expected;
    if (firstSeen !== null && (visible || row.state === 'absent') && !matched) reverted = true;
    if (matched && firstSeen === null) firstSeen = time;
  }
  const lagMs = firstSeen === null ? null : firstSeen - approved;
  return { baseline, firstSeenAt: firstSeen === null ? null : new Date(firstSeen).toISOString(), lagMs, reverted,
    meetsTarget: baseline && lagMs !== null && lagMs <= targetMs && !reverted };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, file, observationsFile] = process.argv.slice(2);
  if (!file) throw new Error('Supply digest <record>, observe <config>, or score <config> <observations.jsonl>.');
  const config = JSON.parse(await readFile(file, 'utf8'));
  if (command === 'digest') console.log(contentDigest(config));
  else if (command === 'observe') console.log(JSON.stringify(await observePublication(config)));
  else if (command === 'score' && observationsFile) {
    const rows = (await readFile(observationsFile, 'utf8')).split(/\r?\n/).filter((line) => line.trim()).map((line) => JSON.parse(line));
    const result = scorePublicationLag(config, rows);
    console.log(JSON.stringify(result, null, 2));
    if (!result.meetsTarget) process.exitCode = 1;
  } else throw new Error('Supply observe <config> or score <config> <observations.jsonl>.');
}
