import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const interval = 15 * 60_000;
const minimumSlots = 14 * 24 * 4;

export function scoreAvailability(config, observations) {
  const from = Date.parse(config.from);
  const until = Date.parse(config.until);
  const paths = ['/api/news', '/api/news/' + config.storyId, '/api/issues/' + config.issueId];
  if (!Number.isFinite(from) || !Number.isFinite(until) || from % interval || until % interval || until <= from
    || until - from > 31 * 24 * 60 * 60_000) throw new Error('Choose a window of up to 31 days on UTC quarter-hour boundaries.');
  const slots = new Map();
  for (const row of observations) {
    if (row.origin !== new URL(config.origin).origin) throw new Error('A probe used a different deployment.');
    const time = Date.parse(row.scheduledAt ?? row.startedAt);
    const started = Date.parse(row.startedAt);
    if (!Number.isFinite(started) || row.scheduledAt && (time % interval || started < time || started >= time + interval)) {
      throw new Error('A scheduled observation started outside its assigned quarter-hour.');
    }
    if (!Number.isFinite(time) || time < from || time >= until) throw new Error('A probe is outside the observation window.');
    const slot = Math.floor((time - from) / interval);
    if (slots.has(slot)) throw new Error('Multiple observations exist in a single quarter-hour slot.');
    const checks = new Map();
    for (const check of row.results) {
      if (!paths.includes(check.path) || checks.has(check.path) || typeof check.ok !== 'boolean'
        || !Number.isFinite(check.elapsedMs) || check.elapsedMs < 0) throw new Error('Invalid or duplicate route check.');
      checks.set(check.path, check.ok && check.status === 200);
    }
    slots.set(slot, checks);
  }
  const expectedSlots = (until - from) / interval;
  const routes = Object.fromEntries(paths.map((path) => {
    const successes = [...slots.values()].filter((checks) => checks.get(path)).length;
    return [path, { successes, scheduled: expectedSlots, rate: successes / expectedSlots }];
  }));
  const successfulSlots = [...slots.values()].filter((checks) => paths.every((path) => checks.get(path))).length;
  return {
    expectedSlots, observedSlots: slots.size, missingSlots: expectedSlots - slots.size, successfulSlots,
    successfulSlotRate: successfulSlots / expectedSlots, routes,
    meetsAvailabilityTarget: expectedSlots >= minimumSlots && successfulSlots / expectedSlots >= 0.995,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [configFile, dataFile] = process.argv.slice(2);
  if (!configFile || !dataFile) throw new Error('Supply the probe configuration and JSON Lines observation files.');
  const [settings, data] = await Promise.all([readFile(configFile, 'utf8'), readFile(dataFile, 'utf8')]);
  const rows = data.split(/\r?\n/).filter((line) => line.trim()).map((line) => JSON.parse(line));
  console.log(JSON.stringify(scoreAvailability(JSON.parse(settings), rows), null, 2));
}
