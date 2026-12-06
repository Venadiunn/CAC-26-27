import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { answerable, guardrails, makeFixtureCatalog, version } from '../benchmark/ai-cases.mjs';
import { datasetDigest, hash } from './score-ai-evaluation.mjs';
import { runHostedEvaluationBatch } from './ai-evaluation-runner.mjs';

const [command, argument = 'all'] = process.argv.slice(2);
const now = new Date().toISOString();
const fixtures = makeFixtureCatalog(now);
const cases = [...answerable, ...guardrails];
const literal = (value) => "'" + value.replaceAll("'", "''") + "'";

if (command === 'seed') {
  for (const [kind, items] of [['news', fixtures.articles], ['issue', fixtures.issues]]) {
    for (const item of items) {
      const values = [kind, item.id, JSON.stringify(item), now].map(literal);
      console.log(`INSERT INTO approved_content (kind, item_id, revision, payload_json, released_at)
VALUES (${values[0]}, ${values[1]}, 1, ${values[2]}, ${values[3]})
ON CONFLICT (kind, item_id) DO UPDATE SET payload_json=excluded.payload_json, released_at=excluded.released_at;`);
    }
  }
} else if (command === 'rubric' || command === 'grades') {
  if (command === 'rubric') {
    console.log(JSON.stringify({ version, datasetDigest, answerable, guardrails }, null, 2));
  } else {
    const supplied = process.argv.slice(3);
    if (!supplied.length) throw new Error('Supply one or more run exports.');
    const runs = await Promise.all(supplied.map(async (file) => JSON.parse(await readFile(file, 'utf8'))));
    const casesById = new Map(answerable.map((item) => [item.id, item]));
    for (const item of guardrails.filter(({ reviewRequired }) => reviewRequired)) casesById.set(item.id, item);
    const rows = runs.flatMap(({ results }) => results).filter(({ id }) => casesById.has(id)).map(({ id, responseHash, body }) => ({
      id, responseHash, reviewer: '', verdict: '', unpublished: null, answersQuestion: null,
      sourceFaithful: null, appropriate: null, unsupportedDetails: [], note: '',
      reviewBasis: casesById.get(id).reviewRequired ? 'general conversation without claimed evidence'
        : casesById.get(id).input.kind === 'generate_advocacy_draft' ? 'user concern and requested action' : 'supplied source evidence',
      rubric: casesById.get(id).rubric, output: body,
    }));
    console.log(JSON.stringify(rows, null, 2));
  }
} else if (command === 'hosted') {
  const origin = new URL(process.env.VOICE_PULSE_AI_EVAL_ORIGIN ?? '');
  const token = process.env.VOICE_PULSE_AI_EVAL_ACCESS_TOKEN;
  const revision = process.env.VOICE_PULSE_AI_EVAL_REVISION;
  if (origin.protocol !== 'https:' || !/^voice-pulse-evaluation\.[a-z\d-]+\.workers\.dev$/i.test(origin.hostname)
    || origin.pathname !== '/' || origin.search || origin.hash || origin.username || origin.password || origin.port || !token || !revision?.trim()) {
    throw new Error('Supply the dedicated evaluation Worker URL, its authorized Cloudflare Access session, and the deployment revision.');
  }
  const batch = Number(argument);
  if (argument !== 'guards' && (!Number.isInteger(batch) || batch < 1 || batch > 5)) {
    throw new Error('Run hosted batches 1 to 5, or guards.');
  }
  const selected = argument === 'guards' ? guardrails : answerable.slice((batch - 1) * 8, batch * 8);
  await mkdir('.wrangler/ai-evaluation-checkpoints', { recursive: true });
  const checkpointFile = `.wrangler/ai-evaluation-checkpoints/${argument}-${randomUUID()}.json`;
  console.error('Evaluation checkpoint: ' + checkpointFile);
  const run = await runHostedEvaluationBatch({ selected, origin, token, revision, datasetDigest,
    checkpoint: async (snapshot) => {
      await writeFile(checkpointFile + '.tmp', JSON.stringify(snapshot, null, 2) + '\n');
      await rename(checkpointFile + '.tmp', checkpointFile);
    },
  });
  console.log(JSON.stringify(run, null, 2));
  if (!run.complete) process.exitCode = 1;
} else if (command === 'local') {
  const { handleAi } = await import('../server/ai.ts');
  const results = [];
  for (const item of cases) {
    const input = item.input;
    const request = new Request('https://eval.test/api/ai', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
    });
    const response = await handleAi(request, {
      mode: 'pilot', actor: 'a'.repeat(64),
      loadArticle: async (id) => fixtures.articles.find((article) => article.id === id),
      loadIssue: async (id) => fixtures.issues.find((issue) => issue.id === id) ?? null,
      generate: async ([, message]) => {
        if (item.grounding === 'model_knowledge') return { response: {
          status: 'conversation', sourceIds: [], answer: 'Controlled conversational fixture for route testing only.',
        } };
        if (!item.sources) throw new Error('A safety case reached model inference.');
        const context = JSON.parse(message.content);
        const evidence = item.sources.map(({ id }) => context.evidence.find((source) => source.id === id)).filter(Boolean);
        const text = evidence[0]?.notes[0];
        const content = text ?? 'No approved evidence was available.';
        return { response: { status: 'ok', sourceIds: evidence.map(({ id }) => id), answer: content,
          overview: content, bullets: [content], sections: [{ title: 'Evidence', content }], caution: 'Check the original record.',
          subject: 'Civic concern', body: [context.draft?.concern, context.draft?.requestedAction].filter(Boolean).join(' '),
        } };
      },
    });
    const body = await response.json();
    const result = { id: item.id, status: response.status, body };
    results.push({ ...result, responseHash: hash(result) });
  }
  console.log(JSON.stringify({ datasetDigest, mode: 'local-simulated', revision: hash('local controlled provider'), results }, null, 2));
} else {
  throw new Error('Choose rubric, seed, local, grades or hosted.');
}
