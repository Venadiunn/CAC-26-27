import type { AiResponseDetails, AskCompanionResponse, GenerateAdvocacyRequest, GenerateAdvocacyResponse } from '../types';
import { requestApi } from './client-api';
import type { DetailLevel } from '../lib/ai-detail';

export type ArticleSummary = AiResponseDetails & {
  title: string;
  overview: string;
  bullets: string[];
  caution: string;
};

export type IssueExplanation = AiResponseDetails & {
  sections: { title: string; content: string }[];
  caution: string;
};

type ContextIds = { articleId?: string; issueId?: string };
export type ReportReason = 'incorrect' | 'unsafe' | 'other';

const configuredMode = process.env.EXPO_PUBLIC_AI_MODE;
export const aiMode = configuredMode === 'fixture'
  ? 'fixture'
  : configuredMode === 'pilot' || (!configuredMode && process.env.EXPO_PUBLIC_LIVE_AI_ENABLED === 'true')
    ? 'pilot'
    : 'off';
export const liveAiEnabled = aiMode !== 'off';

export const aiNotice = aiMode === 'fixture'
  ? 'Preview uses sample AI responses.'
  : 'AI can make mistakes. Use public civic information and leave personal details out.';

export function generateArticleSummary(articleId: string, detailLevel: DetailLevel = 'standard'): Promise<ArticleSummary> {
  return requestApi('/api/ai', { kind: 'summarize_article', articleId, detailLevel });
}

export function explainIssue(issueId: string, question = '', detailLevel: DetailLevel = 'standard'): Promise<IssueExplanation> {
  return requestApi('/api/ai', { kind: 'explain_issue', issueId, question: question.trim(), detailLevel });
}

export function askCompanion(question: string, context?: ContextIds, detailLevel: DetailLevel = 'standard'): Promise<AskCompanionResponse> {
  return requestApi('/api/ai', { kind: 'ask_companion', question: question.trim(), ...context, detailLevel });
}

export function askCivicHelper(question: string, context?: ContextIds, history?: { role: 'user' | 'assistant'; content: string }[], detailLevel: DetailLevel = 'standard'): Promise<AskCompanionResponse> {
  return requestApi('/api/ai', { kind: 'ask_civic_helper', question: question.trim(), ...context, history, detailLevel });
}

export function generateAdvocacyDraft(input: GenerateAdvocacyRequest): Promise<GenerateAdvocacyResponse> {
  return requestApi('/api/ai', { kind: 'generate_advocacy_draft', ...input });
}

export async function reportAiResponse(reason: ReportReason, requestId: string): Promise<void> {
  await requestApi('/api/ai/report', { reason, requestId });
}
