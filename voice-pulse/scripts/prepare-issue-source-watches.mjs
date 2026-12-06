import { pilotIssueWatches, pilotIssueWatchSelectors } from '../data/pilot-issue-watches.mjs';

// Register exact official pages in manual mode. Automation requires a recorded crawl decision.
for (const [id, url, hours] of pilotIssueWatches) {
  const selector = pilotIssueWatchSelectors[id] ?? 'main';
  process.stdout.write(`INSERT OR IGNORE INTO issue_source_watches (id, issue_id, source_url, poll_hours, selector) VALUES ('${id}', '${id}', '${url}', ${hours}, '${selector}');\n`);
}
