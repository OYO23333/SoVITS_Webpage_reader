import type { ArticleSegment, PageOffset } from "@/types/article";
import { findPageIndexAt } from "@/core/extraction/pdf/page-locator";
import { createId } from "@/utils/id";
import { SEGMENTER_VERSION } from "./constants";
import { normalizeText } from "./normalize";
import { splitLongSegment } from "./split-long-segment";
import { splitSentences } from "./sentence-boundary";
import { sha256 } from "./fingerprint";

export interface SegmentationOptions {
  minLength?: number;
  maxLength?: number;
  /** PDF 页边界；提供时给分句写入 1 起的 pageIndex。 */
  pageOffsets?: PageOffset[];
}

interface DraftSegment {
  text: string;
  paragraphIndex: number;
  /** 相对规范化后全文的字符范围，用于高亮与续播。 */
  charStart: number;
  charEnd: number;
  /** PDF 页码，跨页句取起始页；非 PDF 来源保持 undefined。 */
  pageIndex?: number;
}

const PARAGRAPH_SEPARATOR = /\n{2,}|\n/g;
const HASH_CONCURRENCY = 8;

function hashInBatches(values: string[]): Promise<string[]> {
  const results = new Array<string>(values.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(HASH_CONCURRENCY, values.length) }, async () => {
    while (true) {
      const index = next++;
      if (index >= values.length) return;
      results[index] = await sha256(values[index]!);
    }
  });
  return Promise.all(workers).then(() => results);
}

/**
 * 分句结果携带原始字符范围。过短片段合并时直接取原文切片，
 * 不插入原文中不存在的空格，避免 charStart/charEnd 与文本引文漂移。
 */
export function splitText(text: string, options: SegmentationOptions = {}): DraftSegment[] {
  const minLength = options.minLength ?? 12;
  const maxLength = options.maxLength ?? 180;
  const normalized = normalizeText(text);
  const drafts: DraftSegment[] = [];
  let paragraphIndex = 0;

  const processParagraph = (raw: string, absoluteStart: number): void => {
    const leadingWhitespace = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    if (!trimmed) return;
    const base = absoluteStart + leadingWhitespace;

    let sentenceCursor = 0;
    for (const sentence of splitSentences(trimmed)) {
      const sentenceIndex = trimmed.indexOf(sentence, sentenceCursor);
      const sentenceStart = base + (sentenceIndex >= 0 ? sentenceIndex : sentenceCursor);
      if (sentenceIndex >= 0) sentenceCursor = sentenceIndex + sentence.length;

      let partCursor = 0;
      for (const part of splitLongSegment(sentence, maxLength)) {
        const partIndex = sentence.indexOf(part, partCursor);
        const partStart = sentenceStart + (partIndex >= 0 ? partIndex : partCursor);
        if (partIndex >= 0) partCursor = partIndex + part.length;
        const pageIndex = options.pageOffsets
          ? findPageIndexAt(options.pageOffsets, partStart)
          : undefined;
        drafts.push({
          text: part,
          paragraphIndex,
          charStart: partStart,
          charEnd: partStart + part.length,
          ...(pageIndex === undefined ? {} : { pageIndex }),
        });
      }
    }
  };

  let cursor = 0;
  for (const match of normalized.matchAll(PARAGRAPH_SEPARATOR)) {
    const index = match.index ?? 0;
    processParagraph(normalized.slice(cursor, index), cursor);
    cursor = index + match[0].length;
    paragraphIndex++;
  }
  processParagraph(normalized.slice(cursor), cursor);

  // 只向后合并过短片段，保持文章顺序；单个超长片段已先按标点拆分。
  const merged: DraftSegment[] = [];
  for (const draft of drafts) {
    const previous = merged.at(-1);
    if (
      previous &&
      previous.text.length < minLength &&
      previous.paragraphIndex === draft.paragraphIndex
    ) {
      const mergedText = normalized.slice(previous.charStart, draft.charEnd);
      if (mergedText.length <= maxLength) {
        previous.text = mergedText;
        previous.charEnd = draft.charEnd;
        continue;
      }
    }
    merged.push({ ...draft });
  }
  return merged;
}

export async function createSegments(
  articleId: string,
  text: string,
  options?: SegmentationOptions,
): Promise<ArticleSegment[]> {
  const normalized = normalizeText(text);
  const drafts = splitText(normalized, options);
  const normalizedTexts = drafts.map((draft) => normalizeText(draft.text));
  const textHashes = await hashInBatches(normalizedTexts);
  const createdAt = Date.now();

  return drafts.map((draft, ordinal) => ({
    id: createId("segment"),
    articleId,
    ordinal,
    text: draft.text,
    normalizedText: normalizedTexts[ordinal]!,
    textHash: textHashes[ordinal]!,
    charStart: draft.charStart,
    charEnd: draft.charEnd,
    paragraphIndex: draft.paragraphIndex,
    sourceLocator: {
      paragraphIndex: draft.paragraphIndex,
      ...(draft.pageIndex === undefined ? {} : { pageIndex: draft.pageIndex }),
      textQuote: {
        prefix: normalized.slice(Math.max(0, draft.charStart - 40), draft.charStart),
        exact: draft.text,
        suffix: normalized.slice(draft.charEnd, Math.min(normalized.length, draft.charEnd + 40)),
      },
    },
    createdAt,
  }));
}

export { SEGMENTER_VERSION };
