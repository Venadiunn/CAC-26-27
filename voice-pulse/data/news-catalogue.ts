import type { Article } from '../types/index.ts';

export type NewsSort = 'newest' | 'oldest' | 'title';

function searchable(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
}

// Match every search word across the title, summary, publisher, place and topic.
export function selectNews(articles: Article[], query: string, category: string, sort: NewsSort): Article[] {
  const words = searchable(query.trim()).split(/\s+/).filter(Boolean);
  const date = (article: Article) => article.publishedAt ? Date.parse(article.publishedAt) : NaN;
  return articles.filter((article) => {
    if (category && !article.tags.includes(category)) return false;
    const text = searchable([article.title, article.summary, article.excerpt, article.sourceName,
      article.governingBody, ...article.jurisdictions, ...article.tags, ...(article.keyPoints ?? [])].filter(Boolean).join(' '));
    return words.every((word) => text.includes(word));
  }).sort((a, b) => {
    if (sort !== 'title') {
      const aDate = date(a), bDate = date(b);
      // Unknown dates belong at the end in either chronological direction.
      if (Number.isFinite(aDate) !== Number.isFinite(bDate)) return Number.isFinite(aDate) ? -1 : 1;
      if (Number.isFinite(aDate) && aDate !== bDate) return sort === 'oldest' ? aDate - bDate : bDate - aDate;
    }
    return a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
  });
}
