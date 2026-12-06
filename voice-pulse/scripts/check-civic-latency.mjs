import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { civicProbeRoutes, probeCivicRoute } from './probe-civic-release.mjs';

const slotsPerRegion = 6_000;
const intervalMs = 100;
const maxDelayMs = 99;

function loadSettings(config) {
  const { origin, checks } = civicProbeRoutes(config);
  const start = Date.parse(config.startAt);
  if (!Number.isFinite(start) || !Array.isArray(config.regions) || config.regions.length !== 2
    || new Set(config.regions).size !== 2 || config.regions.some((region) => typeof region !== 'string' || !region.trim())) {
    throw new Error('Supply a shared startAt timestamp and two distinct runner regions.');
  }
  if (['voicepulse.us', 'www.voicepulse.us'].includes(origin.hostname)) {
    throw new Error('Use the isolated staging deployment for the load check.');
  }
  return { origin, checks, start };
}

async function collect(config, region) {
  const { origin, checks, start } = loadSettings(config);
  const regionIndex = config.regions.indexOf(region);
  if (regionIndex === -1 || start - Date.now() < 10_000 || start - Date.now() > 300_000) {
    throw new Error('Use a configured region and choose a start time 10 seconds to five minutes ahead.');
  }
  await delay(Math.max(0, start - Date.now() - 9_000));
  const warm = await Promise.all(checks.map((check) => probeCivicRoute(origin, check)));
  if (!warm.every(({ ok }) => ok)) throw new Error('The staging routes failed the preflight check.');

  const rows = [];
  const pending = [];
  for (let slot = 0; slot < slotsPerRegion; slot++) {
    const due = start + slot * intervalMs + regionIndex * 50;
    while (Date.now() < due) await delay(due - Date.now());
    const delayMs = Date.now() - due;
    if (delayMs > maxDelayMs) continue;
    const check = checks[(slot + regionIndex) % checks.length];
    pending.push(probeCivicRoute(origin, check).then((row) => rows.push({ slot, delayMs, ...row })));
  }
  await Promise.all(pending);
  return { origin: origin.origin, startAt: new Date(start).toISOString(), region, rows };
}

export function scoreLatency(config, runs) {
  const { origin, checks, start } = loadSettings(config);
  if (runs.length !== 2 || new Set(runs.map(({ region }) => region)).size !== 2) {
    throw new Error('Supply one result from each configured region.');
  }
  const byRegion = new Map();
  const aggregate = [];
  for (const run of runs) {
    const regionIndex = config.regions.indexOf(run.region);
    if (regionIndex === -1 || run.origin !== origin.origin || Date.parse(run.startAt) !== start) {
      throw new Error('Runner regions, deployment, and test windows must match the configuration.');
    }
    const samples = new Map();
    for (const row of run.rows) {
      if (!Number.isInteger(row.slot) || row.slot < 0 || row.slot >= slotsPerRegion || samples.has(row.slot)
        || !Number.isInteger(row.delayMs) || row.delayMs < 0 || row.delayMs > maxDelayMs
        || row.path !== checks[(row.slot + regionIndex) % checks.length][0]
        || !Number.isFinite(row.elapsedMs) || row.elapsedMs < 0 || typeof row.ok !== 'boolean') {
        throw new Error('Invalid or duplicate request sample.');
      }
      samples.set(row.slot, row.ok && row.status === 200 ? row.elapsedMs : Infinity);
    }
    const values = Array.from({ length: slotsPerRegion }, (_, slot) => samples.get(slot) ?? Infinity);
    aggregate.push(...values);
    const result = summarize(values);
    byRegion.set(run.region, { ...result, sent: samples.size });
  }
  const result = summarize(aggregate);
  return {
    ...result, regions: Object.fromEntries(byRegion),
    meetsLatencyTarget: result.p95Ms !== null && result.p95Ms <= 500
      && [...byRegion.values()].every(({ sent }) => sent === slotsPerRegion),
  };
}

function summarize(values) {
  const successful = values.filter(Number.isFinite).length;
  const sorted = values.toSorted((left, right) => left - right);
  const p95 = sorted[Math.ceil(values.length * 0.95) - 1];
  return { scheduled: values.length, successful, successRate: successful / values.length, p95Ms: Number.isFinite(p95) ? p95 : null };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, configPath, ...args] = process.argv.slice(2);
  if (!configPath || !(mode === 'collect' && args.length === 1 || mode === 'score' && args.length === 2)) {
    throw new Error('Use collect <config> <region> or score <config> <first-run> <second-run>.');
  }
  const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));
  const config = await readJson(configPath);
  const result = mode === 'collect' ? await collect(config, args[0])
    : scoreLatency(config, await Promise.all(args.map(readJson)));
  console.log(JSON.stringify(result));
  if (mode === 'score' && !result.meetsLatencyTarget) process.exitCode = 1;
}
