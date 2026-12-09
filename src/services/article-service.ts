import type { ArticleInput } from "@/types/article";
import { normalizeText } from "@/core/segmentation/normalize";
import { createSegments } from "@/core/segmentation/segment-text";
import { SEGMENTER_VERSION } from "@/core/segmentation/constants";
import { sha256 } from "@/core/segmentation/fingerprint";
import { findArticleBySource, saveArticle } from "@/storage/repositories/article-repository";
import { createId } from "@/utils/id";
import { isPageOffsetsConsistent } from "@/core/extraction/pdf/page-locator";

export async function createArticle(input: ArticleInput) {
  const rawText = normalizeText(input.text);
  if (!rawText) throw new Error("正文不能为空");
  // 只接受与本次规范化正文逐字符对得上的页边界，防止编辑正文后沿用旧偏移。
  const pageOffsets =
    input.sourceType === "pdf" &&
    input.pageOffsets &&
    isPageOffsetsConsistent(rawText, input.pageOffsets)
      ? input.pageOffsets
      : undefined;
  const contentHash = await sha256(rawText);
  // 同一来源 + 同一正文复用已有文章；没有来源的手动粘贴仍按次新建。
  const existing = input.sourceUrl
    ? await findArticleBySource(input.sourceUrl, contentHash)
    : undefined;
  const id = existing?.id ?? createId("article");
  const segments = await createSegments(id, rawText, {
    ...(pageOffsets ? { pageOffsets } : {}),
  });
  const now = Date.now();
  const article = {
    ...input,
    ...(pageOffsets ? { pageOffsets } : {}),
    id,
    rawText,
    contentHash,
    segmenterVersion: SEGMENTER_VERSION,
    segmentCount: segments.length,
    characterCount: rawText.length,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    lastOpenedAt: now,
  };
  await saveArticle(article, segments);
  return { articleId: id, segmentCount: segments.length };
}
