import type { NewsSource } from './news-source.ts';
import { readText } from './news-source.ts';

export type BrowserBinding = {
  quickAction: (action: 'markdown', options: {
    url: string;
    userAgent: string;
    rejectRequestPattern: string[];
    gotoOptions: { waitUntil: 'networkidle2'; timeout: number };
  }) => Promise<Response>;
};

export async function renderMarkdown(binding: BrowserBinding, url: URL, source: NewsSource): Promise<string> {
  // This binding is only called after a policy-permitted direct HTML fetch.
  // Apply the same origin and path allowlist to browser requests and redirects.
  const escaped = (value: string) => value.replace(/[^a-z0-9_-]/gi, '\\$&');
  const path = escaped(source.article_path);
  const suffix = source.article_path.endsWith('/') ? '' : '(?:[?#]|$)';
  const outsideSource = `/^(?!${escaped(url.origin)}${path}${suffix})/i`;
  const response = await binding.quickAction('markdown', {
    url: url.href,
    userAgent: 'VOICEPulseNews',
    rejectRequestPattern: [outsideSource],
    gotoOptions: { waitUntil: 'networkidle2', timeout: 10_000 },
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    if (response.status >= 500 || response.status === 429) throw new Error('Browser Run is unavailable.');
    return '';
  }
  const body = await readText(response, 50_000);
  if (!response.headers.get('Content-Type')?.includes('application/json')) return body;
  const payload = JSON.parse(body) as { success?: boolean; result?: string };
  return payload.success && typeof payload.result === 'string' ? payload.result : '';
}
