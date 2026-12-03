import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Article, ArticleSegment } from "@/types/article";

const articles = new Map<string, Article>();
const segments = new Map<string, ArticleSegment[]>();
const runtimeMessages: Array<{ type?: string; payload?: { cacheKey?: string } }> = [];
let offscreenReady: Promise<void> = Promise.resolve();
let settingsReady: Promise<{
  playbackRate: number;
  volume: number;
  prefetchCount: number;
  autoScroll: boolean;
  autoPlay: boolean;
  highlightEnabled: boolean;
  cacheLimitBytes: number;
  historyLimit: number;
  theme: string;
}>;
let getSettings: () => typeof settingsReady;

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
  releaseSessionCacheKeys: () => undefined,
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
  getSettings: () => getSettings(),
}));
vi.mock("@/messaging/events", () => ({ announcePlayback: () => undefined }));
vi.mock("@/core/cache/audio-cache", () => ({
  clearAudioCache: () => Promise.resolve(),
  hasCachedAudio: vi.fn(() => Promise.resolve(false)),
}));
vi.mock("@/utils/logger", () => ({ logger: { error: vi.fn() } }));

import { PlaybackController } from "@/core/playback/playback-controller";
import { hasCachedAudio } from "@/core/cache/audio-cache";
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
    settingsReady = Promise.resolve({
      playbackRate: 1,
      volume: 1,
      prefetchCount: 0,
      autoScroll: false,
      autoPlay: true,
      highlightEnabled: false,
      cacheLimitBytes: 100,
      historyLimit: 20,
      theme: "system",
    });
    getSettings = () => settingsReady;
    fixture("a");
    fixture("b");
    vi.mocked(hasCachedAudio).mockResolvedValue(false);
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

  it("连续启动只让最新文章进入播放，不串用旧分段", async () => {
    const controller = new PlaybackController();
    await controller.start("a");
    await vi.waitFor(() => {
      expect(runtimeMessages.some((message) => message.type === "offscreen/play")).toBe(true);
    });
    await controller.start("b");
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

  it("冷启动恢复 paused 会话后可以重新加载并继续播放", async () => {
    chrome.storage.session.get = () =>
      Promise.resolve({
        "reader:activePlayback": {
          sessionId: "restored-paused",
          articleId: "a",
          currentOrdinal: 0,
          status: "paused",
          cacheKey: "a:第一句。",
        },
      });
    const controller = new PlaybackController();
    await controller.ensureRestored();
    expect(runtimeMessages.some((message) => message.type === "offscreen/play")).toBe(false);
    await controller.control("resume");
    expect(runtimeMessages.some((message) => message.type === "offscreen/play")).toBe(true);
    expect(controller.snapshot.status).toBe("playing");
  });

  it("停止后等待中的启动不会重新发送播放", async () => {
    let releaseSettings: (() => void) | undefined;
    const settingsStarted = new Promise<void>((resolve) => {
      const resolved = settingsReady;
      settingsReady = new Promise<Awaited<typeof settingsReady>>((resolveSettings) => {
        releaseSettings = () => void resolved.then(resolveSettings);
      });
      getSettings = () => {
        resolve();
        return settingsReady;
      };
    });
    const controller = new PlaybackController();
    const starting = controller.start("a");
    await settingsStarted;
    await controller.control("stop");
    releaseSettings?.();
    await starting;
    await Promise.resolve();
    expect(controller.snapshot.status).toBe("stopped");
    expect(runtimeMessages.some((message) => message.type === "offscreen/play")).toBe(false);
  });

  it("Offscreen 创建期间停止不会启动旧请求", async () => {
    let releaseOffscreen: (() => void) | undefined;
    offscreenReady = new Promise<void>((resolve) => {
      releaseOffscreen = resolve;
    });
    const controller = new PlaybackController();
    const starting = controller.start("a");
    await Promise.resolve();
    await controller.control("stop");
    releaseOffscreen?.();
    await starting;
    await Promise.resolve();
    expect(controller.snapshot.status).toBe("stopped");
    expect(runtimeMessages.some((message) => message.type === "offscreen/play")).toBe(false);
  });

  it("暂停缓存仍在时从原偏移重建播放", async () => {
    vi.mocked(hasCachedAudio).mockResolvedValue(true);
    chrome.storage.session.get = () =>
      Promise.resolve({
        "reader:activePlayback": {
          sessionId: "restored-paused",
          articleId: "a",
          currentOrdinal: 0,
          status: "paused",
          cacheKey: "a:第一句。",
          segmentOffsetMs: 1250,
        },
      });
    const controller = new PlaybackController();
    await controller.ensureRestored();
    await controller.control("resume");
    const play = runtimeMessages.find((message) => message.type === "offscreen/play");
    expect(play?.payload).toMatchObject({ offsetMs: 1250, autoPlay: true });
  });
});
