// Public, fixed messages only. Never display provider exception text to a user.
export const aiFailureMessages = {
  AI_TIMEOUT: 'The AI took too long to respond. Please try again.',
  AI_PROVIDER_UNAVAILABLE: 'The AI provider could not complete this request. Please try again shortly.',
  AI_RESPONSE_INVALID: 'The AI returned an incomplete or incorrectly formatted answer. Please try again.',
  AI_EVIDENCE_INVALID: 'The AI returned an answer with unsupported source references. Please try again or open the original sources.',
  AI_CONTEXT_UNAVAILABLE: 'The information needed for this answer could not be loaded. Please try again shortly.',
  AI_INTERNAL_ERROR: 'Civic Helper could not complete this request. Please try again shortly.',
} as const;

export type AiFailureCode = keyof typeof aiFailureMessages;
export type AiFailureStage = 'context' | 'provider' | 'validation' | 'request';
export const aiEvidenceDiagnostics = [
  'invalid_source_ids', 'too_many_source_ids', 'unknown_source_id', 'invalid_evidence_status', 'missing_citation',
] as const;
export type AiEvidenceDiagnostic = typeof aiEvidenceDiagnostics[number];
export function isAiEvidenceDiagnostic(value: unknown): value is AiEvidenceDiagnostic {
  return typeof value === 'string' && aiEvidenceDiagnostics.some((item) => item === value);
}
export type AiFailure = {
  requestId: string;
  code: AiFailureCode;
  stage: AiFailureStage;
  feature: string;
  status: number;
  elapsedMs: number;
};

export function isAiFailureCode(value: unknown): value is AiFailureCode {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(aiFailureMessages, value);
}

export function aiFailureMessage(data: Record<string, unknown> | null): string | undefined {
  if (!data || !isAiFailureCode(data.code)) return undefined;
  const reference = typeof data.requestId === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(data.requestId)
    ? `\n\nReference: ${data.requestId}` : '';
  const report = data.autoReport === 'recorded' ? '\n\nA technical report was saved automatically. Your conversation was not included.'
    : '\n\nAutomatic reporting could not be confirmed. Keep the reference if this continues.';
  return aiFailureMessages[data.code] + reference + report;
}
