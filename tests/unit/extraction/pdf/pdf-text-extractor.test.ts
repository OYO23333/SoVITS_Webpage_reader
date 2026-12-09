import { describe, expect, it } from "vitest";
import { extractPdfText, PdfExtractionError } from "@/core/extraction/pdf/pdf-text-extractor";
import { buildPdf } from "./make-pdf";

describe("PDF 文本提取", () => {
  it("提取单页文本与元数据", async () => {
    const result = await extractPdfText(buildPdf([{ lines: ["Hello PDF"] }]));

    expect(result.extractionMeta).toEqual({
      format: "pdf",
      pageCount: 1,
      parserVersion: "6.5.438",
      emptyTextLayer: false,
    });
    expect(result.pages).toHaveLength(1);
    expect(result.pages[0]?.pageNumber).toBe(1);
    expect(result.pages[0]?.lineCount).toBeGreaterThan(0);
    expect(result.text).toContain("Hello PDF");
  });

  it("多页按页返回并拼接全文", async () => {
    const result = await extractPdfText(
      buildPdf([{ lines: ["First page"] }, { lines: ["Second page"] }]),
    );

    expect(result.extractionMeta.pageCount).toBe(2);
    expect(result.pages.map((page) => page.pageNumber)).toEqual([1, 2]);
    expect(result.text).toContain("First page");
    expect(result.text).toContain("Second page");
  });

  it("视觉硬换行在适配器层拼回", async () => {
    const result = await extractPdfText(buildPdf([{ lines: ["Hello", "PDF"] }]));

    expect(result.pages[0]?.lineCount).toBe(2);
    expect(result.text).toBe("Hello PDF");
  });

  it("扫描版页面没有文本层时返回空文本并标记", async () => {
    const result = await extractPdfText(buildPdf([{ blank: true }]));

    expect(result.extractionMeta.pageCount).toBe(1);
    expect(result.extractionMeta.emptyTextLayer).toBe(true);
    expect(result.text).toBe("");
    expect(result.pages[0]?.text).toBe("");
    expect(result.pages[0]?.lineCount).toBe(0);
  });

  it("空输入抛出 EMPTY_INPUT", async () => {
    await expect(extractPdfText(new Uint8Array(0))).rejects.toMatchObject({
      name: "PdfExtractionError",
      code: "EMPTY_INPUT",
    });
  });

  it("损坏的 PDF 抛出可识别的 INVALID_PDF", async () => {
    const bytes = new TextEncoder().encode("这不是 PDF");

    await expect(extractPdfText(bytes)).rejects.toMatchObject({
      name: "PdfExtractionError",
      code: "INVALID_PDF",
    });
  });

  it("错误可被 instanceof 捕获", async () => {
    await expect(extractPdfText(new Uint8Array(0))).rejects.toBeInstanceOf(PdfExtractionError);
  });

  it("不 detach 调用方传入的 Uint8Array", async () => {
    const bytes = buildPdf([{ lines: ["Hello PDF"] }]);

    await extractPdfText(bytes);

    expect(bytes.byteLength).toBeGreaterThan(0);
  });

  it("cMapUrl 缺少结尾斜杠时自动补齐，不触发 getDocument 同步抛错", async () => {
    const result = await extractPdfText(buildPdf([{ lines: ["Hello PDF"] }]), {
      cMapUrl: "/cmaps",
    });

    expect(result.text).toContain("Hello PDF");
  });

  it("非 ArrayBuffer/Uint8Array 输入抛出 INVALID_INPUT", async () => {
    await expect(extractPdfText("not-bytes" as unknown as Uint8Array)).rejects.toMatchObject({
      name: "PdfExtractionError",
      code: "INVALID_INPUT",
    });
  });
});
