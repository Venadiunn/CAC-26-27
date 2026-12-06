import { json, methodNotAllowed } from '../server/web-api.ts';
import type { IssueClaim, IssueClaimDraft, IssueClaimProposal, IssueGuide } from '../types/index.ts';
import { requestObject } from './news-review.ts';
import { publisherLink } from './news-source.ts';
import { isMissouriOffice, reviewDate } from './news.ts';
import { pilotIssueClaimDraft } from './pilot-issue-claim-drafts.ts';

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const latest = `SELECT version_hash FROM content_publication_jobs
  WHERE kind = 'issue' AND item_id = ? ORDER BY revision DESC LIMIT 1`;

type ProposalRow = {
  id: string;
  issue_id: string;
  base_hash: string;
  claim_id: string;
  previous_json: string | null;
  proposed_json: string | null;
};

export async function getIssueRelease(db: D1Database, id: string, hash: string): Promise<IssueGuide | null> {
  const row = await db.prepare(`
    SELECT payload_json FROM issue_baselines WHERE issue_id = ? AND version_hash = ?
    UNION ALL
    SELECT release_json FROM issue_claim_proposals WHERE issue_id = ? AND id = ? AND decision = 'approved'
  `).bind(id, hash, id, hash).first<{ payload_json: string }>();
  return row ? JSON.parse(row.payload_json) as IssueGuide : null;
}

const field = (value: unknown, max: number) => typeof value === 'string' && value.trim().length <= max ? value.trim() : '';

async function submit(db: D1Database, actor: string, body: Record<string, unknown>): Promise<Response> {
  const issueId = field(body.issueId, 120);
  const base = await db.prepare(latest).bind(issueId).first<{ version_hash: string }>();
  const guide = base?.version_hash ? await getIssueRelease(db, issueId, base.version_hash) : null;
  if (!base || !guide) return json({ error: 'This issue guide is unavailable for review.' }, 404);
  if (body.baseHash !== base.version_hash) return conflict();
  const claimId = field(body.claimId, 36);
  const previous = guide.claims.find(({ id }) => id === claimId);
  if ((claimId || body.remove === true) && !previous) return conflict();

  let proposed: IssueClaimDraft | null = null;
  if (body.remove !== true) {
    const statement = field(body.statement, 500);
    const sourceLocation = field(body.sourceLocation, 150);
    const source = publisherLink(body.sourceUrl);
    const closesOn = field(body.closesOn, 10);
    const participation = body.participation === true;
    if (!statement || !sourceLocation || !source
      || (body.closesOn && (!participation || !reviewDate(closesOn)))
      || !(isMissouriOffice(source) || await db.prepare(`
        SELECT 1 FROM news_sources WHERE origin = ? AND publisher_kind = 'official'
      `).bind(source.origin).first())) {
      return json({ error: 'Enter the claim, an official Missouri source, a page or section, and a valid deadline when applicable.' }, 400);
    }
    proposed = { statement, sourceUrl: source.href, sourceLocation, participation, closesOn: closesOn || null };
  }
  const id = crypto.randomUUID();
  const { meta } = await db.prepare(`
    INSERT INTO issue_claim_proposals (id, issue_id, base_hash, claim_id, previous_json, proposed_json, submitted_by)
    SELECT ?, ?, ?, ?, ?, ?, ? WHERE (?) = (${latest})
  `).bind(id, issueId, base.version_hash, previous?.id ?? id,
    previous ? JSON.stringify(previous) : null, proposed ? JSON.stringify(proposed) : null,
    actor, base.version_hash, issueId).run();
  return meta.changes ? json({ id }, 202) : conflict();
}

const conflict = () => json({ error: 'This guide changed or the proposal was already decided. Refresh and compare the current claim.' }, 409);

async function decide(db: D1Database, actor: string, body: Record<string, unknown>): Promise<Response> {
  if (typeof body.id !== 'string' || !uuid.test(body.id)) return json({ error: 'Select a claim proposal.' }, 400);
  const row = await db.prepare('SELECT * FROM issue_claim_proposals WHERE id = ? AND decision IS NULL')
    .bind(body.id).first<ProposalRow>();
  if (!row) return conflict();
  const now = new Date().toISOString();
  if (body.action === 'reject') {
    const reason = field(body.reason, 400);
    if (!reason) return json({ error: 'Enter a short rejection reason.' }, 400);
    const result = await db.prepare(`
      UPDATE issue_claim_proposals SET decision = 'rejected', decided_by = ?, decided_at = ?, reason = ?
      WHERE id = ? AND decision IS NULL
    `).bind(actor, now, reason, row.id).run();
    return result.meta.changes ? json({ rejected: true }) : conflict();
  }
  if (body.action !== 'approve' || body.verified !== true) {
    return json({ error: 'Confirm that the official source supports the exact change.' }, 400);
  }
  const guide = await getIssueRelease(db, row.issue_id, row.base_hash);
  if (!guide) return conflict();
  const candidate = row.proposed_json ? JSON.parse(row.proposed_json) as IssueClaimDraft : null;
  const claims = guide.claims.filter(({ id }) => id !== row.claim_id);
  if (candidate && claims.length >= 20) return json({ error: 'This guide has reached its limit of 20 claims.' }, 409);
  if (candidate) claims.push({ ...candidate, id: row.claim_id, verifiedAt: now });
  const release: IssueGuide = {
    ...guide, claims,
    verificationStatus: claims.length ? 'has-reviewed-claims' : 'awaiting-review',
    lastVerifiedAt: claims.reduce<string | null>((oldest, claim) => !oldest || claim.verifiedAt < oldest ? claim.verifiedAt : oldest, null),
  };
  const result = await db.prepare(`
    UPDATE issue_claim_proposals SET decision = 'approved', decided_by = ?, decided_at = ?, release_json = ?
    WHERE id = ? AND decision IS NULL AND base_hash = (${latest})
  `).bind(actor, now, JSON.stringify(release), row.id, row.issue_id).run();
  return result.meta.changes ? json({ approved: true }) : conflict();
}

export async function handleIssueReview(request: Request, db: D1Database, actor: string): Promise<Response> {
  const issueId = new URL(request.url).searchParams.get('issueId');
  if (request.method === 'GET') {
    if (issueId) {
      const base = await db.prepare(latest).bind(issueId).first<{ version_hash: string }>();
      const guide = base?.version_hash ? await getIssueRelease(db, issueId, base.version_hash) : null;
      if (!guide) return json({ error: 'Issue guide unavailable.' }, 404);
      const draft = !guide.claims.length ? pilotIssueClaimDraft(issueId) : undefined;
      const pending = draft && await db.prepare(`
        SELECT 1 FROM issue_claim_proposals WHERE issue_id = ? AND decision IS NULL AND base_hash = ? LIMIT 1
      `).bind(issueId, base?.version_hash).first();
      return json({ guide, baseHash: base?.version_hash, suggestedDraft: pending ? undefined : draft });
    }
    const rows = await db.prepare(`
      SELECT p.*, json_extract(b.payload_json, '$.title') AS issue_title, (
        p.base_hash IS NOT (SELECT version_hash FROM content_publication_jobs
          WHERE kind = 'issue' AND item_id = p.issue_id ORDER BY revision DESC LIMIT 1)
      ) AS stale
      FROM issue_claim_proposals p JOIN issue_baselines b ON b.issue_id = p.issue_id
      WHERE p.decision IS NULL ORDER BY p.submitted_at, p.id LIMIT 50
    `).all<ProposalRow & { issue_title: string; stale: number }>();
    const proposals: IssueClaimProposal[] = rows.results.map((row) => ({
      id: row.id, issueId: row.issue_id, issueTitle: row.issue_title,
      previous: row.previous_json ? JSON.parse(row.previous_json) as IssueClaim : null,
      proposed: row.proposed_json ? JSON.parse(row.proposed_json) as IssueClaimDraft : null,
      stale: Boolean(row.stale),
    }));
    return json({ proposals });
  }
  if (request.method !== 'POST') return methodNotAllowed('GET, POST');
  const body = await requestObject(request);
  if (!body) return json({ error: 'Send a valid claim review request.' }, 400);
  return body.action === 'submit' ? submit(db, actor, body) : decide(db, actor, body);
}
