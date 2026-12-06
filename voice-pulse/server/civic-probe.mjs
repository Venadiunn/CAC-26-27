export function civicProbeRoutes(config) {
  const origin = new URL(config.origin);
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.port
    || origin.pathname !== '/' || origin.search || origin.hash) throw new Error('Supply an HTTPS origin with no credentials or path.');
  const validId = (id) => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,119}$/.test(id);
  if (!validId(config.storyId) || !validId(config.issueId)) throw new Error('Supply a published story ID and issue ID.');
  const checks = [
    ['/api/news', (body) => Array.isArray(body?.articles)],
    ['/api/news/' + config.storyId, (body) => body?.article?.id === config.storyId],
    ['/api/issues/' + config.issueId, (body) => body?.issue?.id === config.issueId],
  ];
  return { origin, checks };
}

export async function probeCivicRoute(origin, [path, validate], fetcher = fetch) {
  const start = performance.now();
  let status = null;
  let ok = false;
  try {
    const response = await fetcher(new URL(path, origin), { redirect: 'manual', signal: AbortSignal.timeout(8_000) });
    status = response.status;
    ok = status === 200 && Boolean(response.headers.get('content-type')?.includes('application/json')) && validate(await response.json());
  } catch {
    // Connection, timeout, and invalid JSON failures count as failed checks.
  }
  return { path, status, ok, elapsedMs: performance.now() - start };
}

export async function probeCivicRelease(config, fetcher = fetch) {
  const { origin, checks } = civicProbeRoutes(config);
  const startedAt = new Date().toISOString();
  const results = await Promise.all(checks.map((check) => probeCivicRoute(origin, check, fetcher)));
  return { origin: origin.origin, startedAt, results };
}
