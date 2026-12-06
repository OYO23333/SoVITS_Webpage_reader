import { db } from "../db";
import type { Article, ArticleSegment } from "@/types/article";

export { listArticles } from "./segment-repository";

export async function saveArticle(article: Article, segments: ArticleSegment[]): Promise<void> {
  await db.transaction("rw", [db.articles, db.articleSegments, db.playbackStates], async () => {
    await db.articles.put(article);
    // 分句 id 是随机生成的：复用文章 id 重新分句时必须先清掉旧分句，否则会残留上一版的句子。
    await db.articleSegments.where("articleId").equals(article.id).delete();
    await db.articleSegments.bulkPut(segments);
    // 同一来源 + 同一正文会复用文章 id；重新提取不应清空已有断点。
    // 只有首次保存才创建默认进度，分句数变化时把序号夹到有效范围。
    const existing = await db.playbackStates.get(article.id);
    if (!existing) {
      await db.playbackStates.put({
        articleId: article.id,
        currentOrdinal: 0,
        segmentOffsetMs: 0,
        status: "ready",
        playbackRate: 1,
        completed: false,
        updatedAt: Date.now(),
      });
      return;
    }
    if (segments.length > 0 && existing.currentOrdinal >= segments.length) {
      await db.playbackStates.update(article.id, {
        currentOrdinal: segments.length - 1,
        segmentOffsetMs: 0,
        updatedAt: Date.now(),
      });
    }
  });
}

/** 同一来源 + 同一正文只保留一篇文章，避免重复提取不断堆积新记录。 */
export async function findArticleBySource(
  sourceUrl: string,
  contentHash: string,
): Promise<Article | undefined> {
  return db.articles.where("[sourceUrl+contentHash]").equals([sourceUrl, contentHash]).first();
}

export async function getArticle(articleId: string): Promise<Article | undefined> {
  return db.articles.get(articleId);
}

/** 播放开始时刷新，保证“最近朗读”排序反映真实使用而不是创建时间。 */
export async function touchArticle(articleId: string): Promise<void> {
  await db.articles.update(articleId, { lastOpenedAt: Date.now() });
}

export async function getSegments(articleId: string): Promise<ArticleSegment[]> {
  return db.articleSegments
    .where("[articleId+ordinal]")
    .between([articleId, 0], [articleId, Infinity])
    .sortBy("ordinal");
}
