import type { IssueClaim } from '../types/index.ts';

const missouriDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function isIssueClaimVerificationCurrent(verifiedAt: string, now: number): boolean {
  const age = now - Date.parse(verifiedAt);
  return Number.isFinite(age) && age >= 0 && age <= 90 * 24 * 60 * 60 * 1_000;
}

export function issueClaimStatus(claim: IssueClaim, now = Date.now()): 'current' | 'expired' | 'needs-review' {
  if (claim.closesOn) {
    const { year, month, day } = Object.fromEntries(missouriDate.formatToParts(now)
      .map(({ type, value }) => [type, value]));
    if (claim.closesOn < `${year}-${month}-${day}`) return 'expired';
  }
  return isIssueClaimVerificationCurrent(claim.verifiedAt, now) ? 'current' : 'needs-review';
}
