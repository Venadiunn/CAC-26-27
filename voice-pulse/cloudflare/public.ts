import { handleWebApi, json, notFound } from '../server/web-api.ts';
import { newsApi } from './news-api.ts';

type Env = { ASSETS: Fetcher; DB: D1Database };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const pathname = new URL(request.url).pathname;
    if (pathname === '/review' || pathname.startsWith('/review/')) return notFound();
    if (pathname !== '/api' && !pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

    try {
      return await handleWebApi(request, { ...newsApi(env.DB), ai: { mode: 'disabled' } });
    } catch {
      return json({ error: 'Civic news is temporarily unavailable.' }, 503);
    }
  },
} satisfies ExportedHandler<Env>;
