/** @type {ReadonlyArray<readonly [string, string, number]>} */
export const pilotIssueWatches = [
  ['education-school-funding-formulas', 'https://dese.mo.gov/financial-admin-services/school-finance', 12],
  ['education-student-voice-in-school-policy', 'https://dese.mo.gov/contact-special-education-advisory-panel', 12],
  ['mental-health-community-mental-health-funding', 'https://dmh.mo.gov/behavioral-health/prevention/community-coalition-registration', 168],
  ['mental-health-school-counselor-availability', 'https://oembed-dese.mo.gov/college-career-readiness/school-counseling', 168],
  ['technology-and-ai-broadband-access-and-the-digital-divide', 'https://ded.mo.gov/programs/community/broadband-equity-access-and-deployment-bead-program', 12],
  ['technology-and-ai-ai-use-in-classrooms', 'https://dese.mo.gov/college-career-readiness/curriculum/computer-science', 168],
  ['environment-drinking-water-quality', 'https://dnr.mo.gov/water/what-were-doing/reports/consumer-confidence', 168],
  ['environment-flood-mitigation', 'https://sema.dps.mo.gov/programs/mitigation_management.php', 168],
  ['government-and-civic-engagement-public-comment-processes', 'https://www.sos.mo.gov/adrules/faqs', 12],
  ['government-and-civic-engagement-legislative-bill-tracking', 'https://www.senate.mo.gov/billtracking/bills/billsearch', 12],
];

// Verified content roots; omit site navigation from the change fingerprint.
export const pilotIssueWatchSelectors = {
  'government-and-civic-engagement-public-comment-processes': '#main',
  'environment-flood-mitigation': '#content',
  'mental-health-community-mental-health-funding': '.region-content',
};
