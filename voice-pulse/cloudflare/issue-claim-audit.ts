import { pilotIssueWatches } from '../data/pilot-issue-watches.mjs';
import { isIssueClaimVerificationCurrent } from '../data/issue-claims.ts';
import { json, methodNotAllowed } from '../server/web-api.ts';
import type { IssueClaim, IssueClaimDraft, IssueGuide } from '../types/index.ts';
import { publisherLink } from './news-source.ts';
import { isMissouriOffice } from './news.ts';

const guideIds = pilotIssueWatches.map(([id]) => id);

function claimFields(claim: IssueClaimDraft) {
  return JSON.stringify([claim.statement, claim.sourceUrl, claim.sourceLocation, claim.participation, claim.closesOn]);
}

export async function auditIssueClaims(request: Request, editorial: D1Database, publicDb: D1Database, now = Date.now()): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed('GET');
  const rows = await publicDb.prepare(`
    SELECT item_id, revision, payload_json FROM approved_content
    WHERE kind = 'issue' AND item_id IN (SELECT value FROM json_each(?)) AND payload_json IS NOT NULL
  `).bind(JSON.stringify(guideIds)).all<{ item_id: string; revision: number; payload_json: string }>();
  const published = new Map(rows.results.map((row) => [row.item_id, {
    revision: row.revision, guide: JSON.parse(row.payload_json) as IssueGuide,
  }]));
  const claimKeys = [...published].flatMap(([issueId, { guide }]) =>
    guide?.id === issueId && Array.isArray(guide.claims)
      ? guide.claims.filter(Boolean).map(({ id, verifiedAt }) => ({ issueId, id, verifiedAt })) : []);
  const [approvals, sources] = await Promise.all([
    editorial.prepare(`
      SELECT p.issue_id, p.claim_id, p.decided_at, p.proposed_json
      FROM json_each(?) AS wanted
      JOIN issue_claim_proposals p ON p.issue_id = json_extract(wanted.value, '$.issueId')
        AND p.claim_id = json_extract(wanted.value, '$.id') AND p.decided_at = json_extract(wanted.value, '$.verifiedAt')
      WHERE p.decision = 'approved' AND length(trim(p.decided_by)) > 0 AND p.proposed_json IS NOT NULL
    `).bind(JSON.stringify(claimKeys)).all<{ issue_id: string; claim_id: string; decided_at: string; proposed_json: string }>(),
    editorial.prepare("SELECT DISTINCT origin FROM news_sources WHERE publisher_kind = 'official'").all<{ origin: string }>(),
  ]);
  const officialOrigins = new Set(sources.results.map(({ origin }) => origin));
  const decisions = new Set(approvals.results.map((row) => JSON.stringify([
    row.issue_id, row.claim_id, row.decided_at, claimFields(JSON.parse(row.proposed_json)),
  ])));

  const guides = guideIds.map((id) => {
    const record = published.get(id);
    if (!record || record.guide?.id !== id || !Array.isArray(record.guide.claims)) {
      return { id, revision: record?.revision ?? null, status: 'missing-guide', claims: [] };
    }
    const seen = new Set<string>();
    const claims = record.guide.claims.map((claim: IssueClaim) => {
      if (!claim || typeof claim !== 'object') return { id: null, verifiedAt: null, findings: ['invalid-claim'] };
      const source = publisherLink(claim.sourceUrl);
      const findings: string[] = [];
      if (typeof claim.id !== 'string' || !claim.id || seen.has(claim.id)) findings.push('invalid-claim-id');
      seen.add(claim.id);
      if (!source || !(isMissouriOffice(source) || officialOrigins.has(source.origin))
        || typeof claim.sourceLocation !== 'string' || !claim.sourceLocation.trim()) {
        findings.push('missing-authoritative-source');
      }
      if (!decisions.has(JSON.stringify([id, claim.id, claim.verifiedAt, claimFields(claim)]))) findings.push('missing-exact-approval');
      if (!isIssueClaimVerificationCurrent(claim.verifiedAt, now)) findings.push('verification-outside-90-days');
      return { id: claim.id, verifiedAt: claim.verifiedAt, findings };
    });
    const status = claims.length === 0 ? 'no-reviewed-claims' : claims.every(({ findings }) => !findings.length) ? 'verified' : 'needs-review';
    return { id, revision: record.revision, status, claims };
  });
  const expectedClaims = guides.flatMap(({ claims }) => claims);
  return json({
    asOf: new Date(now).toISOString(), guides,
    claimsChecked: expectedClaims.length,
    claimsVerified: expectedClaims.filter(({ findings }) => !findings.length).length,
    passesClaimFreshnessCheck: guides.every(({ status }) => status === 'verified'),
  });
}
