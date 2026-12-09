import { Readability } from "@mozilla/readability";
import type { ExtractedArticle } from "@/types/article";
import { normalizeText } from "@/core/segmentation/normalize";
import { AppError } from "@/utils/errors";
import type {
  PdfExtractionErrorCode,
  PdfExtractionResult,
  PdfTextExtractionOptions,
} from "./pdf/pdf-text-extractor";

const REMOVED_TAGS = "script,style,noscript,nav,footer,aside,form,iframe,svg,canvas";
const CONTENT_BLOCKS = "p,h1,h2,h3,h4,li,blockquote,pre,td,th,figcaption";

export function extractArticle(document: Document): ExtractedArticle {
  const clone = document.cloneNode(true) as Document;
  clone.querySelectorAll(REMOVED_TAGS).forEach((node) => node.remove());
  clone.querySelectorAll('[data-gpt-sovits-overlay="true"]').forEach((node) => node.remove());
  clone.querySelectorAll("*").forEach((node) => {
    if (
      node instanceof HTMLElement &&
      (node.hidden ||
        node.getAttribute("aria-hidden") === "true" ||
        node.style.display === "none" ||
        node.style.visibility === "hidden")
    ) {
      node.remove();
    }
  });
  const parsed = new Readability(clone, { charThreshold: 100 }).parse();
  const container = document.createElement("div");
  container.innerHTML = parsed?.content ?? clone.body?.innerHTML ?? "";
  container.querySelectorAll(REMOVED_TAGS).forEach((node) => node.remove());
  const paragraphs = Array.from(container.querySelectorAll(CONTENT_BLOCKS))
    .filter((node) => {
      // 排除同时包含在列表/引用等容器内产生的重复文本；标题允许位于正文容器内。
      if (/^H[1-6]$/.test(node.tagName)) return true;
      return !node.parentElement?.closest("p,li,blockquote,pre,td,th,figcaption");
    })
    .map((node) => normalizeText(node.textContent ?? ""))
    .filter(Boolean);
  const rawText = normalizeText(
    paragraphs.length ? paragraphs.join("\n\n") : (container.textContent ?? ""),
  );
  if (!rawText) throw new Error("没有提取到正文，请在页面选择文字或手动粘贴。");
  return {
    title: parsed?.title || document.title || "未命名文章",
    ...(parsed?.byline ? { author: parsed.byline } : {}),
    ...(document.location?.href ? { sourceUrl: document.location.href } : {}),
    ...(document.documentElement.lang ? { language: document.documentElement.lang } : {}),
    rawText,
    paragraphs: paragraphs.length ? paragraphs : [rawText],
  };
}

const PDF_MAGIC = "%PDF-";

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  let text = "";
  const end = Math.min(bytes.byteLength, start + length);
  for (let index = start; index < end; index += 1) {
    text += String.fromCharCode(bytes[index] ?? 0);
  }
  return text;
}

/**
 * 判断输入是否应按 PDF 处理：魔数优先，扩展名兜底。
 *
 * - 只认文件头 5 字节 `%PDF-`：扩展名由用户或下载器决定，不可信；反过来，没有
 *   扩展名或扩展名写错的 PDF 也能靠魔数识别。
 * - 魔数不命中时才看扩展名：让头部被前置垃圾破坏、但仍自称 .pdf 的文件进入 PDF
 *   解析器，由 pdfjs 给出 INVALID_PDF，而不是把它当 HTML 交给 Readability。
 * - 普通 HTML 两个条件都不满足，继续走原来的网页提取路径。
 */
export function isPdfBinary(input: Uint8Array | ArrayBuffer, fileName?: string): boolean {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength >= PDF_MAGIC.length && readAscii(bytes, 0, PDF_MAGIC.length) === PDF_MAGIC) {
    return true;
  }
  return typeof fileName === "string" && /\.pdf$/iu.test(fileName.trim());
}

export interface PdfArticleOptions extends PdfTextExtractionOptions {
  /** 文件输入框给出的文件名，用于 PDF metadata 没有 Title 时回退标题。 */
  fileName?: string;
}

export interface PdfArticleResult extends ExtractedArticle {
  extractionMeta: Record<string, unknown>;
}

/** PdfExtractionError.code -> 用户可见错误码。文案集中在 utils/error-catalog.ts。 */
export function mapPdfExtractionError(error: {
  code: PdfExtractionErrorCode;
  message: string;
}): AppError {
  return new AppError(`PDF_${error.code}`, error.message);
}

function titleFromFileName(fileName: string | undefined): string | undefined {
  if (!fileName) return undefined;
  const base = fileName.split(/[\\/]/u).pop() ?? fileName;
  const title = base.replace(/\.pdf$/iu, "").trim();
  return title || undefined;
}

/**
 * 把 PDF 二进制转换成与网页提取一致的 ExtractedArticle。
 *
 * 扫描版（没有文本层）不抛错：rawText 为空、extractionMeta.emptyTextLayer 为 true，
 * 由上层提示“可能是扫描件”，而不是静默保存空文章。
 */
export async function extractPdfArticle(
  input: Uint8Array | ArrayBuffer,
  options: PdfArticleOptions = {},
): Promise<PdfArticleResult> {
  // pdfjs 只在真正解析 PDF 时动态加载：extract-article.ts 同时被内容脚本引用，
  // 静态引入会把约 1 MB 的 pdfjs 打进 reader.js。
  const { extractPdfText, PdfExtractionError } = await import("./pdf/pdf-text-extractor");
  let result: PdfExtractionResult;
  try {
    result = await extractPdfText(input, {
      ...(options.workerSrc ? { workerSrc: options.workerSrc } : {}),
      ...(options.cMapUrl ? { cMapUrl: options.cMapUrl } : {}),
    });
  } catch (error) {
    if (error instanceof PdfExtractionError) throw mapPdfExtractionError(error);
    throw error;
  }

  const rawText = result.pages
    .map((page) => page.text)
    .filter(Boolean)
    .join("\n\n");
  const title = result.metadata.title || titleFromFileName(options.fileName) || "PDF 文档";
  return {
    title,
    ...(result.metadata.author ? { author: result.metadata.author } : {}),
    rawText,
    paragraphs: rawText
      ? rawText
          .split(/\n{2,}/u)
          .map((paragraph) => paragraph.trim())
          .filter(Boolean)
      : [],
    extractionMeta: { ...result.extractionMeta },
  };
}
