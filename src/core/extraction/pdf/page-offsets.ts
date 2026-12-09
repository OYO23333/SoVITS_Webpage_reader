import type { PageOffset } from "@/types/article";

/** 按 PDF 页码顺序拼接正文，并记录每页在拼接文本中的字符区间。 */
export function joinPdfPages(
  pages: Array<{ pageNumber: number; text: string }>,
  separator = "\n\n",
): { text: string; pageOffsets: PageOffset[] } {
  const pageOffsets: PageOffset[] = [];
  const chunks: string[] = [];
  let cursor = 0;
  for (const page of pages) {
    // 分隔符只在真正有正文的页前插入，空页不额外占用正文位置。
    if (page.text && chunks.length > 0) {
      cursor += separator.length;
      chunks.push(separator);
    }
    const startChar = cursor;
    if (page.text) {
      chunks.push(page.text);
      cursor += page.text.length;
    }
    // 空页保留页码占位，不产生正文，也不产生分句。
    pageOffsets.push({ pageNumber: page.pageNumber, startChar, endChar: cursor });
  }
  return { text: chunks.join(""), pageOffsets };
}
