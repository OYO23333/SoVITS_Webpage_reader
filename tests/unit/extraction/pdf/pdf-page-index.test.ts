import { describe, expect, it } from "vitest";
import { createSegments, splitText } from "@/core/segmentation/segment-text";
import { extractPdfArticle } from "@/core/extraction/extract-article";
import { findPageIndexAt, isPageOffsetsConsistent } from "@/core/extraction/pdf/page-locator";
import { findOrdinalForPage } from "@/core/extraction/pdf/page-navigation";
import { buildPdf } from "./make-pdf";

describe("PDF 页码边界", () => {
  it("多页与空页都保留页码占位，字符区间可反查", async () => {
    const bytes = buildPdf([
      { lines: ["First page sentence."] },
      { blank: true },
      { lines: ["Third page sentence."] },
    ]);

    const article = await extractPdfArticle(bytes, { fileName: "pages.pdf" });

    expect(article.rawText).toBe("First page sentence.\n\nThird page sentence.");
    expect(article.pageOffsets).toEqual([
      { pageNumber: 1, startChar: 0, endChar: 20 },
      { pageNumber: 2, startChar: 20, endChar: 20 },
      { pageNumber: 3, startChar: 22, endChar: 42 },
    ]);
    expect(isPageOffsetsConsistent(article.rawText, article.pageOffsets!)).toBe(true);
    expect(findPageIndexAt(article.pageOffsets!, 0)).toBe(1);
    expect(findPageIndexAt(article.pageOffsets!, 20)).toBeUndefined();
    expect(findPageIndexAt(article.pageOffsets!, 22)).toBe(3);

    const pageOffsets = [
      { pageNumber: 1, startChar: 0, endChar: 20 },
      { pageNumber: 2, startChar: 20, endChar: 20 },
      { pageNumber: 3, startChar: 22, endChar: 42 },
    ];

    const segments = await createSegments("pdf", article.rawText, {
      pageOffsets,
      minLength: 5,
    });
    expect(segments.map((segment) => segment.sourceLocator?.pageIndex)).toEqual([1, 3]);
    expect(segments.some((segment) => segment.sourceLocator?.pageIndex === 2)).toBe(false);
  });

  it("跨页句归起始页，不被页边界拆成新的朗读句", () => {
    const text = "A".repeat(200) + "。\n\n" + "B".repeat(20) + "。";
    const pageOffsets = [
      { pageNumber: 1, startChar: 0, endChar: 201 },
      { pageNumber: 2, startChar: 203, endChar: 224 },
    ];

    const drafts = splitText(text, { pageOffsets, maxLength: 300 });

    expect(drafts).toHaveLength(2);
    expect(drafts[0]?.pageIndex).toBe(1);
    expect(drafts[0]?.charStart).toBe(0);
    expect(drafts[0]?.charEnd).toBe(201);
    expect(drafts[1]?.pageIndex).toBe(2);

    // 分句器合并短片段后仍归起始页，不因为跨页拆成新的朗读句。
    const merged = splitText(text, { pageOffsets, maxLength: 300, minLength: 250 });
    expect(merged[0]?.pageIndex).toBe(1);
  });

  it("网页分句不写 pageIndex", async () => {
    const segments = await createSegments("web", "这是网页正文的一句话，长度足够独立成句。");

    expect(segments[0]?.sourceLocator?.pageIndex).toBeUndefined();
  });

  it("跳到空页时定位到下一页第一句，越界不跳转", async () => {
    const segments = await createSegments("pdf", "First page sentence.\n\nThird page sentence.", {
      pageOffsets: [
        { pageNumber: 1, startChar: 0, endChar: 20 },
        { pageNumber: 2, startChar: 20, endChar: 20 },
        { pageNumber: 3, startChar: 22, endChar: 42 },
      ],
      minLength: 5,
    });
    const pageOffsets = [
      { pageNumber: 1, startChar: 0, endChar: 20 },
      { pageNumber: 2, startChar: 20, endChar: 20 },
      { pageNumber: 3, startChar: 22, endChar: 42 },
    ];

    expect(findOrdinalForPage(segments, pageOffsets, 1)).toBe(0);
    expect(findOrdinalForPage(segments, pageOffsets, 2)).toBe(1);
    expect(findOrdinalForPage(segments, pageOffsets, 3)).toBe(1);
    expect(findOrdinalForPage(segments, pageOffsets, 4)).toBeUndefined();
    expect(findOrdinalForPage(segments, pageOffsets, 0)).toBeUndefined();
  });
});
