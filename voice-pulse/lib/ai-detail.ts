export type DetailLevel = 'standard' | 'expanded';

// Selected by the server, never a client-supplied raw token limit.
export const aiDetailLimits = {
  standard: { maxOutputTokens: 1_600, maxTextCharacters: 4_500, sectionCharacters: 1_800, overviewCharacters: 3_000, bulletCharacters: 500, words: '180–300' },
  expanded: { maxOutputTokens: 2_400, maxTextCharacters: 7_500, sectionCharacters: 3_000, overviewCharacters: 5_000, bulletCharacters: 750, words: '350–500' },
} as const;

export type ModelGenerationOptions = { maxOutputTokens: 1_600 | 2_400 };
