export const topics = {
  education: 'Education',
  'mental-health': 'Mental Health',
  technology: 'Technology and AI',
  environment: 'Environment',
  government: 'Government and Civic Engagement',
} as const;
export type Topic = keyof typeof topics;
export const topicIds = Object.keys(topics) as Topic[];

export function cleanTopics(input: unknown): Topic[] {
  return Array.isArray(input)
    ? [...new Set(input.filter((id): id is Topic => topicIds.includes(id)))]
    : [];
}

export function topicFor(label: string) {
  const normalized = label.trim().toLowerCase();
  return topicIds.find(id => id === normalized || topics[id].toLowerCase() === normalized);
}

// Explicit interests lead. Saved topics break ties, then the original editorial order wins.
export function rankTopics<T>(items: T[], labels: (item: T) => string[], selected: Topic[], saved: Topic[], filtered: boolean) {
  if (filtered || (!selected.length && !saved.length)) return items;
  const score = (item: T) => {
    const ids = labels(item).map(topicFor);
    return (selected.some(id => ids.includes(id)) ? 2 : 0) + (saved.some(id => ids.includes(id)) ? 1 : 0);
  };
  return items.map(item => ({ item, score: score(item) })).sort((a, b) => b.score - a.score).map(entry => entry.item);
}

export type InterestState = {
  selected: Topic[];
  guest: Topic[];
  ready: boolean;
  chosen: boolean;
  status: 'loading' | 'saving' | 'saved' | 'offline' | 'pending' | 'storage-error';
};

type Ports = {
  read: (key: string) => Promise<string | null>;
  write: (key: string, value: string) => Promise<void>;
  fetch: (owner: string) => Promise<unknown>;
  push: (owner: string, selected: Topic[]) => Promise<void>;
};

const key = (owner: string | null) => 'voice-pulse:interests:v1:' + (owner ?? 'guest');

async function readCache(io: Ports, owner: string | null) {
  const raw = await io.read(key(owner));
  if (!raw) return null;
  let value;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!Array.isArray(value?.selected)) return null;
  return { selected: cleanTopics(value.selected), pending: value.pending === true };
}

export function createInterestStore(owner: string | null, io: Ports) {
  let state: InterestState = { selected: [], guest: [], ready: false, chosen: false, status: 'loading' };
  const listeners = new Set<() => void>();
  const update = (patch: Partial<InterestState>) => {
    state = { ...state, ...patch };
    listeners.forEach(listener => listener());
  };
  const cache = (selected: Topic[], pending: boolean) =>
    io.write(key(owner), JSON.stringify({ selected, pending }));

  // Serialize reads and writes so a late refresh cannot replace a newer edit.
  let tail = Promise.resolve();
  const queue = (work: () => Promise<void>) => {
    tail = tail.then(work).catch(() => update({ status: 'storage-error', ready: true }));
    return tail;
  };
  const upload = async (selected: Topic[]) => {
    if (!owner) return;
    try {
      await io.push(owner, selected);
    } catch {
      update({ status: 'pending' });
      return;
    }
    await cache(selected, false);
    update({ status: 'saved' });
  };
  const refresh = () => queue(async () => {
    const local = await readCache(io, owner);
    const guest = owner ? await readCache(io, null).catch(() => null) : null;
    update({ selected: local?.selected ?? [], guest: guest?.selected ?? [], chosen: !!local,
      ready: true, status: owner ? 'loading' : 'saved' });
    if (!owner) return;
    if (local?.pending) return upload(local.selected);
    let remote;
    try {
      remote = await io.fetch(owner);
    } catch {
      update({ status: 'offline' });
      return;
    }
    const selected = cleanTopics(remote);
    const chosen = Array.isArray(remote);
    update({ selected, chosen, status: 'saved' });
    if (chosen) await cache(selected, false);
    else if (local) await io.write(key(owner), '');
  });
  const save = (input: Topic[]) => queue(async () => {
    const selected = cleanTopics(input);
    update({ status: 'saving' });
    await cache(selected, !!owner);
    update({ selected, chosen: true, ready: true, status: owner ? 'saving' : 'saved' });
    await upload(selected);
  });
  return {
    snapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    refresh, save,
  };
}
