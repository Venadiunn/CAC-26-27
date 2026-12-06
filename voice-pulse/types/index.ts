export type IssueClaimDraft = {
  statement: string;
  sourceUrl: string;
  sourceLocation: string;
  participation: boolean;
  closesOn: string | null;
};

export type IssueClaim = IssueClaimDraft & { id: string; verifiedAt: string };

export type IssueClaimProposal = {
  id: string;
  issueId: string;
  issueTitle: string;
  previous: IssueClaim | null;
  proposed: IssueClaimDraft | null;
  stale: boolean;
};

export type IssueSourceChange = {
  id: number;
  issueId: string;
  issueTitle: string;
  sourceUrl: string;
  kind: 'content' | 'missing' | 'restored';
  detectedAt: string;
};

export type IssueSummary = {
  id: string;
  title: string;
  category: string;
  summary: string;
  verificationStatus: 'awaiting-review' | 'has-reviewed-claims';
  lastVerifiedAt: string | null;
};

export type IssueGuide = IssueSummary & {
  subtopics: string[];
  keywords: string[];
  governmentLevels: string[];
  affectedGroups: string[];
  policyQuestions: string[];
  sources: { name: string; url: string }[];
  relatedIssues: string[];
  claims: IssueClaim[];
};

export type Article = {
  id: string;
  title: string;
  sourceName: string;
  sourceUrl: string;
  canonicalUrl: string;
  publishedAt: string | null;
  excerpt: string;
  summary?: string;
  keyPoints?: string[];
  sourceCheckedAt?: string;
  curationMethod?: 'source-checked-editorial';
  jurisdictions: string[];
  tags: string[];
  evidence?: { kind: string; text: string; start: number; end: number }[];
  relatedIssueIds?: string[];
  eventDate?: string;
  governingBody?: string;
  supportingSources?: { title: string; url: string }[];
};

export type NewsFeed = {
  articles: Article[];
  lastUpdatedAt: string | null;
};

export type PendingArticle = Article & {
  versionHash: string;
  extractionStatus: 'link_only' | 'grounded';
  intakeKind: 'feed' | 'submitted' | 'search';
  publisherKind: 'official' | 'reporting';
  relevanceScore: number;
  groupKey: string | null;
  publishedLead?: { title: string; url: string };
};

export type NewsSubmission = {
  url: string;
  title: string;
  publisher: string;
  issueId: string;
  publishedOn: string;
};

export type NewsReview = {
  issueIds: string[];
  jurisdiction: string;
  governingBody: string;
  publishedOn: string;
  eventOn: string;
  officialRecordUrl: string;
  supportingUrl: string;
  verified: boolean;
};

export type Official = {
  id: string;
  fullName: string;
  officeTitle: string;
  jurisdiction: string;
  level: 'city' | 'county' | 'state' | 'federal';
  email: string;
  phone?: string;
  sourceUrl: string;
  lastVerifiedOn?: string;
};

export type AiCitation = { id?: string; title: string; url: string };

export type AiResponseDetails = {
  grounding?: 'verified' | 'interpretation' | 'model_knowledge' | 'insufficient';
  citations?: AiCitation[];
  mock?: boolean;
  requestId?: string;
  cached?: boolean;
};

export type AskCompanionResponse = AiResponseDetails & {
  answer: string;
};

export type GenerateAdvocacyRequest = {
  articleId?: string;
  issueId?: string;
  officialId?: string;
  personalPerspective?: string;
  requestedAction?: string;
  tone?: 'professional' | 'persuasive' | 'concise' | 'community-focused';
};

export type GenerateAdvocacyResponse = AiResponseDetails & {
  subject: string;
  body: string;
};
