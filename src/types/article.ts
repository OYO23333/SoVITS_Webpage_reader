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
  extractionMeta?: Record<string, unknown>;
}

export interface ArticleInput {
  sourceType: SourceType;
  title: string;
  text: string;
  sourceUrl?: string;
  author?: string;
  language?: string;
  extractionMeta?: Record<string, unknown>;
}
