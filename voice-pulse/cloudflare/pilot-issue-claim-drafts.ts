import { pilotIssueWatches } from '../data/pilot-issue-watches.mjs';
import type { IssueClaimDraft } from '../types/index.ts';

const draftText = new Map<string, readonly [string, string, boolean]>([
  ['education-school-funding-formulas', [
    'Missouri DESE’s School Finance section calculates and distributes Basic Formula payments to local school districts and charter schools.',
    'School Finance, introductory paragraph', false,
  ]],
  ['education-student-voice-in-school-policy', [
    'Missouri’s Special Education Advisory Panel holds quarterly public meetings with time for public comment. This is a state special-education panel, not a local school board. Its comment instructions say to leave out information that identifies a child or other individuals. Check the panel page for current meeting details.',
    'Public Comments to Missouri’s Special Education Advisory Panel', true,
  ]],
  ['mental-health-community-mental-health-funding', [
    'Community coalitions must register annually with Missouri’s Division of Behavioral Health to be considered for its state funding. A coalition can contact its Prevention Resource Center to start registration and get help completing the application.',
    'Policy, Process, and Application', false,
  ]],
  ['mental-health-school-counselor-availability', [
    'Missouri DESE’s school counseling curriculum covers academic, career, and interpersonal and intrapersonal development. DESE describes school counselors and teachers working together to deliver it.',
    'K-12 Missouri School Counseling Learning Standards and School Counseling Curriculum', false,
  ]],
  ['technology-and-ai-broadband-access-and-the-digital-divide', [
    'Missouri’s Broadband Equity, Access, and Deployment program uses competitive grants to help expand internet service to unserved and underserved areas and community anchor institutions.',
    'Description', false,
  ]],
  ['technology-and-ai-ai-use-in-classrooms', [
    'Missouri DESE’s computer science page links AI literacy implementation resources and artificial intelligence guidance for education agencies. Check your district’s own policies for classroom requirements.',
    'Artificial Intelligence Literacy and Artificial Intelligence Guidance', false,
  ]],
  ['environment-drinking-water-quality', [
    'Missouri DNR provides a lookup for Consumer Confidence Reports from public water systems. Use its Find your Public Water System Consumer Confidence Report link to locate the report for your system.',
    'Search Consumer Confidence Reports', false,
  ]],
  ['environment-flood-mitigation', [
    'Missouri’s State Emergency Management Agency directs residents interested in mitigation grants, such as flood buyouts, to ask their local government. Check with that government about the current process and available programs.',
    'Mitigation Management overview: guidance for the general public', false,
  ]],
  ['government-and-civic-engagement-public-comment-processes', [
    'For a proposed Missouri administrative rule, submit comments to the agency proposing the rule, not to the Secretary of State Administrative Rules Division. The proposal gives the receiving agency or entity, submission address, and comment deadline. Check that specific proposal before sending comments.',
    'Administrative Rules FAQs, Filing Rules, question 12', false,
  ]],
  ['government-and-civic-engagement-legislative-bill-tracking', [
    'The Missouri Senate Bill Search lets you search by bill number without spaces, a word or phrase without quotation marks, a statute reference, or a legislative research (LR) number. Use the session selector when searching legislation from a different session.',
    'Bill Search: session selector and search instructions', false,
  ]],
]);

export function pilotIssueClaimDraft(issueId: string): IssueClaimDraft | undefined {
  const text = draftText.get(issueId);
  const source = pilotIssueWatches.find(([id]) => id === issueId);
  if (!text || !source) return;
  const [statement, sourceLocation, participation] = text;
  return { statement, sourceLocation, sourceUrl: source[1], participation, closesOn: null };
}
