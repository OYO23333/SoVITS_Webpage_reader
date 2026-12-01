import type { ExtractedArticle } from "@/types/article";

export function fallbackExtraction(document: Document): ExtractedArticle {
  const root = document.querySelector("article, main") ?? document.body;
  const rawText = root?.textContent?.replace(/\s+/g, " ").trim() ?? "";
  if (!rawText) throw new Error("此页面没有可读取的文本。");
  return { title: document.title || "网页正文", rawText, paragraphs: [rawText] };
}
