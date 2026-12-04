export type DailyUsage = {
  day: string;
  total: number;
  actors: Record<string, number>;
};

export function nextUsage(previous: DailyUsage | undefined, day: string, actor: string): DailyUsage | null {
  if (actor !== 'ingestion' && !/^[a-f0-9]{64}$/.test(actor)) return null;
  const current = previous?.day === day ? previous : { day, total: 0, actors: {} };
  const actorCount = current.actors[actor] ?? 0;
  const actorLimit = actor === 'ingestion' ? 100 : 10;
  if (current.total >= 100 || actorCount >= actorLimit) return null;
  return {
    day,
    total: current.total + 1,
    actors: { ...current.actors, [actor]: actorCount + 1 },
  };
}
