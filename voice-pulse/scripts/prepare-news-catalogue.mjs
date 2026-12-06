import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { curationNotes } from '../data/news-curation-notes.mjs';
import { issueCatalog } from '../data/issues-data.js';

const directory = process.argv[2];
if (!directory) throw new Error('Supply the private research capture directory.');
const captures = (await Promise.all(Array.from({ length: 20 }, (_, i) => readFile(`${directory}/batch-${i * 5}.json`, 'utf8').then(JSON.parse)))).flat();
assert.equal(captures.length, 100);
assert.equal(curationNotes.length, 100);
const hash = (value) => createHash('sha256').update(value).digest('hex');
const publishers = {
  dnr: 'Missouri Department of Natural Resources',
  dese: 'Missouri Department of Elementary and Secondary Education',
  ded: 'Missouri Department of Economic Development',
  county: 'St. Charles County Government',
};
const dnrPlaces = ['Missouri', 'Missouri', 'Joplin', 'Moberly', 'Missouri', 'Missouri', 'Springfield', 'Laurie', 'New London', 'Rolla', 'Freeburg', 'Lancaster', 'Missouri', 'Howard County', 'Moniteau County', 'Camden County', 'Atlanta', 'Farber', 'Missouri', 'Jefferson City', 'Missouri', 'St. Louis', 'Benton', 'Fulton', 'Springfield', 'Missouri', 'Laurie', 'Bonne Terre', 'Missouri', 'Lawrence County', 'Belton', 'Sedalia', 'Jefferson City', 'Bunceton', 'Farber', 'Missouri', 'Imperial', 'Missouri', 'Brumley', 'Missouri', 'St. Louis', 'Missouri'];
const dedPlaces = ['Kansas City', 'Kansas City', 'Riverside', 'Jackson', 'Liberty', 'Fulton', 'St. Peters', 'Hazelwood', 'Neosho', 'Missouri', 'Mexico', 'Missouri', 'St. Charles', 'Springfield', 'Montgomery County', 'Kansas City', 'Montgomery County', 'Independence', 'St. Joseph', 'Hazelwood', 'Mount Vernon', 'Missouri', 'Alton'];
const eventDates = { 4: '2026-11-20', 19: '2026-10-28', 36: '2026-09-05', 38: '2026-09-28', 93: '2026-11-16', 94: '2026-11-17' };
const records = captures.map((capture, index) => {
  const { title, url, group, retrieval } = capture;
  assert.ok(retrieval.markdown?.length > 200, `No source body: ${url}`);
  assert.equal(retrieval.metadata?.statusCode, 200, `Source did not return 200: ${url}`);
  const finalUrl = retrieval.metadata?.url ?? url;
  assert.equal(new URL(finalUrl).hostname, new URL(url).hostname, `Unexpected redirect: ${url}`);
  const [summary, ...keyPoints] = curationNotes[index].split('|');
  assert.equal(keyPoints.length, 2);
  let category = group === 'dnr' ? 'Environment' : group === 'dese' ? 'Education' : 'Government and Civic Engagement';
  if ([49, 81, 83, 84].includes(index)) category = 'Technology and AI';
  if (index === 97) category = 'Mental Health';
  const preferred = index === 97 ? 'mental-health-youth-substance-use-prevention-policy'
    : index === 49 ? 'technology-and-ai-ai-use-in-classrooms'
    : [81, 83, 84].includes(index) ? 'technology-and-ai-workforce-effects-of-automation'
    : [95, 96].includes(index) ? 'environment-extreme-weather-preparedness'
    : index === 98 || index === 99 ? 'government-and-civic-engagement-local-government-budgeting'
    : index === 93 ? 'education-career-and-technical-education'
    : category === 'Education' ? (/Teacher|Educator|Pioneers/.test(title) ? 'education-teacher-recruitment-and-retention' : 'government-and-civic-engagement-state-and-local-government-responsibilities')
    : category === 'Environment' ? ([9, 20, 25, 27, 36, 38, 41, 90].includes(index) ? 'environment-public-land-management'
      : [5, 28].includes(index) ? 'environment-energy-affordability'
      : [2, 19, 29, 40].includes(index) ? 'environment-waste-reduction-and-composting'
      : index === 39 ? 'education-school-transportation-access' : null)
    : 'government-and-civic-engagement-municipal-infrastructure-planning';
  const related = preferred ? issueCatalog.find((issue) => issue.id === preferred) : issueCatalog.find((issue) => issue.category === category && /water quality/i.test(issue.title));
  const issue = related ?? issueCatalog.find((issue) => issue.category === category);
  const posted = retrieval.markdown.match(/Posted on ([A-Za-z]+ \d{2}, \d{4})/);
  const publishedOn = group === 'county' ? new Date(posted?.[1] ?? '').toISOString().slice(0, 10) : capture.date;
  assert.ok(publishedOn && publishedOn <= '2026-12-06');
  const place = group === 'dnr' ? dnrPlaces[index] : group === 'ded' ? dedPlaces[index - 67] : group === 'county' ? 'St. Charles County' : 'Missouri';
  const sourceTextHash = hash(retrieval.markdown);
  const article = {
    id: hash(url), title, sourceName: publishers[group], sourceUrl: url, canonicalUrl: url,
    publishedAt: `${publishedOn}T00:00:00.000Z`, excerpt: '', summary, keyPoints,
    jurisdictions: [...new Set([place, 'Missouri'])], tags: [...new Set([category, issue.category])],
    relatedIssueIds: [issue.id], governingBody: publishers[group], evidence: [],
    sourceCheckedAt: '2026-12-06T00:00:00.000Z', curationMethod: 'source-checked-editorial',
    ...(eventDates[index] && { eventDate: `${eventDates[index]}T00:00:00.000Z` }),
  };
  return { article, sourceAudit: { sourceTextHash, status: 200, finalUrl, dateBasis: group === 'county' ? 'article Posted on date' : 'official archive publication date, checked against article', checkedOn: '2026-12-06', method: 'Source page retrieved and editorial summary checked; no independent reporting or model evidence spans claimed.' } };
});
assert.equal(new Set(records.map(({ article }) => article.canonicalUrl)).size, 100);
await writeFile(new URL('../data/news-catalogue-2026-12-06.json', import.meta.url), JSON.stringify({ batchId: 'editorial-2026-12-06', records }, null, 2) + '\n');
console.log(JSON.stringify({ count: records.length, publishers: Object.keys(publishers).length, categories: [...new Set(records.flatMap(({ article }) => article.tags))] }));
