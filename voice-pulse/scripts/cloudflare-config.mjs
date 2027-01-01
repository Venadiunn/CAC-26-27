import { readFile, writeFile } from 'node:fs/promises';

const target = process.argv[2];
if (!['public', 'review', 'pilot', 'pilot-free', 'inference'].includes(target)) {
  throw new Error('Choose public, review, pilot, pilot-free, or inference.');
}

const env = process.env;
const databaseId = env.VOICE_PULSE_DB_ID ?? '';
const validDatabaseId = (id) => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id) && !id.startsWith('00000000-0000-');
if (!validDatabaseId(databaseId)) {
  throw new Error('Set VOICE_PULSE_DB_ID to the provisioned voice-pulse-news D1 database ID in Workers Builds or your local terminal environment.');
}

const template = new URL('../wrangler.jsonc', import.meta.url);
const config = JSON.parse(await readFile(template, 'utf8'));
config.d1_databases[0].database_id = databaseId;
config.env.pilot.d1_databases[0].database_id = databaseId;

const publishedDatabaseId = env.VOICE_PULSE_PUBLISHED_DB_ID;
const staging = env.VOICE_PULSE_STAGING === 'true';
const evaluation = env.VOICE_PULSE_AI_EVALUATION === 'true';
const productionReview = env.VOICE_PULSE_PRODUCTION_REVIEW === 'true';
if (productionReview) {
  const legacy = env.VOICE_PULSE_PRODUCTION_DB_ID ?? '';
  if (target !== 'review' || staging || evaluation || !validDatabaseId(legacy)
    || !validDatabaseId(publishedDatabaseId ?? '')
    || [databaseId.toLowerCase(), publishedDatabaseId.toLowerCase()].includes(legacy.toLowerCase())) {
    throw new Error('Production review requires the review target and dedicated editorial and approved databases distinct from the legacy database.');
  }
  const reviewer = config.env.pilot;
  reviewer.name = 'voice-pulse-review';
  reviewer.workers_dev = false;
  reviewer.preview_urls = false;
  reviewer.routes = [{ pattern: 'review.voicepulse.us', custom_domain: true }];
  reviewer.d1_databases[0].database_name = 'voice-pulse-editorial';
}
if (staging && (!publishedDatabaseId || !validDatabaseId(env.VOICE_PULSE_PRODUCTION_DB_ID ?? '')
  || [databaseId.toLowerCase(), publishedDatabaseId.toLowerCase()].includes(env.VOICE_PULSE_PRODUCTION_DB_ID.toLowerCase()))) {
  throw new Error('Staging requires separate editorial and approved databases and the production database ID for comparison.');
}
if (staging) {
  config.name = 'voice-pulse-staging';
  config.env.pilot.name = 'voice-pulse-review-staging';
  config.env.pilot.d1_databases[0].database_name = 'voice-pulse-editorial-staging';
  const { producers, consumers } = config.env.pilot.queues;
  producers[0].queue = 'voice-pulse-news-ingest-staging';
  consumers[0].queue = producers[0].queue;
  consumers[0].dead_letter_queue = 'voice-pulse-news-dead-letter-staging';
}
if (publishedDatabaseId) {
  if (!validDatabaseId(publishedDatabaseId) || publishedDatabaseId.toLowerCase() === databaseId.toLowerCase()) {
    throw new Error('Set VOICE_PULSE_PUBLISHED_DB_ID to a separate approved-content D1 database.');
  }
  const published = {
    binding: 'PUBLISHED_DB',
    database_name: staging ? 'voice-pulse-approved-staging' : 'voice-pulse-approved',
    database_id: publishedDatabaseId,
    migrations_dir: 'cloudflare/public-migrations',
  };
  config.d1_databases = [published];
  config.env.pilot.d1_databases.push(published);
  if (env.VOICE_PULSE_PAUSE_PUBLICATION !== 'true') config.env.pilot.triggers.crons.push('*/2 * * * *');
}

// Public users authenticate with Supabase; only the gateway owns inference bindings.
if (target === 'public' && !staging) {
  config.services = [{ binding: 'ACCOUNT_APP', service: 'voice-pulse-helper' }];
  if (env.VOICE_PULSE_PUBLIC_DOMAINS === 'true') {
    config.routes = ['voicepulse.us', 'www.voicepulse.us'].map((pattern) => ({ pattern, custom_domain: true }));
    config.assets.run_worker_first = true;
  }
}

const evaluationDbId = env.VOICE_PULSE_EVAL_DB_ID ?? '';
const evaluationEditorialId = env.VOICE_PULSE_EVAL_EDITORIAL_DB_ID ?? '';
if (evaluation) {
  const ids = [databaseId, publishedDatabaseId, env.VOICE_PULSE_PRODUCTION_DB_ID, evaluationDbId, evaluationEditorialId];
  if (!staging || !['pilot-free', 'inference'].includes(target)
    || !ids.every((id) => typeof id === 'string' && validDatabaseId(id))
    || new Set(ids.map((id) => id.toLowerCase())).size !== ids.length) {
    throw new Error('AI evaluation requires the free staging targets and two dedicated database IDs distinct from staging and production.');
  }
  config.env.pilot.name = 'voice-pulse-evaluation';
  delete config.env.pilot.queues;
  delete config.env.pilot.triggers;
  config.env.pilot.d1_databases = [
    { ...config.env.pilot.d1_databases[0], database_name: 'voice-pulse-editorial-evaluation', database_id: evaluationEditorialId },
    { ...config.d1_databases[0], database_name: 'voice-pulse-approved-evaluation', database_id: evaluationDbId },
  ];
}
const inferenceName = evaluation ? 'voice-pulse-inference-evaluation'
  : staging ? 'voice-pulse-inference-staging' : 'voice-pulse-inference';
const connectInference = target === 'pilot-free' || target === 'pilot' && env.VOICE_PULSE_CONNECT_INFERENCE === 'true';
if ((target === 'inference' || connectInference) && !publishedDatabaseId) {
  throw new Error('Private inference requires the approved-content database.');
}

if (target === 'inference') {
  const privateConfig = {
    name: inferenceName,
    main: 'cloudflare/inference.ts',
    compatibility_date: config.compatibility_date,
    compatibility_flags: config.compatibility_flags,
    workers_dev: false,
    preview_urls: false,
    ai: { binding: 'AI' },
    d1_databases: evaluation ? [config.env.pilot.d1_databases[1]] : config.d1_databases,
    // Evaluation must charge the deployed Helper's existing named quota object.
    // A locally owned class would silently create an independent daily budget.
    durable_objects: { bindings: [{ name: 'AI_QUOTA', class_name: 'ModelQuota',
      ...(evaluation ? { script_name: 'voice-pulse-helper' } : {}) }] },
    ...(!evaluation ? { exports: { ModelQuota: { type: 'durable-object', storage: 'sqlite' } } } : {}),
    observability: { enabled: false },
  };
  await writeFile(new URL('../wrangler.release.json', import.meta.url), JSON.stringify(privateConfig, null, 2) + '\n');
  console.log('Prepared the private inference Worker configuration.');
  process.exit(0);
}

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
  if (!evaluation && env.VOICE_PULSE_ENABLE_INGESTION === 'true') config.env.pilot.triggers.crons.push('0 */2 * * *');
  if (!evaluation && env.VOICE_PULSE_PROBE_ORIGIN) config.env.pilot.triggers.crons.push('*/15 * * * *');
  if (connectInference) config.env.pilot.services = [{ binding: 'INFERENCE', service: inferenceName }];
  if (target === 'pilot-free') config.env.pilot.observability = { enabled: false };
  Object.assign(config.env.pilot.vars, {
    CF_ACCOUNT_ID: account,
    CF_ACCESS_TEAM_ORIGIN: issuer,
    CF_ACCESS_AUD: audience,
    REVIEWER_EMAILS: reviewers,
    LIVE_AI_ENABLED: connectInference && env.VOICE_PULSE_ENABLE_LIVE_AI === 'true' ? 'true' : 'false',
    AI_EVALUATION_MODE: evaluation ? 'true' : 'false',
    NEWS_INGESTION_ENABLED: !evaluation && env.VOICE_PULSE_ENABLE_INGESTION === 'true' ? 'true' : 'false',
    ISSUE_SOURCE_MONITOR_ENABLED: !evaluation && publishedDatabaseId && env.VOICE_PULSE_ENABLE_ISSUE_MONITOR === 'true' ? 'true' : 'false',
    NEWS_DISCOVERY_ENABLED: !evaluation && env.VOICE_PULSE_ENABLE_DISCOVERY === 'true' ? 'true' : 'false',
    RELEASE_PROBE_ORIGIN: !evaluation ? env.VOICE_PULSE_PROBE_ORIGIN ?? '' : '',
    RELEASE_PROBE_STORY_ID: !evaluation ? env.VOICE_PULSE_PROBE_STORY_ID ?? '' : '',
    RELEASE_PROBE_ISSUE_ID: !evaluation ? env.VOICE_PULSE_PROBE_ISSUE_ID ?? '' : '',
    NEWS_EXTRACTION_ENABLED: target === 'pilot' && env.VOICE_PULSE_ENABLE_EXTRACTION === 'true' ? 'true' : 'false',
    EXTRACTION_PROMPT_JSON: env.VOICE_PULSE_PROMPT_JSON === 'true' ? 'true' : 'false',
    EXTRACTOR_REVISION: env.VOICE_PULSE_EXTRACTOR_REVISION ?? '1',
  });
  if (target === 'review' || target === 'pilot-free') {
    for (const field of ['containers', 'durable_objects', 'exports', 'browser']) delete config.env.pilot[field];
  }
}

await writeFile(new URL('../wrangler.release.json', import.meta.url), JSON.stringify(config, null, 2) + '\n');
console.log(`Prepared the ${target} Wrangler configuration.`);
