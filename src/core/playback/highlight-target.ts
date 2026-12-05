import type { ArticleSegment, TextQuote } from "@/types/article";
import type { AppSettings } from "@/types/settings";

/** 发给内容脚本的高亮定位载荷；上下文用于区分重复文本。 */
export interface ReaderHighlightPayload {
  text: string;
  scroll: boolean;
  textQuote?: TextQuote;
  occurrenceIndex: number;
  charRatio: number;
}

/**
 * 构造当前句高亮载荷。
 * - occurrenceIndex：此前有多少句文本完全相同，供内容脚本按序选择。
 * - charRatio：句首在全文中的相对位置，作为上下文缺失时的兜底。
 */
export function buildHighlightPayload(
  segments: ArticleSegment[],
  segment: ArticleSegment,
  settings: AppSettings,
): ReaderHighlightPayload | undefined {
  if (!segment.text) return undefined;
  const occurrenceIndex = segments
    .slice(0, segment.ordinal)
    .filter((item) => item.text === segment.text).length;
  const totalChars = Math.max(1, segments[segments.length - 1]?.charEnd ?? 1);
  const textQuote = segment.sourceLocator?.textQuote;
  return {
    text: segment.text,
    scroll: settings.autoScroll,
    ...(textQuote ? { textQuote } : {}),
    occurrenceIndex,
    charRatio: segment.charStart / totalChars,
  };
}
