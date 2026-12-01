import type { ExtractedArticle } from "@/types/article";
import { normalizeText } from "@/core/segmentation/normalize";

export function extractSelection(selection: Selection | null): ExtractedArticle | null {
  const rawText = normalizeText(selection?.toString() ?? "");
  if (!rawText) return null;
  return {
    title: "选中文字",
    rawText,
    paragraphs: rawText.split(/\n+/),
  };
}
