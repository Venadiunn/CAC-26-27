import type { Article } from '../types/index.ts';

const example = 'In this example, a city department will present a proposed bus stop accessibility plan at a public meeting.';

export const previewNews: Article[] = [
  {
    id: 'preview-bus-stop-access',
    title: 'Preview fixture: Bus stop accessibility',
    sourceName: 'Fictional city bulletin · Test fixture',
    sourceUrl: 'https://example.com/',
    canonicalUrl: 'https://example.com/',
    publishedAt: '2026-10-12T00:00:00.000Z',
    excerpt: example,
    jurisdictions: ['Missouri'],
    tags: ['Education'],
    evidence: [{ kind: 'civic_event', text: example, start: 0, end: example.length }],
    relatedIssueIds: ['education-school-transportation-access'],
  },
];

export function getPreviewArticle(id: string): Article | undefined {
  return previewNews.find((article) => article.id === id);
}
