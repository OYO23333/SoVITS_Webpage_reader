import { db, type SegmentHistoryEntry } from "../db";
import { clampHistoryLimit, isHistoryEnabled } from "@/core/history/history-policy";
import type { ArticleHistoryItem, SegmentHistoryItem } from "@/types/history";

export async function listArticleHistory(limit: number): Promise<ArticleHistoryItem[]> {
  const safeLimit = clampHistoryLimit(limit);
  if (!isHistoryEnabled(safeLimit)) return [];

  // 多取一些再过滤：只保存、从未播放的文章不应出现在朗读历史里。
  const candidates = Math.min(200, Math.max(safeLimit * 4, safeLimit));
  const articles = await db.articles.orderBy("lastOpenedAt").reverse().limit(candidates).toArray();
  const states = await db.playbackStates.bulkGet(articles.map((article) => article.id));

  return articles
    .flatMap((article, index) => {
      const state = states[index];
      if (!state?.sessionId) return [];
      return [
        {
          articleId: article.id,
          title: article.title,
          ...(article.sourceUrl ? { sourceUrl: article.sourceUrl } : {}),
          currentOrdinal: state.currentOrdinal,
          totalSegments: article.segmentCount,
          status: state.status,
          lastReadAt: state.updatedAt,
        },
      ];
    })
    .slice(0, safeLimit);
}

export async function listSegmentHistory(limit: number): Promise<SegmentHistoryItem[]> {
  const safeLimit = clampHistoryLimit(limit);
  if (!isHistoryEnabled(safeLimit)) return [];

  const entries = await db.segmentHistory.orderBy("playedAt").reverse().limit(safeLimit).toArray();
  const metas = await db.audioCacheMeta.bulkGet(entries.map((entry) => entry.cacheKey));

  return entries.map((entry, index) => ({
    id: entry.id,
    articleId: entry.articleId,
    articleTitle: entry.articleTitle,
    ordinal: entry.ordinal,
    text: entry.text,
    cacheKey: entry.cacheKey,
    voicePresetId: entry.voicePresetId,
    ...(entry.voiceId ? { voiceId: entry.voiceId } : {}),
    ...(entry.speedFactor !== undefined ? { speedFactor: entry.speedFactor } : {}),
    playedAt: entry.playedAt,
    hasAudio: Boolean(metas[index]),
  }));
}

export async function recordSegmentHistory(
  entry: SegmentHistoryEntry,
  limit: number,
): Promise<void> {
  const safeLimit = clampHistoryLimit(limit);
  if (!isHistoryEnabled(safeLimit)) return;

  await db.transaction("rw", db.segmentHistory, async () => {
    await db.segmentHistory.put(entry);
    const staleKeys = await db.segmentHistory
      .orderBy("playedAt")
      .reverse()
      .offset(safeLimit)
      .primaryKeys();
    if (staleKeys.length) await db.segmentHistory.bulkDelete(staleKeys);
  });
}

export async function clearSegmentHistory(): Promise<void> {
  await db.segmentHistory.clear();
}
