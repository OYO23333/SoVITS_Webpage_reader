import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Article, ArticleSegment } from "@/types/article";

const articles = new Map<string, Article>();
const segments = new Map<string, ArticleSegment[]>();
const runtimeMessages: Array<{ type?: string; payload?: { cacheKey?: string } }> = [];
let offscreenReady: Promise<void> = Promise.resolve();

vi.mock("@/storage/repositories/article-repository", () => ({
  getArticle: (articleId: string) => Promise.resolve(articles.get(articleId)),
  getSegments: (articleId: string) => Promise.resolve(segments.get(articleId) ?? []),
  touchArticle: () => Promise.resolve(),
}));
vi.mock("@/storage/repositories/preset-repository", () => ({
  getActiveConfiguration: () =>
    Promise.resolve({
      provider: { id: "provider" },
      preset: { id: "preset", voiceId: "voice", inferenceParams: { speedFactor: 1 } },
    }),
}));
vi.mock("@/storage/repositories/progress-repository", () => ({
  getPlaybackState: () => Promise.resolve(undefined),
  updatePlaybackState: () => Promise.resolve(),
}));
vi.mock("@/storage/repositories/history-repository", () => ({
  recordSegmentHistory: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/services/synthesis-service", () => ({
  synthesizeSegment: (
    text: string,
    _signal: AbortSignal,
    _ids: unknown,
    context: { articleId: string },
  ) => Promise.resolve({ cacheKey: `${context.articleId}:${text}`, cached: false }),
}));
vi.mock("@/services/offscreen-service", () => ({
  ensureOffscreen: () => offscreenReady,
}));
vi.mock("@/services/settings-service", () => ({
  getSettings: () =>
    Promise.resolve({
      playbackRate: 1,
      volume: 1,
      prefetchCount: 0,
      autoScroll: false,
      autoPlay: true,
      highlightEnabled: false,
      cacheLimitBytes: 100,
      historyLimit: 20,
      theme: "system",
    }),
}));
vi.mock("@/messaging/events", () => ({ announcePlayback: () => undefined }));
vi.mock("@/utils/logger", () => ({ logger: { error: vi.fn() } }));

import { PlaybackController } from "@/core/playback/playback-controller";
import { recordSegmentHistory } from "@/storage/repositories/history-repository";

function fixture(articleId: string): void {
  articles.set(articleId, {
    id: articleId,
    title: articleId,
    rawText: "第一句。",
    sourceType: "manual",
    contentHash: articleId,
    segmenterVersion: 1,
    segmentCount: 1,
    characterCount: 4,
    createdAt: 1,
    updatedAt: 1,
    lastOpenedAt: 1,
  });
  segments.set(articleId, [
    {
      id: `${articleId}-0`,
      articleId,
      ordinal: 0,
      text: "第一句。",
      normalizedText: "第一句。",
      textHash: `${articleId}-0`,
      charStart: 0,
      charEnd: 4,
      createdAt: 1,
    },
  ]);
}

describe("PlaybackController 冷启动与并发", () => {
  beforeEach(() => {
    articles.clear();
    segments.clear();
    runtimeMessages.length = 0;
    offscreenReady = Promise.resolve();
    fixture("a");
    fixture("b");
    vi.mocked(recordSegmentHistory).mockClear();
    vi.stubGlobal("chrome", {
      runtime: {
        sendMessage: (message: { type?: string; payload?: { cacheKey?: string } }) => {
          runtimeMessages.push(message);
          return Promise.resolve();
        },
      },
      tabs: { sendMessage: () => Promise.resolve() },
      storage: {
        session: {
          get: () => Promise.resolve({}),
          set: () => Promise.resolve(),
          remove: () => Promise.resolve(),
        },
        local: { get: () => Promise.resolve({}), set: () => Promise.resolve() },
      },
    });
  });

  it("恢复 loading 会话后继续合成并发送播放请求", async () => {
    chrome.storage.session.get = () =>
      Promise.resolve({
        "reader:activePlayback": {
          sessionId: "restored",
          articleId: "a",
          currentOrdinal: 0,
          status: "loading",
        },
      });
    const controller = new PlaybackController();
    await controller.ensureRestored();
    await vi.waitFor(() => {
      expect(runtimeMessages.some((message) => message.type === "offscreen/play")).toBe(true);
    });
    expect(controller.snapshot.status).toBe("playing");
  });

  it("并发启动分别使用自己的文章与分段", async () => {
    let releaseOffscreen: (() => void) | undefined;
    offscreenReady = new Promise<void>((resolve) => {
      releaseOffscreen = resolve;
    });
    const controller = new PlaybackController();
    const first = controller.start("a");
    const second = controller.start("b");
    releaseOffscreen?.();
    await Promise.all([first, second]);
    await vi.waitFor(() => {
      expect(runtimeMessages.filter((message) => message.type === "offscreen/play")).toHaveLength(
        2,
      );
    });
    const keys = runtimeMessages
      .filter((message) => message.type === "offscreen/play")
      .map((message) => message.payload?.cacheKey);
    expect(keys).toEqual(["a:第一句。", "b:第一句。"]);
  });

  it("恢复后采用 Offscreen 的实际序号并记录该句历史", async () => {
    segments.set("a", [
      ...segments.get("a")!,
      {
        ...segments.get("a")![0]!,
        id: "a-1",
        ordinal: 1,
        text: "第二句。",
        normalizedText: "第二句。",
        textHash: "a-1",
      },
    ]);
    articles.get("a")!.segmentCount = 2;
    chrome.storage.session.get = () =>
      Promise.resolve({
        "reader:activePlayback": {
          sessionId: "restored",
          articleId: "a",
          currentOrdinal: 0,
          status: "playing",
          cacheKey: "a:1",
        },
      });
    const controller = new PlaybackController();
    await controller.handleOffscreenEvent({
      event: "timeupdate",
      sessionId: "restored",
      ordinal: 1,
      offsetMs: 100,
    });
    await vi.waitFor(() => expect(recordSegmentHistory).toHaveBeenCalledOnce());
    expect(vi.mocked(recordSegmentHistory).mock.calls[0]?.[0]).toMatchObject({
      articleId: "a",
      ordinal: 1,
      cacheKey: "a:1",
    });
  });

  it("旧持久化 set 不会越过新的 remove", async () => {
    const operations: string[] = [];
    let releaseSet: (() => void) | undefined;
    let markFirstSet: () => void = () => undefined;
    const firstSetStarted = new Promise<void>((resolve) => {
      markFirstSet = resolve;
    });
    chrome.storage.session.set = () => {
      const isFirst = !releaseSet;
      if (isFirst) markFirstSet();
      operations.push("set:start");
      if (!isFirst) {
        operations.push("set:end");
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        releaseSet = () => {
          operations.push("set:end");
          resolve();
        };
      });
    };
    chrome.storage.session.remove = () => {
      operations.push("remove");
      return Promise.resolve();
    };
    const controller = new PlaybackController();
    const starting = controller.start("a");
    await firstSetStarted;
    const stopping = controller.control("stop");
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("stopped"));
    expect(operations).toEqual(["set:start"]);
    releaseSet?.();
    await Promise.all([starting, stopping]);
    expect(operations).toEqual(["set:start", "set:end", "set:start", "set:end", "remove"]);
  });
});
