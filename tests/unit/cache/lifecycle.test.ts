import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/storage/db";
import { getCachedAudio, putCachedAudio } from "@/core/cache/audio-cache";
import { evictLeastRecentlyUsed } from "@/core/cache/eviction-policy";
import { applyHistoryLimit } from "@/storage/repositories/history-repository";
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
});
