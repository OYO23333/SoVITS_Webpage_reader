import type { ArticleInput } from "@/types/article";
import { normalizeText } from "@/core/segmentation/normalize";
import { createSegments } from "@/core/segmentation/segment-text";
import { SEGMENTER_VERSION } from "@/core/segmentation/constants";
import { sha256 } from "@/core/segmentation/fingerprint";
import { saveArticle } from "@/storage/repositories/article-repository";
import { createId } from "@/utils/id";

export async function createArticle(input: ArticleInput) {
  const rawText = normalizeText(input.text);
  if (!rawText) throw new Error("正文不能为空");
  const id = createId("article");
  const segments = await createSegments(id, rawText);
  const now = Date.now();
  const article = {
    ...input,
    id,
    rawText,
    contentHash: await sha256(rawText),
    segmenterVersion: SEGMENTER_VERSION,
    segmentCount: segments.length,
    characterCount: rawText.length,
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now,
  };
  await saveArticle(article, segments);
  return { articleId: id, segmentCount: segments.length };
}
