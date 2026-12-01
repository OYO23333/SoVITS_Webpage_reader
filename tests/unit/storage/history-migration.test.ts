import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterAll, describe, expect, it } from "vitest";

const DB_NAME = "gpt-sovits-reader";

// 与 src/storage/db.ts 的历史版本保持一致，用于构造升级前的数据库。
const V1_STORES = {
  providers: "id, type, updatedAt",
  voicePresets: "id, providerId, updatedAt",
  referenceAssets: "id, sha256, lastUsedAt",
  articles: "id, sourceUrl, contentHash, lastOpenedAt, [sourceUrl+contentHash]",
  articleSegments: "id, articleId, [articleId+ordinal], textHash",
  audioCache: "cacheKey, textHash, lastUsedAt, byteSize, [voicePresetId+voicePresetRevision]",
  playbackStates: "articleId, status, updatedAt",
  synthesisJobs: "id, articleId, segmentId, playbackSessionId, status, cacheKey, [status+priority]",
};

const V2_STORES = {
  audioCacheMeta: "cacheKey, lastUsedAt, byteSize",
};

describe("Dexie schema v3 升级", () => {
  afterAll(async () => {
    const { db } = await import("@/storage/db");
    db.close();
    await Dexie.delete(DB_NAME);
  });

  it("保留 v2 数据、创建 segmentHistory 并可直接写入历史", async () => {
    const legacy = new Dexie(DB_NAME);
    legacy.version(1).stores(V1_STORES);
    legacy.version(2).stores(V2_STORES);
    await legacy.open();
    expect(legacy.verno).toBe(2);

    await legacy.table("articles").put({
      id: "a1",
      title: "旧文章",
      contentHash: "hash-a1",
      sourceUrl: "https://example.com/a1",
      segmentCount: 3,
      lastOpenedAt: 1000,
    });
    await legacy.table("playbackStates").put({
      articleId: "a1",
      sessionId: "session-a1",
      currentOrdinal: 1,
      segmentOffsetMs: 0,
      status: "playing",
      playbackRate: 1,
      completed: false,
      updatedAt: 1100,
    });
    await legacy.table("audioCache").put({
      cacheKey: "cache-a1",
      textHash: "text-a1",
      voicePresetId: "preset-1",
      voicePresetRevision: 1,
      lastUsedAt: 1200,
      byteSize: 1024,
      useCount: 1,
      blob: new Blob(["wav"]),
    });
    await legacy.table("audioCacheMeta").put({
      cacheKey: "cache-a1",
      byteSize: 1024,
      lastUsedAt: 1200,
    });
    legacy.close();

    const { db } = await import("@/storage/db");
    await db.open();

    expect(db.verno).toBe(3);
    expect(db.tables.map((table) => table.name)).toContain("segmentHistory");
    expect(await db.articles.count()).toBe(1);
    expect(await db.playbackStates.count()).toBe(1);
    expect(await db.audioCacheMeta.count()).toBe(1);

    const { listArticleHistory, listSegmentHistory, recordSegmentHistory } =
      await import("@/storage/repositories/history-repository");

    await recordSegmentHistory(
      {
        id: "a1:1:cache-a1",
        articleId: "a1",
        articleTitle: "旧文章",
        ordinal: 1,
        text: "第一句",
        cacheKey: "cache-a1",
        voicePresetId: "preset-1",
        playedAt: 1300,
      },
      20,
    );

    const segments = await listSegmentHistory(20);
    expect(segments).toHaveLength(1);
    expect(segments[0]?.text).toBe("第一句");
    expect(segments[0]?.hasAudio).toBe(true);

    const articles = await listArticleHistory(20);
    expect(articles).toHaveLength(1);
    expect(articles[0]?.articleId).toBe("a1");
    expect(articles[0]?.currentOrdinal).toBe(1);
  });
});
