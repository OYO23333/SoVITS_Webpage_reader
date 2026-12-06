import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/storage/db";
import { listArticleHistory } from "@/storage/repositories/history-repository";

function article(id: string, lastOpenedAt: number) {
  return {
    id,
    title: `文章 ${id}`,
    rawText: "正文".repeat(500),
    sourceType: "manual" as const,
    contentHash: id,
    segmenterVersion: 1,
    segmentCount: 3,
    characterCount: 1000,
    createdAt: lastOpenedAt,
    updatedAt: lastOpenedAt,
    lastOpenedAt,
  };
}

function state(articleId: string, updatedAt: number, played = true) {
  return {
    articleId,
    ...(played ? { sessionId: `session-${articleId}` } : {}),
    currentOrdinal: 0,
    segmentOffsetMs: 0,
    status: "paused" as const,
    playbackRate: 1,
    completed: false,
    updatedAt,
  };
}

describe("文章历史查询", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it("按播放时间倒序取最近 N 篇，未播放的文章不占位置", async () => {
    await db.articles.bulkPut([article("a", 100), article("b", 200), article("c", 300)]);
    await db.playbackStates.bulkPut([state("a", 10), state("b", 30), state("c", 20, false)]);

    const items = await listArticleHistory(5);
    expect(items.map((item) => item.articleId)).toEqual(["b", "a"]);
    expect(items[0]?.lastReadAt).toBe(30);
  });

  it("历史分页以播放状态为准，不把整表文章正文读进内存", async () => {
    // 120 篇文章，只有最早打开的那篇真正播放过；按文章分页很容易漏掉或读满正文。
    const articles = Array.from({ length: 120 }, (_, index) => article(`a${index}`, 1000 - index));
    await db.articles.bulkPut(articles);
    await db.playbackStates.put(state("a119", 5000));

    const orderByArticles = vi.spyOn(db.articles, "orderBy");
    const items = await listArticleHistory(10);
    expect(orderByArticles).not.toHaveBeenCalled();
    expect(items).toHaveLength(1);
    expect(items[0]?.articleId).toBe("a119");

    orderByArticles.mockRestore();
  });

  it("跳过没有播放会话的状态，并在后续分页继续查找", async () => {
    // 前 100 条状态都没有 sessionId，命中页大小边界，容易只查第一页就返回空。
    const states = Array.from({ length: 100 }, (_, index) =>
      state(`x${index}`, 1000 - index, false),
    );
    await db.articles.bulkPut(states.map((item) => article(item.articleId, 1)));
    await db.articles.put(article("old", 1));
    await db.playbackStates.bulkPut(states);
    await db.playbackStates.put(state("old", 1));

    const items = await listArticleHistory(5);
    expect(items.map((item) => item.articleId)).toEqual(["old"]);
  });

  it("历史关闭时不返回任何文章", async () => {
    await db.articles.put(article("a", 1));
    await db.playbackStates.put(state("a", 1));
    expect(await listArticleHistory(0)).toEqual([]);
  });
});
