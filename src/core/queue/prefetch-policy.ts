export interface PrefetchTask {
  ordinal: number;
}

export function getPrefetchOrdinals(current: number, total: number, count: number): number[] {
  return Array.from(
    { length: Math.max(0, Math.min(count, total - current - 1)) },
    (_, index) => current + index + 1,
  );
}
