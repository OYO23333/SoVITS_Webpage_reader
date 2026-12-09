import { describe, expect, it } from "vitest";
import {
  extractPdfArticle,
  isPdfBinary,
  mapPdfExtractionError,
} from "@/core/extraction/extract-article";
import { toUserMessage } from "@/utils/error-messages";
import { AppError } from "@/utils/errors";
import { buildPdf } from "./make-pdf";

const HTML = new TextEncoder().encode(
  "<!doctype html><html><head><title>普通网页</title></head><body><p>网页正文</p></body></html>",
);

describe("PDF 路由判断", () => {
  it("魔数 %PDF- 命中时按 PDF 处理，即使扩展名是 .txt", () => {
    const bytes = buildPdf([{ lines: ["Hello PDF"] }]);

    expect(isPdfBinary(bytes)).toBe(true);
    expect(isPdfBinary(bytes, "download.txt")).toBe(true);
  });

  it("接受 ArrayBuffer 输入", () => {
    const bytes = buildPdf([{ lines: ["Hello PDF"] }]);
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;

    expect(isPdfBinary(buffer)).toBe(true);
  });

  it("魔数不命中时用 .pdf 扩展名兜底", () => {
    const garbage = new TextEncoder().encode("garbage header without magic");

    expect(isPdfBinary(garbage, "broken.PDF")).toBe(true);
    expect(isPdfBinary(garbage)).toBe(false);
  });

  it("普通 HTML 不被判成 PDF", () => {
    expect(isPdfBinary(HTML)).toBe(false);
    expect(isPdfBinary(HTML, "index.html")).toBe(false);
    expect(isPdfBinary(HTML, "article.htm")).toBe(false);
  });

  it("没有魔数但扩展名是 .pdf 时交给 PDF 解析器，而不是当 HTML 处理", () => {
    // 头部损坏的 .pdf 会得到明确的 INVALID_PDF，而不是被 Readability 静默解析成网页。
    expect(isPdfBinary(HTML, "fake.pdf")).toBe(true);
  });
});

describe("PDF -> ExtractedArticle 映射", () => {
  it("优先使用 PDF metadata 的 Title", async () => {
    const bytes = buildPdf([{ lines: ["Body text"] }], { title: "Fixture Title" });

    const article = await extractPdfArticle(bytes, { fileName: "fallback-name.pdf" });

    expect(article.title).toBe("Fixture Title");
  });

  it("metadata 没有 Title 时回退文件名并去掉 .pdf", async () => {
    const bytes = buildPdf([{ lines: ["Body text"] }]);

    const article = await extractPdfArticle(bytes, { fileName: "我的论文.pdf" });

    expect(article.title).toBe("我的论文");
  });

  it("既没有 metadata Title 也没有文件名时使用默认标题", async () => {
    const bytes = buildPdf([{ lines: ["Body text"] }]);

    const article = await extractPdfArticle(bytes);

    expect(article.title).toBe("PDF 文档");
  });

  it("多页正文用空行拼接，并透传 extractionMeta 与作者", async () => {
    const bytes = buildPdf([{ lines: ["First page"] }, { lines: ["Second page"] }], {
      author: "Fixture Author",
    });

    const article = await extractPdfArticle(bytes, { fileName: "two-pages.pdf" });

    expect(article.rawText).toBe("First page\n\nSecond page");
    expect(article.paragraphs).toEqual(["First page", "Second page"]);
    expect(article.author).toBe("Fixture Author");
    expect(article.extractionMeta).toEqual({
      format: "pdf",
      pageCount: 2,
      parserVersion: "6.5.438",
      emptyTextLayer: false,
    });
  });

  it("扫描件（没有文本层）不抛错，返回 emptyTextLayer 标记", async () => {
    const bytes = buildPdf([{ blank: true }]);

    const article = await extractPdfArticle(bytes, { fileName: "scan.pdf" });

    expect(article.rawText).toBe("");
    expect(article.paragraphs).toEqual([]);
    expect(article.title).toBe("scan");
    expect(article.extractionMeta.emptyTextLayer).toBe(true);
    expect(article.extractionMeta.pageCount).toBe(1);
  });
});

describe("PDF 错误映射", () => {
  it("密码保护映射为 PDF_PASSWORD_PROTECTED 并给出中文提示", () => {
    const error = mapPdfExtractionError({
      code: "PASSWORD_PROTECTED",
      message: "PDF 已加密",
    });

    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe("PDF_PASSWORD_PROTECTED");
    expect(toUserMessage(error)).toContain("密码保护");
  });

  it("损坏的 PDF 在路由层映射为 PDF_INVALID_PDF", async () => {
    const bytes = new TextEncoder().encode("这不是 PDF");

    await expect(extractPdfArticle(bytes)).rejects.toMatchObject({
      name: "AppError",
      code: "PDF_INVALID_PDF",
    });
  });

  it("空输入映射为 PDF_EMPTY_INPUT", async () => {
    await expect(extractPdfArticle(new Uint8Array(0))).rejects.toMatchObject({
      name: "AppError",
      code: "PDF_EMPTY_INPUT",
    });
  });
});
