export const DEFAULT_HISTORY_LIMIT = 20;
export const MAX_HISTORY_LIMIT = 50;

/** 0 表示关闭；其余值取整并夹在 0–50。 */
export function clampHistoryLimit(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return DEFAULT_HISTORY_LIMIT;
  return Math.min(MAX_HISTORY_LIMIT, Math.max(0, Math.round(value)));
}

export function isHistoryEnabled(limit: number | undefined): boolean {
  return clampHistoryLimit(limit) > 0;
}

/** 同一个句子、同一份音频重复播放时更新原记录，而不是堆叠重复项。 */
export function makeSegmentHistoryId(articleId: string, ordinal: number, cacheKey: string): string {
  return `${articleId}:${ordinal}:${cacheKey}`;
}

export function summarizeHistoryText(text: string, maxLength = 180): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength)}…`;
}
