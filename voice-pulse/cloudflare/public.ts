import { handleWebApi, json, notFound } from '../server/web-api.ts';
import { newsApi } from './news-api.ts';
import { publishedIssuesApi } from './published-issues.ts';
import { publishedNewsApi } from './published-news.ts';

type Env = { ASSETS: Fetcher; ACCOUNT_APP?: Fetcher } & ({ PUBLISHED_DB: D1Database; DB?: never } | { DB: D1Database; PUBLISHED_DB?: never });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.hostname === 'www.voicepulse.us') {
      url.protocol = 'https:';
      url.hostname = 'voicepulse.us';
      url.port = '';
      return Response.redirect(url.toString(), 308);
    }
    const pathname = url.pathname;
    if (!env.ACCOUNT_APP && (pathname === '/helper' || pathname === '/helper/')) {
      return new Response(null, {
        status: 302,
        headers: { Location: 'https://helper.voicepulse.us/helper', 'Cache-Control': 'no-store' },
      });
    }
    if (pathname === '/review' || pathname.startsWith('/review/')) return notFound();
    if (env.ACCOUNT_APP && (pathname === '/api/ai' || pathname.startsWith('/api/ai/'))) {
      // Keep the original origin for CSRF checks; only the AI gateway receives this session.
      return env.ACCOUNT_APP.fetch(request);
    }
    if (pathname !== '/api' && !pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

    try {
      const news = env.PUBLISHED_DB ? publishedNewsApi(env.PUBLISHED_DB) : newsApi(env.DB);
      const issues = env.PUBLISHED_DB ? publishedIssuesApi(env.PUBLISHED_DB) : {};
      return await handleWebApi(request, { ...news, ...issues, ai: { mode: 'disabled' } });
    } catch {
      return json({ error: 'Civic content is temporarily unavailable.' }, 503);
    }
  },
} satisfies ExportedHandler<Env>;
