import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export function failureCategory(error) {
  const code = error?.cause?.code ?? error?.code ?? '';
  if (/CERT|TLS|SSL|VERIFY|SELF_SIGNED/.test(code)) return 'tls';
  if (/ENOTFOUND|EAI_AGAIN/.test(code)) return 'dns';
  if (/TIMEOUT|TIMEDOUT/.test(code) || /Timeout|Abort/.test(error?.name ?? '')) return 'timeout';
  return 'connection';
}

export async function checkRoute(input, expected, fetcher = fetch, maxRedirects = 2) {
  let current = new URL(input);
  const redirects = [];
  try {
    for (let count = 0; count <= maxRedirects; count++) {
      const response = await fetcher(current.href, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
      if ([301, 302, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        await response.body?.cancel();
        if (!location || count === maxRedirects) return { ok: false, category: 'redirect' };
        const next = new URL(location, current);
        if (next.origin !== 'https://voicepulse.us' && next.origin !== 'https://www.voicepulse.us') return { ok: false, category: 'redirect' };
        redirects.push(response.status); current = next; continue;
      }
      const contentType = response.headers.get('content-type') ?? '';
      const body = expected.body ? await response.text() : '';
      if (!expected.body) await response.body?.cancel();
      const ok = response.status === expected.status && current.href === expected.url
        && (!expected.requireRedirect || redirects.includes(expected.requireRedirect))
        && (!expected.type || contentType.includes(expected.type)) && (!expected.body || body.includes(expected.body));
      return { ok, category: ok ? null : 'http', status: response.status, redirects, body };
    }
  } catch (error) { return { ok: false, category: failureCategory(error) }; }
}

export async function checkSecureAccess(fetcher = fetch) {
  const config = JSON.parse(await readFile(new URL('../ops/secure-access.json', import.meta.url)));
  const results = [];
  const paths = ['/', '/auth?next=%2Fhelper', '/verify-email', '/complete-account', '/forgot-password', '/reset-password', '/story/security-route-check', '/api/news?limit=1'];
  for (const path of paths) {
    for (const origin of ['http://voicepulse.us', 'https://voicepulse.us', 'http://www.voicepulse.us', 'https://www.voicepulse.us']) {
      const r = await checkRoute(origin + path, { url: config.canonicalOrigin + path, status: 200,
        type: path.startsWith('/api/') ? 'application/json' : 'text/html',
        ...(origin.includes('www.') ? { requireRedirect: config.www.statusCode } : {}) }, fetcher, config.maxRedirects);
      results.push({ check: origin + path, ...r, body: undefined });
    }
  }
  const page = await checkRoute(config.canonicalOrigin + '/', { url: config.canonicalOrigin + '/', status: 200, body: '<html' }, fetcher);
  const asset = page.body?.match(/<script[^>]+src=["']([^"']+\.js(?:\?[^"']*)?)["']/i)?.[1];
  if (asset) {
    const url = new URL(asset, config.canonicalOrigin);
    if (url.origin !== config.canonicalOrigin) results.push({ check: 'static-asset', ok: false, category: 'asset-origin' });
    else results.push({ check: 'static-asset', ...await checkRoute(url.href, { url: url.href, status: 200, type: 'javascript' }, fetcher), body: undefined });
  } else results.push({ check: 'static-asset', ok: false, category: 'missing-asset' });
  for (const origin of [config.canonicalOrigin, config.helperOrigin]) {
    for (const [path, status, type] of [['/auth', 200, 'text/html'], ['/api/ai/usage', 401, 'application/json'], ['/api/review/news', 404, 'application/json']]) {
      results.push({ check: origin + path, ...await checkRoute(origin + path, { url: origin + path, status, type }, fetcher), body: undefined });
    }
  }
  return { checkedAt: new Date().toISOString(), ok: results.every(r => r.ok), results };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await checkSecureAccess();
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.ok ? 0 : 1;
}
