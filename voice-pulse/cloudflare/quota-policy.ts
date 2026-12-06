export type DailyUsage = {
  day: string;
  total: number;
  reservedNeurons?: number;
  actors: Record<string, number>;
  bursts?: Record<string, { start: number; count: number }>;
  reservations?: Record<string, { estimate: number; settled: boolean }>;
};

export const notifyNeurons = 7_000;
export const pauseNeurons = 8_000;

export function quotaFailure(previous: DailyUsage | undefined, day: string, actor: string, neurons: number, now: number) {
  const current = previous?.day === day ? previous : undefined;
  const resetAt = new Date(Date.parse(day) + 86_400_000).toISOString();
  if ((current?.actors[actor] ?? 0) >= (actor === 'ingestion' ? 100 : 50)) return { reason: 'tester_daily_limit', error: 'Daily tester allowance reached.', resetAt };
  const burst = current?.bursts?.[actor];
  if (actor !== 'ingestion' && burst && now < burst.start + 60_000 && burst.count >= 6) {
    return { reason: 'minute_limit', error: 'Six requests per minute reached. Please wait a moment.', resetAt: new Date(burst.start + 60_000).toISOString() };
  }
  if ((current?.reservedNeurons ?? 0) + neurons > pauseNeurons) return { reason: 'shared_compute_limit', error: 'Shared daily AI compute budget exhausted.', resetAt };
  return null;
}

export function nextUsage(previous: DailyUsage | undefined, day: string, actor: string, neurons = 0, now?: number): DailyUsage | null {
  if (actor !== 'ingestion' && !/^[a-f0-9]{64}$/.test(actor)) return null;
  if (!Number.isSafeInteger(neurons) || neurons < 0 || neurons > pauseNeurons) return null;
  const current = previous?.day === day ? previous : { day, total: 0, actors: {} };
  const actorCount = current.actors[actor] ?? 0;
  const actorLimit = actor === 'ingestion' ? 100 : 50;
  const reservedNeurons = (current.reservedNeurons ?? 0) + neurons;
  if (actorCount >= actorLimit || reservedNeurons > pauseNeurons || now !== undefined && quotaFailure(previous, day, actor, neurons, now)) return null;
  const burst = current.bursts?.[actor];
  return {
    day,
    total: current.total + 1,
    reservedNeurons,
    actors: { ...current.actors, [actor]: actorCount + 1 },
    reservations: current.reservations,
    ...(now !== undefined && actor !== 'ingestion' ? { bursts: { ...current.bursts, [actor]: burst && now < burst.start + 60_000
      ? { start: burst.start, count: burst.count + 1 } : { start: now, count: 1 } } } : {}),
  };
}

export function settledUsage(usage: DailyUsage | undefined, day: string, reservationId: string, neurons: number): DailyUsage | undefined {
  const reservation = usage?.day === day ? usage.reservations?.[reservationId] : undefined;
  if (!usage || !reservation || reservation.settled || !Number.isFinite(neurons) || neurons < 0 || neurons > 1_000_000) return undefined;
  return { ...usage, reservedNeurons: Math.max(0, (usage.reservedNeurons ?? 0) + Math.ceil(neurons) - reservation.estimate),
    reservations: { ...usage.reservations, [reservationId]: { ...reservation, settled: true } } };
}
