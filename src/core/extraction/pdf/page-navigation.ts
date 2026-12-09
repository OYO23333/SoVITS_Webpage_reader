import type { ArticleSegment, PageOffset } from "@/types/article";

/** 跳到某页的第一句；空页向后找到最近有正文的页，都没有则返回 undefined。 */
export function findOrdinalForPage(
  segments: ArticleSegment[],
  pageOffsets: PageOffset[],
  pageNumber: number,
): number | undefined {
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > pageOffsets.length) {
    return undefined;
  }
  for (let page = pageNumber; page <= pageOffsets.length; page += 1) {
    const ordinal = segments.find((segment) => segment.sourceLocator?.pageIndex === page)?.ordinal;
    if (ordinal !== undefined) return ordinal;
  }
  return undefined;
}
