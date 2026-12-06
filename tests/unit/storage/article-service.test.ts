import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createArticle } from "@/services/article-service";
import { db } from "@/storage/db";
import { getSegments } from "@/storage/repositories/article-repository";
import { getPlaybackState, updatePlaybackState } from "@/storage/repositories/progress-repository";

describe("文章去重", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  afterAll(async () => {
    db.close();
    await Dexie.delete("gpt-sovits-reader");
  });

  it("同来源同正文复用文章 id，并替换旧分句", async () => {
    const input = {
      sourceType: "page" as const,
      title: "标题",
      text: "第一句。第二句。",
      sourceUrl: "https://example.com/a",
    };
    const first = await createArticle(input);
    const second = await createArticle(input);

    expect(second.articleId).toBe(first.articleId);
    expect(await db.articles.count()).toBe(1);
    const segments = await getSegments(first.articleId);
    expect(segments).toHaveLength(first.segmentCount);
    expect(await db.articleSegments.count()).toBe(first.segmentCount);
  });

  it("同来源同正文重新提取时保留已有播放断点", async () => {
    const input = {
      sourceType: "page" as const,
      title: "标题",
      text: "这是第一句足够长的正文内容。这是第二句足够长的正文内容。",
      sourceUrl: "https://example.com/a",
    };
    const first = await createArticle(input);
    await updatePlaybackState(first.articleId, {
      currentOrdinal: 1,
      segmentOffsetMs: 320,
      status: "paused",
    });

    await createArticle(input);

    const state = await getPlaybackState(first.articleId);
    expect(state?.currentOrdinal).toBe(1);
    expect(state?.segmentOffsetMs).toBe(320);
    expect(state?.status).toBe("paused");
  });

  it("正文变化时新建文章", async () => {
    const base = {
      sourceType: "page" as const,
      title: "标题",
      sourceUrl: "https://example.com/a",
    };
    const first = await createArticle({ ...base, text: "第一句。" });
    const second = await createArticle({ ...base, text: "不同的正文。" });

    expect(second.articleId).not.toBe(first.articleId);
    expect(await db.articles.count()).toBe(2);
  });

  it("没有来源地址的手动粘贴按次新建", async () => {
    const input = { sourceType: "manual" as const, title: "标题", text: "第一句。" };
    const first = await createArticle(input);
    const second = await createArticle(input);

    expect(second.articleId).not.toBe(first.articleId);
    expect(await db.articles.count()).toBe(2);
  });
});
