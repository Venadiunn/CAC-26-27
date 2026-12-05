import { issueCatalog, issueCategories } from './issues-data.js';

const actions: Record<string, string[]> = {
  Education: ['budget', 'board meeting', 'public hearing', 'policy'],
  'Mental Health': ['funding', 'public hearing', 'program', 'budget'],
  'Technology and AI': ['policy', 'hearing', 'bill', 'guidance'],
  Environment: ['public notice', 'permit', 'hearing', 'rule'],
  'Government and Civic Engagement': ['public notice', 'hearing', 'ordinance', 'bill'],
};

export function civicIssuePhrases(issue: typeof issueCatalog[number]): string[] {
  return [...new Set([issue.title, ...issue.subtopics, ...issue.keywords])];
}

export function newsSearchQuery(issueId: string, round = 0): string | undefined {
  const issue = issueCatalog.find((item) => item.id === issueId);
  if (!issue) return undefined;
  const phrases = civicIssuePhrases(issue).filter((phrase) => phrase.length >= 8);
  const verbs = actions[issue.category];
  const phrase = phrases[round % phrases.length].replace(/"/g, '');
  return `Missouri "${phrase}" ${verbs[round % verbs.length]}`;
}

export function dailyNewsTopics(day: string) {
  const dayNumber = Math.floor(Date.parse(day) / 86_400_000);
  if (!Number.isFinite(dayNumber) || dayNumber < 0 || new Date(dayNumber * 86_400_000).toISOString().slice(0, 10) !== day) return [];
  return issueCategories.map((category) => {
    const topics = issueCatalog.filter((issue) => issue.category === category);
    const issue = topics[dayNumber % topics.length];
    return { category, issue, query: newsSearchQuery(issue.id, Math.floor(dayNumber / topics.length))! };
  });
}
