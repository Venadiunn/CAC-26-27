import type { Official } from '../types/index.ts';

export function createOfficialDirectory(load: () => Promise<Official[]>) {
  return {
    list: load,
    find: async (id: string): Promise<Official | undefined> => (await load()).find((official) => official.id === id),
  };
}

export function officeContext(official: Official) {
  if (official.level === 'state' && /^Missouri House District \d+$/.test(official.jurisdiction)) {
    return {
      name: 'Missouri House of Representatives',
      responsibilities: 'Representatives debate and vote on state bills. Bills must pass the House and Senate in the same form before going to the governor. House committees hold hearings where people can speak about bills.',
      sourceUrl: 'https://documents.house.mo.gov/billtracking/info/habbl.pdf',
    };
  }
  return {
    name: official.officeTitle || 'Public office',
    responsibilities: 'Check the official office website for its responsibilities and participation opportunities.',
    sourceUrl: official.sourceUrl,
  };
}
