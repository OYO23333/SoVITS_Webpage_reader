import type { TextItem, TextMarkedContent } from "pdfjs-dist/types/src/display/api";
import type { PageOffset } from "@/types/article";
import { normalizeText } from "@/core/segmentation/normalize";
import { joinPdfPages } from "./page-offsets";

/**
 * pdfjs-dist 的最小正文提取适配器。
 *
 * 职责边界：
 * - 只做文本层提取，不渲染 canvas、不做 OCR、不做分栏重排。
 * - 按 y 坐标把 TextItem 聚成视觉行，再把行拼成段落；PDF 的视觉硬换行在这里
 *   被拼回，segment-text.ts 的分句器不需要知道 PDF 的存在。
 * - 扫描版页面没有文本层时返回 pageCount 正确、text 为空、emptyTextLayer=true，
 *   不抛错，交由上层决定是否提示 OCR。
 *
 * 运行环境：MV3 扩展页（Workbench / Offscreen 等有 DOM 的页面）。Service Worker
 * 里没有 DOM，不保证 pdfjs 能初始化；不要把这里接到 background。
 *
 * worker / CMap 的加载权限（本机 Chromium 实测）：
 * - 扩展页（chrome-extension://<id>/...）里 new Worker 加载 chrome-extension:// 下的
 *   module worker 是允许的，无需 web_accessible_resources，manifest 也不用改。
 * - 若将来在内容脚本或页面上下文里调用，pdfjs/pdf.worker.min.mjs 与 pdfjs/cmaps/*
 *   必须由 wxt.config.ts 声明为 web_accessible_resources（matches 用目标站点），否则
 *   fetch 与动态 import 全部 ERR_FAILED。wxt.config.ts 归另一线程维护，本模块只暴露
 *   workerSrc / cMapUrl 两个注入点，不硬编码 manifest 假设。
 */

export type PdfBinaryInput = ArrayBuffer | Uint8Array;

export interface PdfPageText {
  pageNumber: number;
  text: string;
  lineCount: number;
}

export interface PdfExtractionMeta {
  format: "pdf";
  pageCount: number;
  parserVersion: string;
  emptyTextLayer: boolean;
}

export interface PdfDocumentMetadata {
  title?: string;
  author?: string;
}

export interface PdfExtractionResult {
  pages: PdfPageText[];
  text: string;
  /** 每页在 text 中的字符区间，空页为零宽占位。 */
  pageOffsets: PageOffset[];
  /** PDF Info 字典里的标题/作者；缺失或解析失败时为空对象，不影响正文提取。 */
  metadata: PdfDocumentMetadata;
  extractionMeta: PdfExtractionMeta;
}

export interface PdfTextExtractionOptions {
  /**
   * 覆盖 pdfjs worker 地址。扩展页默认使用
   * chrome.runtime.getURL("pdfjs/pdf.worker.min.mjs")。
   */
  workerSrc?: string;
  /**
   * 覆盖 CMap 目录。扩展页默认使用 chrome.runtime.getURL("pdfjs/cmaps/")。
   */
  cMapUrl?: string;
}

export type PdfExtractionErrorCode =
  | "EMPTY_INPUT"
  | "INVALID_INPUT"
  | "INVALID_PDF"
  | "PASSWORD_PROTECTED"
  | "WORKER_UNAVAILABLE"
  | "EXTRACTION_FAILED";

export class PdfExtractionError extends Error {
  readonly code: PdfExtractionErrorCode;

  constructor(code: PdfExtractionErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "PdfExtractionError";
    this.code = code;
  }
}

/** 与 scripts/copy-pdfjs-assets.mjs 的 EXPECTED_VERSION 保持一致。 */
export const PDFJS_PARSER_VERSION = "6.5.438";

const DEFAULT_WORKER_PATH = "pdfjs/pdf.worker.min.mjs";
const DEFAULT_CMAP_PATH = "pdfjs/cmaps/";
// CJK 标点、扩展 A、基本区、兼容表意、全角形式；PDF 里中文行之间不补空格。
const CJK_CHAR = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/u;

type PdfJsModule = typeof import("pdfjs-dist");

let pdfjsModule: Promise<PdfJsModule> | undefined;

function loadPdfJs(): Promise<PdfJsModule> {
  pdfjsModule ??= import("pdfjs-dist").catch((error: unknown) => {
    pdfjsModule = undefined;
    throw error;
  });
  return pdfjsModule;
}

function extensionUrl(path: string): string | undefined {
  if (typeof chrome === "undefined" || typeof chrome.runtime?.getURL !== "function") {
    return undefined;
  }
  try {
    return chrome.runtime.getURL(path);
  } catch {
    return undefined;
  }
}

function isNodeRuntime(): boolean {
  return typeof process !== "undefined" && Boolean(process.versions?.node);
}

/** pdfjs 要求 cMapUrl / standardFontDataUrl 以 "/" 结尾，否则同步抛 "Invalid factory url"。 */
function withTrailingSlash(url: string | undefined): string | undefined {
  if (!url) return undefined;
  return url.endsWith("/") ? url : `${url}/`;
}

function toBytes(input: PdfBinaryInput): Uint8Array {
  if (input instanceof Uint8Array) {
    if (input.byteLength === 0) {
      throw new PdfExtractionError("EMPTY_INPUT", "PDF 数据为空，无法提取正文。");
    }
    // pdfjs 会把 TypedArray transfer 给 worker，复制一份避免调用方的 buffer 被 detach。
    return new Uint8Array(input);
  }
  if (input instanceof ArrayBuffer) {
    if (input.byteLength === 0) {
      throw new PdfExtractionError("EMPTY_INPUT", "PDF 数据为空，无法提取正文。");
    }
    return new Uint8Array(input.slice(0));
  }
  throw new PdfExtractionError("INVALID_INPUT", "PDF 输入必须是 ArrayBuffer 或 Uint8Array。");
}

function mapLoadError(error: unknown, pdfjs: PdfJsModule): PdfExtractionError {
  if (error instanceof PdfExtractionError) return error;

  const name = error instanceof Error ? error.name : "";
  const message = error instanceof Error ? error.message : String(error);

  if (name === "PasswordException" || /password/i.test(message)) {
    return new PdfExtractionError("PASSWORD_PROTECTED", "PDF 已加密，暂不支持需要密码的文件。", {
      cause: error,
    });
  }
  if (
    error instanceof pdfjs.InvalidPDFException ||
    name === "InvalidPDFException" ||
    /invalid pdf|invalid pdf structure|not a pdf/i.test(message)
  ) {
    return new PdfExtractionError("INVALID_PDF", "无法解析 PDF：文件损坏或不是有效的 PDF。", {
      cause: error,
    });
  }
  return new PdfExtractionError("EXTRACTION_FAILED", `PDF 解析失败：${message}`, {
    cause: error,
  });
}

interface PositionedText {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

function isTextItem(item: TextItem | TextMarkedContent): item is TextItem {
  return "str" in item && typeof item.str === "string";
}

function toPositioned(item: TextItem): PositionedText | null {
  if (!item.str) return null;
  const transform = Array.isArray(item.transform) ? item.transform : [];
  const x = Number(transform[4]);
  const y = Number(transform[5]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

  const transformHeight = Math.abs(Number(transform[3]));
  const height =
    Number.isFinite(item.height) && item.height > 0
      ? item.height
      : Number.isFinite(transformHeight) && transformHeight > 0
        ? transformHeight
        : 10;
  const width =
    Number.isFinite(item.width) && item.width > 0 ? item.width : item.str.length * height * 0.5;

  return { str: item.str, x, y, width, height };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0;
  const left = sorted[middle - 1] ?? 0;
  const right = sorted[middle] ?? 0;
  return (left + right) / 2;
}

function groupItemsIntoLines(items: TextItem[]): PositionedText[][] {
  const positioned = items
    .map(toPositioned)
    .filter((item): item is PositionedText => item !== null);
  if (positioned.length === 0) return [];

  const tolerance = Math.max(2, median(positioned.map((item) => item.height)) * 0.5);
  const sorted = positioned.slice().sort((a, b) => b.y - a.y || a.x - b.x);

  const lines: PositionedText[][] = [];
  for (const item of sorted) {
    const line = lines[lines.length - 1];
    const anchor = line?.[0];
    if (line && anchor && Math.abs(item.y - anchor.y) <= tolerance) {
      line.push(item);
    } else {
      lines.push([item]);
    }
  }
  for (const line of lines) line.sort((a, b) => a.x - b.x);
  return lines;
}

function isCjk(char: string): boolean {
  return char !== "" && CJK_CHAR.test(char);
}

function needsSpace(previous: PositionedText, current: PositionedText, text: string): boolean {
  const last = text.at(-1) ?? "";
  const first = current.str.at(0) ?? "";
  if (/\s/u.test(last) || /\s/u.test(first)) return false;
  if (isCjk(last) || isCjk(first)) return false;
  const gap = current.x - (previous.x + previous.width);
  return gap > Math.max(1, Math.min(previous.height, current.height) * 0.25);
}

function joinLineItems(items: PositionedText[]): string {
  let text = "";
  let previous: PositionedText | undefined;
  for (const item of items) {
    if (!item.str) continue;
    if (previous && needsSpace(previous, item, text)) text += " ";
    text += item.str;
    previous = item;
  }
  return text.replace(/^[ \t]+/u, "").replace(/[ \t]+$/u, "");
}

function joinParagraphLines(lines: string[]): string {
  let result = "";
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (!result) {
      result = line;
      continue;
    }
    const last = result.at(-1) ?? "";
    const first = line.at(0) ?? "";
    if (last === "-" && /[A-Za-z]/u.test(first)) {
      // 保留连字符：inter- + national -> inter-national，避免误删复合词。
      result += line;
    } else if (isCjk(last) || isCjk(first)) {
      result += line;
    } else {
      result += ` ${line}`;
    }
  }
  return result;
}

interface LineInfo {
  text: string;
  y: number;
  height: number;
}

function groupLinesIntoParagraphs(lines: PositionedText[][]): string[] {
  const infos: LineInfo[] = lines
    .map((line) => {
      const text = joinLineItems(line);
      if (!text) return null;
      const y = line.reduce((sum, item) => sum + item.y, 0) / line.length;
      return { text, y, height: median(line.map((item) => item.height)) };
    })
    .filter((info): info is LineInfo => info !== null);
  if (infos.length === 0) return [];

  const medianHeight = median(infos.map((info) => info.height));
  const gaps: number[] = [];
  for (let index = 1; index < infos.length; index += 1) {
    const previous = infos[index - 1];
    const current = infos[index];
    if (!previous || !current) continue;
    const gap = previous.y - current.y;
    if (gap > 0) gaps.push(gap);
  }
  const typicalGap = median(gaps.filter((gap) => gap <= medianHeight * 3)) || medianHeight * 1.2;
  const paragraphBreak = Math.max(medianHeight * 1.6, typicalGap * 1.45);

  const paragraphs: string[] = [];
  let currentLines: string[] = [];
  for (let index = 0; index < infos.length; index += 1) {
    const info = infos[index];
    if (!info) continue;
    const previous = infos[index - 1];
    if (previous && previous.y - info.y > paragraphBreak) {
      paragraphs.push(joinParagraphLines(currentLines));
      currentLines = [];
    }
    currentLines.push(info.text);
  }
  if (currentLines.length > 0) paragraphs.push(joinParagraphLines(currentLines));
  return paragraphs.filter((paragraph) => paragraph.length > 0);
}

/**
 * 从 PDF 二进制中提取文本层。
 *
 * 返回的 pages 与 PDF 页一一对应；没有文本层的页面 text 为空。整体没有任何文本时
 * extractionMeta.emptyTextLayer 为 true（扫描版），调用方据此决定是否走 OCR。
 */
export async function extractPdfText(
  input: PdfBinaryInput,
  options: PdfTextExtractionOptions = {},
): Promise<PdfExtractionResult> {
  const data = toBytes(input);
  const pdfjs = await loadPdfJs();
  if (pdfjs.version !== PDFJS_PARSER_VERSION) {
    throw new PdfExtractionError(
      "EXTRACTION_FAILED",
      `pdfjs-dist 版本 ${pdfjs.version} 与预期 ${PDFJS_PARSER_VERSION} 不一致；` +
        "请重新执行 scripts/copy-pdfjs-assets.mjs 并同步常量。",
    );
  }

  const workerSrc = options.workerSrc ?? extensionUrl(DEFAULT_WORKER_PATH);
  if (workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  } else if (!isNodeRuntime()) {
    throw new PdfExtractionError(
      "WORKER_UNAVAILABLE",
      "未找到 PDF worker 地址：扩展页需要先复制 pdfjs 静态资源，或显式传入 workerSrc。",
    );
  }

  const cMapUrl = withTrailingSlash(options.cMapUrl ?? extensionUrl(DEFAULT_CMAP_PATH));
  // getDocument 本身可能同步抛错（data 类型非法、cMapUrl 缺结尾斜杠），不能只 catch await。
  let loadingTask: ReturnType<typeof pdfjs.getDocument>;
  try {
    loadingTask = pdfjs.getDocument({
      data,
      useSystemFonts: true,
      ...(cMapUrl ? { cMapUrl, cMapPacked: true } : {}),
    });
  } catch (error) {
    throw mapLoadError(error, pdfjs);
  }

  let document: Awaited<typeof loadingTask.promise>;
  try {
    document = await loadingTask.promise;
  } catch (error) {
    // 加载失败时 loadingTask 仍需销毁，否则 worker/传输层会留在内存里。
    await loadingTask.destroy().catch(() => undefined);
    throw mapLoadError(error, pdfjs);
  }

  const metadata: PdfDocumentMetadata = {};
  try {
    const { info } = await document.getMetadata();
    const raw = info as unknown as Record<string, unknown> | null | undefined;
    const title = typeof raw?.Title === "string" ? raw.Title.trim() : "";
    const author = typeof raw?.Author === "string" ? raw.Author.trim() : "";
    if (title) metadata.title = title;
    if (author) metadata.author = author;
  } catch {
    // 元数据是可选的：没有 Info 字典或编码异常都不应让正文提取失败。
  }

  const pageCount = document.numPages;
  const pages: PdfPageText[] = [];
  try {
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      try {
        const content = await page.getTextContent();
        const items = content.items.filter(isTextItem);
        const lines = groupItemsIntoLines(items);
        const text = normalizeText(groupLinesIntoParagraphs(lines).join("\n\n"));
        pages.push({ pageNumber, text, lineCount: lines.length });
      } finally {
        page.cleanup();
      }
    }
  } catch (error) {
    throw mapLoadError(error, pdfjs);
  } finally {
    // v6 的 PDFDocumentProxy 没有 destroy()，销毁入口在 loadingTask 上。
    await loadingTask.destroy().catch(() => undefined);
  }

  const { text, pageOffsets } = joinPdfPages(pages);

  return {
    pages,
    text,
    pageOffsets,
    metadata,
    extractionMeta: {
      format: "pdf",
      pageCount,
      parserVersion: pdfjs.version,
      emptyTextLayer: text.length === 0,
    },
  };
}
