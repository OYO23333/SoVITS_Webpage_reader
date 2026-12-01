import { db } from "../db";
import type { Article, ArticleSegment } from "@/types/article";

export { listArticles } from "./segment-repository";

export async function saveArticle(article: Article, segments: ArticleSegment[]): Promise<void> {
  await db.transaction("rw", [db.articles, db.articleSegments, db.playbackStates], async () => {
    await db.articles.put(article);
    await db.articleSegments.bulkPut(segments);
    await db.playbackStates.put({
      articleId: article.id,
      currentOrdinal: 0,
      segmentOffsetMs: 0,
      status: "ready",
      playbackRate: 1,
      completed: false,
      updatedAt: Date.now(),
    });
  });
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
