import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/storage/db";
import {
  clearAudioCache,
  deleteCachedAudio,
  getCacheGeneration,
  getCachedAudio,
  hasCachedAudio,
  putCachedAudio,
  wasCacheDeleted,
} from "@/core/cache/audio-cache";
import { evictLeastRecentlyUsed } from "@/core/cache/eviction-policy";
import {
  applyHistoryLimit,
  listArticleHistory,
  listSegmentHistory,
} from "@/storage/repositories/history-repository";
import { getArticle, getSegments } from "@/storage/repositories/article-repository";
import type { AudioCacheRecord } from "@/types/audio";

function record(cacheKey: string, byteSize = 100, lastUsedAt = 1): AudioCacheRecord {
  return {
    cacheKey,
    providerId: "provider",
    voicePresetId: "preset",
    voicePresetRevision: 1,
    textHash: cacheKey,
    requestFingerprint: cacheKey,
    blob: new Blob(["wav"]),
    mimeType: "audio/wav",
    byteSize,
    createdAt: 1,
    lastUsedAt,
    useCount: 0,
  };
}

describe("缓存和历史生命周期", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  afterAll(async () => {
    db.close();
    await Dexie.delete("gpt-sovits-reader");
  });

  it("并发命中不会丢失 useCount", async () => {
    await putCachedAudio(record("same"));
    await Promise.all(Array.from({ length: 5 }, () => getCachedAudio("same")));
    expect((await db.audioCache.get("same"))?.useCount).toBe(5);
  });

  it("LRU 淘汰最旧音频，保留当前会话和最新写入", async () => {
    await putCachedAudio(record("old", 60, 1));
    await putCachedAudio(record("active", 60, 2));
    await putCachedAudio(record("latest", 60, 3));
    const evicted = await evictLeastRecentlyUsed(100, new Set(["active"]));
    expect(evicted).toBe(2);
    expect(await db.audioCache.get("old")).toBeUndefined();
    expect(await db.audioCache.get("latest")).toBeUndefined();
    expect(await db.audioCache.get("active")).toBeDefined();
    expect(await db.audioCache.get("latest")).toBeUndefined();
  });

  it("单条音频超过上限时仍会淘汰，缓存不会永久超限", async () => {
    await putCachedAudio(record("huge", 100, 1));
    const evicted = await evictLeastRecentlyUsed(50);
    expect(evicted).toBe(1);
    expect(await db.audioCache.get("huge")).toBeUndefined();
    expect(await db.audioCacheMeta.get("huge")).toBeUndefined();
  });

  it("删除单条音频只标记该键，不递增全局代次", async () => {
    await putCachedAudio(record("keep"));
    await putCachedAudio(record("drop"));
    const generation = getCacheGeneration();
    await deleteCachedAudio("drop");
    expect(getCacheGeneration()).toBe(generation);
    expect(wasCacheDeleted("drop")).toBe(true);
    expect(wasCacheDeleted("keep")).toBe(false);
  });

  it("存在性检查只读元数据，不读取音频 Blob", async () => {
    await putCachedAudio(record("meta-only"));
    const getSpy = vi.spyOn(db.audioCache, "get");
    await expect(hasCachedAudio("meta-only")).resolves.toBe(true);
    expect(getSpy).not.toHaveBeenCalled();
    getSpy.mockRestore();
  });

  it("历史设为 0 立即裁剪，重开后旧句子不复活", async () => {
    await db.segmentHistory.bulkPut([
      {
        id: "1",
        articleId: "a",
        articleTitle: "A",
        ordinal: 0,
        text: "第一句",
        cacheKey: "a",
        voicePresetId: "p",
        playedAt: 1,
      },
      {
        id: "2",
        articleId: "a",
        articleTitle: "A",
        ordinal: 1,
        text: "第二句",
        cacheKey: "b",
        voicePresetId: "p",
        playedAt: 2,
      },
    ]);
    await applyHistoryLimit(0);
    expect(await db.segmentHistory.count()).toBe(0);
    await applyHistoryLimit(20);
    expect(await db.segmentHistory.count()).toBe(0);
  });

  it("历史 0 和清空音频只清理对应记录，保留正文与分句供重新合成", async () => {
    await db.articles.put({
      id: "a",
      title: "文章",
      rawText: "第一句。",
      sourceType: "manual",
      contentHash: "a",
      segmenterVersion: 1,
      segmentCount: 1,
      characterCount: 4,
      createdAt: 1,
      updatedAt: 1,
      lastOpenedAt: 1,
    });
    await db.articleSegments.put({
      id: "a-0",
      articleId: "a",
      ordinal: 0,
      text: "第一句。",
      normalizedText: "第一句。",
      textHash: "a-0",
      charStart: 0,
      charEnd: 4,
      createdAt: 1,
    });
    await db.segmentHistory.put({
      id: "s:0:c",
      articleId: "a",
      articleTitle: "文章",
      ordinal: 0,
      text: "第一句。",
      cacheKey: "c",
      voicePresetId: "p",
      playedAt: 1,
    });
    await putCachedAudio(record("c"));

    await applyHistoryLimit(0);
    await clearAudioCache();

    expect(await listArticleHistory(20)).toHaveLength(0);
    expect(await listSegmentHistory(20)).toHaveLength(0);
    expect(await hasCachedAudio("c")).toBe(false);
    expect((await getArticle("a"))?.rawText).toBe("第一句。");
    expect(await getSegments("a")).toHaveLength(1);
  });

  it("历史 0 隐藏文章，恢复非零只恢复可见性，不复活句子", async () => {
    await db.articles.put({
      id: "a",
      title: "文章",
      rawText: "正文",
      sourceType: "manual",
      contentHash: "a",
      segmenterVersion: 1,
      segmentCount: 1,
      characterCount: 2,
      createdAt: 1,
      updatedAt: 1,
      lastOpenedAt: 1,
    });
    await db.playbackStates.put({
      articleId: "a",
      sessionId: "s",
      currentOrdinal: 0,
      segmentOffsetMs: 0,
      status: "paused",
      playbackRate: 1,
      completed: false,
      updatedAt: 1,
    });
    await db.segmentHistory.put({
      id: "s:0:c",
      articleId: "a",
      articleTitle: "文章",
      ordinal: 0,
      text: "第一句",
      cacheKey: "c",
      voicePresetId: "p",
      playedAt: 1,
    });
    await applyHistoryLimit(0);
    expect(await listArticleHistory(20)).toHaveLength(0);
    await applyHistoryLimit(10);
    expect(await listArticleHistory(10)).toHaveLength(1);
    expect(await db.segmentHistory.count()).toBe(0);
  });
});
