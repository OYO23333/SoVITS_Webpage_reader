export type SourceType = "page" | "selection" | "manual" | "pdf";

export interface TextQuote {
  prefix: string;
  exact: string;
  suffix: string;
}

export interface SourceLocator {
  paragraphIndex?: number;
  textQuote?: TextQuote;
  cssPath?: string;
  /** PDF 页码，1 起，与阅读器展示的“第 N 页”一致；网页来源不设置。 */
  pageIndex?: number;
}

/** PDF 页在规范化全文中的字符区间 [startChar, endChar)；空页是零宽占位。 */
export interface PageOffset {
  pageNumber: number;
  startChar: number;
  endChar: number;
}

export interface Article {
  id: string;
  sourceType: SourceType;
  sourceUrl?: string;
  canonicalUrl?: string;
  pageTitle?: string;
  title: string;
  author?: string;
  language?: string;
  rawText: string;
  /** PDF 页边界，拼接 rawText 时生成；非 PDF 文章不设置。 */
  pageOffsets?: PageOffset[];
  contentHash: string;
  segmenterVersion: number;
  segmentCount: number;
  characterCount: number;
  extractionMeta?: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number;
}

export interface ArticleSegment {
  id: string;
  articleId: string;
  ordinal: number;
  text: string;
  normalizedText: string;
  textHash: string;
  charStart: number;
  charEnd: number;
  paragraphIndex?: number;
  sourceLocator?: SourceLocator;
  createdAt: number;
}

export interface ExtractedArticle {
  title: string;
  author?: string;
  sourceUrl?: string;
  language?: string;
  rawText: string;
  paragraphs: string[];
  pageOffsets?: PageOffset[];
  extractionMeta?: Record<string, unknown>;
}

export interface ArticleInput {
  sourceType: SourceType;
  title: string;
  text: string;
  sourceUrl?: string;
  author?: string;
  language?: string;
  pageOffsets?: PageOffset[];
  extractionMeta?: Record<string, unknown>;
}
