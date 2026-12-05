import { readFile, writeFile } from 'node:fs/promises';

const target = process.argv[2];
if (!['public', 'review', 'pilot'].includes(target)) throw new Error('Choose public, review, or pilot.');

const env = process.env;
const databaseId = env.VOICE_PULSE_DB_ID ?? '';
if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(databaseId) || databaseId.startsWith('00000000-0000-')) {
  throw new Error('Set VOICE_PULSE_DB_ID to the provisioned voice-pulse-news D1 database ID in Workers Builds or your local terminal environment.');
}

const template = new URL('../wrangler.jsonc', import.meta.url);
const config = JSON.parse(await readFile(template, 'utf8'));
config.d1_databases[0].database_id = databaseId;
config.env.pilot.d1_databases[0].database_id = databaseId;

if (target !== 'public') {
  const account = env.CLOUDFLARE_ACCOUNT_ID ?? '';
  const issuer = env.VOICE_PULSE_ACCESS_ORIGIN ?? '';
  const audience = env.VOICE_PULSE_ACCESS_AUD ?? '';
  const reviewers = env.VOICE_PULSE_REVIEWERS ?? '';
  if (!/^[0-9a-f]{32}$/.test(account) || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)
    || !/^[a-z0-9_-]{32,128}$/i.test(audience) || !reviewers.split(',').every((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) {
    throw new Error('Set CLOUDFLARE_ACCOUNT_ID, VOICE_PULSE_ACCESS_ORIGIN, VOICE_PULSE_ACCESS_AUD, and VOICE_PULSE_REVIEWERS.');
  }
  config.account_id = account;
  Object.assign(config.env.pilot.vars, {
    CF_ACCOUNT_ID: account,
    CF_ACCESS_TEAM_ORIGIN: issuer,
    CF_ACCESS_AUD: audience,
    REVIEWER_EMAILS: reviewers,
    LIVE_AI_ENABLED: target === 'pilot' && env.VOICE_PULSE_ENABLE_LIVE_AI === 'true' ? 'true' : 'false',
    NEWS_INGESTION_ENABLED: env.VOICE_PULSE_ENABLE_INGESTION === 'true' ? 'true' : 'false',
    NEWS_DISCOVERY_ENABLED: env.VOICE_PULSE_ENABLE_DISCOVERY === 'true' ? 'true' : 'false',
    NEWS_EXTRACTION_ENABLED: target === 'pilot' && env.VOICE_PULSE_ENABLE_EXTRACTION === 'true' ? 'true' : 'false',
    EXTRACTION_PROMPT_JSON: env.VOICE_PULSE_PROMPT_JSON === 'true' ? 'true' : 'false',
    EXTRACTOR_REVISION: env.VOICE_PULSE_EXTRACTOR_REVISION ?? '1',
  });
  if (target === 'review') {
    for (const field of ['containers', 'durable_objects', 'exports', 'browser']) delete config.env.pilot[field];
  }
}

await writeFile(new URL('../wrangler.release.json', import.meta.url), JSON.stringify(config, null, 2) + '\n');
console.log(`Prepared the ${target} Wrangler configuration.`);
