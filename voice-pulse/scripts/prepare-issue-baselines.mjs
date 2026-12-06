import { createHash } from 'node:crypto';
import { issueCatalog } from '../data/issues-data.js';

const literal = (value) => "'" + value.replaceAll("'", "''") + "'";
const statements = issueCatalog.map((issue) => {
  const guide = { ...issue };
  delete guide.lastVerified;
  const payload = JSON.stringify({
    ...guide, verificationStatus: 'awaiting-review', lastVerifiedAt: null, claims: [],
  });
  const hash = createHash('sha256').update(payload).digest('hex');
  return 'INSERT OR IGNORE INTO issue_baselines (issue_id, version_hash, payload_json) VALUES (' +
    [guide.id, hash, payload].map(literal).join(', ') + ');';
});
process.stdout.write(statements.join('\n') + '\n');
