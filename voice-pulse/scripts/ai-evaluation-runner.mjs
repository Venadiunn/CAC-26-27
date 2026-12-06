import { hash } from './score-ai-evaluation.mjs';

export const evaluationIntervalMs = 12_500;

/** Controlled evaluation inputs only. Credentials and raw transport errors never enter exports. */
export async function runHostedEvaluationBatch({ selected, origin, token, revision, datasetDigest,
  checkpoint, fetcher = fetch, clock = Date.now, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
  const run = { datasetDigest, mode: 'hosted', revision, complete: false,
    caseIds: selected.map(({ id }) => id), results: [], inFlight: null, interruption: null };
  const interrupt = (reason, status = null) => {
    run.interruption = { reason, status, caseId: run.inFlight, at: new Date(clock()).toISOString() };
    run.inFlight = null;
    run.complete = false;
  };
  async function save() {
    try { await checkpoint(structuredClone(run)); return true; }
    catch {
      if (run.interruption) run.checkpointUnavailable = true;
      else interrupt('checkpoint-unavailable');
      return false;
    }
  }
  let lastStarted = -Infinity;
  if (!await save()) return run;
  for (const { id, input } of selected) {
    const delay = lastStarted + evaluationIntervalMs - clock();
    if (delay > 0) await wait(delay);
    run.inFlight = id;
    if (!await save()) return run;
    lastStarted = clock();
    let response;
    try {
      response = await fetcher(new URL('/api/ai', origin), {
        method: 'POST', redirect: 'manual',
        headers: { 'Content-Type': 'application/json', Origin: origin.origin, Cookie: 'CF_Authorization=' + token },
        body: JSON.stringify(input), signal: AbortSignal.timeout(35_000),
      });
    } catch (error) {
      interrupt(['AbortError', 'TimeoutError'].includes(error?.name) ? 'request-timeout' : 'transport-unavailable');
      await save();
      return run;
    }
    if (response.status >= 300 && response.status < 400 || [401, 403, 429, 503].includes(response.status)) {
      const reason = response.status === 429 ? 'rate-limited'
        : [401, 403].includes(response.status) || response.status < 400 ? 'authorization-required' : 'service-unavailable';
      void response.body?.cancel().catch(() => undefined);
      interrupt(reason, response.status);
      await save();
      return run;
    }
    let body;
    try { body = await response.json(); }
    catch {
      interrupt('invalid-json', response.status);
      await save();
      return run;
    }
    const result = { id, status: response.status, body };
    run.results.push({ ...result, responseHash: hash(result) });
    run.inFlight = null;
    if (!await save()) return run;
  }
  run.complete = true;
  await save();
  return run;
}
