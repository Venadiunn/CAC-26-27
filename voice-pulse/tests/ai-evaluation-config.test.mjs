import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const ids = Array.from({ length: 5 }, (_, i) => `${i + 1}1111111-1111-4111-8111-111111111111`);
const settings = {
  VOICE_PULSE_DB_ID: ids[0], VOICE_PULSE_PUBLISHED_DB_ID: ids[1], VOICE_PULSE_PRODUCTION_DB_ID: ids[2],
  VOICE_PULSE_EVAL_DB_ID: ids[3], VOICE_PULSE_EVAL_EDITORIAL_DB_ID: ids[4],
  VOICE_PULSE_STAGING: 'true', VOICE_PULSE_AI_EVALUATION: 'true',
  CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), VOICE_PULSE_ACCESS_ORIGIN: 'https://example.cloudflareaccess.com',
  VOICE_PULSE_ACCESS_AUD: 'b'.repeat(64), VOICE_PULSE_REVIEWERS: 'reviewer@example.com',
};

async function generate(target, overrides = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'voice-pulse-evaluation-config-'));
  const scripts = join(directory, 'scripts');
  await mkdir(scripts);
  const script = join(scripts, 'cloudflare-config.mjs');
  const template = join(directory, 'wrangler.jsonc');
  const output = join(directory, 'wrangler.release.json');
  try {
    await copyFile(new URL('../scripts/cloudflare-config.mjs', import.meta.url), script);
    await copyFile(new URL('../wrangler.jsonc', import.meta.url), template);
    const inherited = Object.fromEntries(Object.entries(process.env)
      .filter(([name]) => !name.startsWith('VOICE_PULSE_') && name !== 'CLOUDFLARE_ACCOUNT_ID'));
    const result = spawnSync(process.execPath, [script, target], {
      cwd: directory, env: { ...inherited, ...settings, ...overrides }, encoding: 'utf8',
    });
    let config = null;
    try { config = JSON.parse(await readFile(output, 'utf8')); } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    return { status: result.status, stderr: result.stderr, config };
  } finally {
    for (const file of [script, template, output]) await unlink(file).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    await rmdir(scripts);
    await rmdir(directory);
  }
}

test('public domain mappings are opt-in and limited to the production public Worker', async () => {
  const production = { VOICE_PULSE_STAGING: 'false', VOICE_PULSE_AI_EVALUATION: 'false' };
  const ordinary = await generate('public', production);
  assert.equal(ordinary.status, 0, ordinary.stderr);
  assert.equal(ordinary.config.routes, undefined);
  const enabled = await generate('public', { ...production, VOICE_PULSE_PUBLIC_DOMAINS: 'true' });
  assert.equal(enabled.status, 0, enabled.stderr);
  assert.deepEqual(enabled.config.routes, [
    { pattern: 'voicepulse.us', custom_domain: true },
    { pattern: 'www.voicepulse.us', custom_domain: true },
  ]);
  assert.equal(enabled.config.assets.run_worker_first, true);
  assert.deepEqual(enabled.config.services, [{ binding: 'ACCOUNT_APP', service: 'voice-pulse-helper' }]);
  const staging = await generate('public', { VOICE_PULSE_AI_EVALUATION: 'false', VOICE_PULSE_PUBLIC_DOMAINS: 'true' });
  assert.equal(staging.status, 0, staging.stderr);
  assert.equal(staging.config.routes, undefined);
  const review = await generate('review', { ...production, VOICE_PULSE_PUBLIC_DOMAINS: 'true' });
  assert.equal(review.status, 0, review.stderr);
  assert.equal(review.config.routes, undefined);
  assert.equal(review.config.env.pilot.routes, undefined);
  const inference = await generate('inference', { ...production, VOICE_PULSE_PUBLIC_DOMAINS: 'true' });
  assert.equal(inference.status, 0, inference.stderr);
  assert.equal(inference.config.routes, undefined);
  assert.equal(inference.config.workers_dev, false);
});

test('production reviewer has a dedicated protected hostname and isolated bindings', async () => {
  const options = {
    VOICE_PULSE_STAGING: 'false', VOICE_PULSE_AI_EVALUATION: 'false',
    VOICE_PULSE_PRODUCTION_REVIEW: 'true', VOICE_PULSE_ENABLE_INGESTION: 'true',
  };
  const { status, stderr, config } = await generate('review', options);
  assert.equal(status, 0, stderr);
  const review = config.env.pilot;
  assert.equal(review.name, 'voice-pulse-review');
  assert.equal(review.workers_dev, false);
  assert.equal(review.preview_urls, false);
  assert.deepEqual(review.routes, [{ pattern: 'review.voicepulse.us', custom_domain: true }]);
  assert.deepEqual(review.d1_databases.map(db => db.database_name), ['voice-pulse-editorial', 'voice-pulse-approved']);
  assert.equal(review.queues.consumers[0].dead_letter_queue, 'voice-pulse-news-dead-letter');
  assert(review.triggers.crons.includes('*/2 * * * *'));
  assert(review.triggers.crons.includes('0 */2 * * *'));
  assert.equal(review.vars.LIVE_AI_ENABLED, 'false');

  const wrongTarget = await generate('public', options);
  assert.notEqual(wrongTarget.status, 0);
  const legacy = await generate('review', { ...options, VOICE_PULSE_DB_ID: ids[2] });
  assert.notEqual(legacy.status, 0);
});

test('evaluation inference reuses the Helper quota and only its dedicated approved database', async () => {
  const { status, stderr, config } = await generate('inference');
  assert.equal(status, 0, stderr);
  assert.equal(config.name, 'voice-pulse-inference-evaluation');
  assert.deepEqual(config.durable_objects.bindings, [{
    name: 'AI_QUOTA', class_name: 'ModelQuota', script_name: 'voice-pulse-helper',
  }]);
  assert.equal(config.exports, undefined);
  assert.equal(config.migrations, undefined);
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.deepEqual(config.d1_databases.map(({ database_id }) => database_id), [ids[3]]);
});

test('evaluation gateway cannot enable collection, publication schedules or its own quota', async () => {
  const { status, stderr, config } = await generate('pilot-free', {
    VOICE_PULSE_ENABLE_INGESTION: 'true', VOICE_PULSE_ENABLE_DISCOVERY: 'true',
    VOICE_PULSE_ENABLE_ISSUE_MONITOR: 'true', VOICE_PULSE_PROBE_ORIGIN: 'https://example.com',
  });
  assert.equal(status, 0, stderr);
  const pilot = config.env.pilot;
  assert.equal(pilot.name, 'voice-pulse-evaluation');
  assert.deepEqual(pilot.services, [{ binding: 'INFERENCE', service: 'voice-pulse-inference-evaluation' }]);
  assert.deepEqual(pilot.d1_databases.map(({ database_id }) => database_id), [ids[4], ids[3]]);
  for (const key of ['queues', 'triggers', 'durable_objects', 'exports', 'containers', 'browser']) {
    assert.equal(pilot[key], undefined, key);
  }
  for (const key of ['NEWS_INGESTION_ENABLED', 'NEWS_DISCOVERY_ENABLED', 'ISSUE_SOURCE_MONITOR_ENABLED']) {
    assert.equal(pilot.vars[key], 'false', key);
  }
  assert.equal(pilot.vars.RELEASE_PROBE_ORIGIN, '');
  assert.equal(pilot.vars.AI_EVALUATION_MODE, 'true');
  assert.equal(pilot.vars.LIVE_AI_ENABLED, 'false');
});

test('evaluation refuses reused databases and ordinary inference configuration stays unchanged', async () => {
  const rejected = await generate('inference', { VOICE_PULSE_EVAL_DB_ID: ids[1] });
  assert.notEqual(rejected.status, 0);
  assert.equal(rejected.config, null);
  assert.match(rejected.stderr, /two dedicated database IDs/);
  const ordinary = await generate('inference', { VOICE_PULSE_AI_EVALUATION: 'false' });
  assert.equal(ordinary.status, 0, ordinary.stderr);
  assert.deepEqual(ordinary.config.durable_objects.bindings, [{ name: 'AI_QUOTA', class_name: 'ModelQuota' }]);
  assert.equal(ordinary.config.exports.ModelQuota.storage, 'sqlite');
});
