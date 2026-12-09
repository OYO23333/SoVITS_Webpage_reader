import type { PageOffset } from "@/types/article";

/**
 * 页边界与规范化正文必须同时来自同一次拼接。
 * 长度不匹配时返回 undefined，由调用方忽略页码，不把错误偏移写进文章。
 */
export function isPageOffsetsConsistent(text: string, offsets: PageOffset[]): boolean {
  let previousEnd = 0;
  for (let index = 0; index < offsets.length; index += 1) {
    const offset = offsets[index];
    if (!offset || offset.pageNumber !== index + 1) return false;
    if (offset.endChar < offset.startChar || offset.endChar > text.length) return false;
    if (offset.startChar < previousEnd) return false;
    const gap = offset.startChar - previousEnd;
    // 页间只允许无间隔（空页占位）或正好一个段落分隔符。
    if (gap !== 0 && (gap !== 2 || text.slice(previousEnd, offset.startChar) !== "\n\n")) {
      return false;
    }
    previousEnd = offset.endChar;
  }
  return offsets.length > 0 && previousEnd === text.length;
}

/** 按字符起点反查页码。空页零宽，跨页句归起始页。 */
export function findPageIndexAt(offsets: PageOffset[], charStart: number): number | undefined {
  const offset = offsets.find(
    (item) =>
      item.endChar > item.startChar && charStart >= item.startChar && charStart < item.endChar,
  );
  return offset?.pageNumber;
}
