import { handlePreviewApi } from '../server/web-api';

export default {
  fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const route = url.searchParams.get('__route');
    const pathname = route && ['/api', '/api/index'].includes(url.pathname) ? '/api/' + route : url.pathname;
    return handlePreviewApi(request, process.env.VERCEL_ENV === 'preview', pathname);
  },
};
