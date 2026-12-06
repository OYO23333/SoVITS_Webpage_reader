import { db, type SegmentHistoryEntry } from "../db";
import { clampHistoryLimit, isHistoryEnabled } from "@/core/history/history-policy";
import type { ArticleHistoryItem, SegmentHistoryItem } from "@/types/history";

export async function listArticleHistory(limit: number): Promise<ArticleHistoryItem[]> {
  const safeLimit = clampHistoryLimit(limit);
  if (!isHistoryEnabled(safeLimit)) return [];

  // 历史以播放状态为准：先扫轻量的 playbackStates（不含正文），再按 id 取文章。
  // 反过来按 articles 分页会把每页 100 篇的 rawText 全读进内存，长文章下开销很大。
  const pageSize = 100;
  const items: ArticleHistoryItem[] = [];
  let offset = 0;

  while (items.length < safeLimit) {
    const states = await db.playbackStates
      .orderBy("updatedAt")
      .reverse()
      .offset(offset)
      .limit(pageSize)
      .toArray();
    if (!states.length) break;

    const visible = states.filter((state) => state.sessionId && !state.historyHidden);
    const articles = await db.articles.bulkGet(visible.map((state) => state.articleId));
    visible.forEach((state, index) => {
      const article = articles[index];
      if (!article) return;
      items.push({
        articleId: article.id,
        title: article.title,
        ...(article.sourceUrl ? { sourceUrl: article.sourceUrl } : {}),
        currentOrdinal: state.currentOrdinal,
        totalSegments: article.segmentCount,
        status: state.status,
        lastReadAt: state.updatedAt,
      });
    });

    offset += states.length;
    if (states.length < pageSize) break;
  }

  return items.slice(0, safeLimit);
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
    await trimSegmentHistory(safeLimit);
  });
}

/** 调低/关闭历史上限时立即生效；文章仍保留，断点续播不被删除。 */
export async function applyHistoryLimit(limit: number): Promise<void> {
  const safeLimit = clampHistoryLimit(limit);
  await db.transaction("rw", [db.segmentHistory, db.playbackStates], async () => {
    await trimSegmentHistory(safeLimit);
    const states = await db.playbackStates.toArray();
    // 重新开启历史时只恢复最近 N 篇；0 继续隐藏全部。
    const visible = safeLimit
      ? new Set(
          states
            .filter((state) => state.sessionId)
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .slice(0, safeLimit)
            .map((state) => state.articleId),
        )
      : new Set<string>();
    await db.playbackStates.toCollection().modify((state) => {
      state.historyHidden = !visible.has(state.articleId);
    });
  });
}

async function trimSegmentHistory(limit: number): Promise<void> {
  const staleKeys = await db.segmentHistory
    .orderBy("playedAt")
    .reverse()
    .offset(limit)
    .primaryKeys();
  if (staleKeys.length) await db.segmentHistory.bulkDelete(staleKeys);
}
