import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Article, ArticleSegment } from "@/types/article";

const articles = new Map<string, Article>();
const segments = new Map<string, ArticleSegment[]>();
const runtimeMessages: Array<{
  type?: string;
  payload?: {
    cacheKey?: string;
    sessionId?: string;
    ordinal?: number;
    autoPlay?: boolean;
    offsetMs?: number;
  };
}> = [];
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
  updatePlaybackState: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/storage/repositories/history-repository", () => ({
  recordSegmentHistory: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/services/synthesis-service", () => ({
  releaseSessionCacheKeys: vi.fn(),
  retainSessionCacheKeys: vi.fn(),
  synthesizeSegment: vi.fn(
    (text: string, _signal: AbortSignal, _ids: unknown, context: { articleId: string }) =>
      Promise.resolve({ cacheKey: `${context.articleId}:${text}`, cached: false }),
  ),
}));
vi.mock("@/services/offscreen-service", () => ({
  ensureOffscreen: vi.fn(() => offscreenReady),
}));
vi.mock("@/services/settings-service", () => ({
  getSettings: () => getSettings(),
}));
vi.mock("@/messaging/events", () => ({ announcePlayback: vi.fn() }));
vi.mock("@/core/cache/audio-cache", () => ({
  clearAudioCache: () => Promise.resolve(),
  hasCachedAudio: vi.fn(() => Promise.resolve(false)),
  getCacheGeneration: () => 0,
  wasCacheDeleted: vi.fn(() => false),
  wasCacheGenerationCleared: vi.fn(() => false),
}));
vi.mock("@/core/playback/cached-segments", () => ({
  scanCachedSegments: vi.fn(() => Promise.resolve([])),
}));
vi.mock("@/utils/logger", () => ({ logger: { error: vi.fn() } }));

import { PlaybackController } from "@/core/playback/playback-controller";
import { hasCachedAudio, wasCacheDeleted } from "@/core/cache/audio-cache";
import { recordSegmentHistory } from "@/storage/repositories/history-repository";
import { updatePlaybackState } from "@/storage/repositories/progress-repository";
import { synthesizeSegment } from "@/services/synthesis-service";
import { ensureOffscreen } from "@/services/offscreen-service";
import { scanCachedSegments } from "@/core/playback/cached-segments";
import { announcePlayback } from "@/messaging/events";
import { ERROR_MESSAGES } from "@/utils/error-catalog";
import { AppError } from "@/utils/errors";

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
    vi.mocked(wasCacheDeleted).mockReturnValue(false);
    vi.mocked(scanCachedSegments).mockReset();
    vi.mocked(scanCachedSegments).mockResolvedValue([]);
    vi.mocked(synthesizeSegment).mockReset();
    vi.mocked(synthesizeSegment).mockImplementation((text, _signal, _ids, context) =>
      Promise.resolve({ cacheKey: `${context?.articleId ?? ""}:${text}`, cached: false }),
    );
    vi.mocked(recordSegmentHistory).mockClear();
    vi.mocked(ensureOffscreen).mockReset();
    vi.mocked(ensureOffscreen).mockImplementation(() => offscreenReady);
    vi.mocked(announcePlayback).mockReset();
    vi.mocked(updatePlaybackState).mockReset();
    vi.mocked(updatePlaybackState).mockResolvedValue(undefined);
    vi.stubGlobal("chrome", {
      runtime: {
        sendMessage: (message: {
          type?: string;
          payload?: { cacheKey?: string; sessionId?: string; ordinal?: number };
        }) => {
          runtimeMessages.push(message);
          if (message.type === "offscreen/play") {
            return Promise.resolve({
              applied: true,
              sessionId: message.payload?.sessionId ?? "current",
              ordinal: message.payload?.ordinal ?? 0,
            });
          }
          if (message.type === "offscreen/control") {
            return Promise.resolve({
              loaded: false,
              sessionId: "",
              ordinal: -1,
              offsetMs: 0,
            });
          }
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

  it("重新朗读时按全篇缓存扫描预置已就绪句", async () => {
    const first = segments.get("a")![0]!;
    segments.set("a", [
      first,
      { ...first, id: "a-1", ordinal: 1, text: "第二句。", normalizedText: "第二句。" },
      { ...first, id: "a-2", ordinal: 2, text: "第三句。", normalizedText: "第三句。" },
    ]);
    articles.get("a")!.segmentCount = 3;
    // 前一遍合成留下的缓存：三句都已命中，无需重新合成即可把填充拉满。
    vi.mocked(scanCachedSegments).mockResolvedValue([0, 1, 2]);
    const controller = new PlaybackController();
    await controller.start("a");
    await vi.waitFor(() => expect(controller.snapshot.synthesisReadyCount).toBe(3));
    expect(controller.snapshot.synthesisTotal).toBe(3);
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("playing"));
    expect(controller.snapshot.synthesisReadyCount).toBe(3);
  });

  it("暂停后跳页更新会话 ordinal，继续从新 ordinal 合成播放", async () => {
    const first = segments.get("a")![0]!;
    segments.set("a", [
      first,
      { ...first, id: "a-1", ordinal: 1, text: "第二句。", normalizedText: "第二句。" },
    ]);
    articles.get("a")!.segmentCount = 2;
    const controller = new PlaybackController();
    await controller.start("a");
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("playing"));

    await controller.control("pause");
    await controller.control("jump", 1);
    expect(controller.snapshot.currentOrdinal).toBe(1);
    expect(updatePlaybackState).toHaveBeenLastCalledWith("a", {
      currentOrdinal: 1,
      currentSegmentId: "a-1",
      segmentOffsetMs: 0,
      status: "paused",
    });

    await controller.control("resume");
    await vi.waitFor(() =>
      expect(runtimeMessages).toContainEqual(
        expect.objectContaining({
          type: "offscreen/play",
          payload: expect.objectContaining({ ordinal: 1 }),
        }),
      ),
    );
  });

  it("缓存扫描失败只影响进度显示，不打断播放", async () => {
    vi.mocked(scanCachedSegments).mockRejectedValue(new Error("indexeddb 不可用"));
    const controller = new PlaybackController();
    await controller.start("a");
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("playing"));
    // 当前句由主合成路径计入；扫描失败不会把状态置为 error。
    expect(controller.snapshot.synthesisReadyCount).toBe(1);
    expect(controller.snapshot.error).toBeUndefined();
  });

  it("末句 ended 后 readingCompleted 让圆点走到末端", async () => {
    const controller = new PlaybackController();
    await controller.start("a");
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("playing"));
    const sessionId = controller.snapshot.sessionId!;
    await controller.handleOffscreenEvent({ event: "ended", sessionId, ordinal: 0 });
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("completed"));
    expect(controller.snapshot.readingCompleted).toBe(true);
  });

  it("暂停只暂停朗读，继续预取后文并统计缓存与合成完成的句数", async () => {
    const first = segments.get("a")![0]!;
    segments.set("a", [
      first,
      { ...first, id: "a-1", ordinal: 1, text: "第二句。", normalizedText: "第二句。" },
      { ...first, id: "a-2", ordinal: 2, text: "第三句。", normalizedText: "第三句。" },
    ]);
    articles.get("a")!.segmentCount = 3;
    settingsReady = Promise.resolve({ ...(await settingsReady), prefetchCount: 2 });
    const controller = new PlaybackController();
    await controller.start("a");
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("playing"));
    await vi.waitFor(() => expect(controller.snapshot.synthesisReadyCount).toBe(3));
    expect(synthesizeSegment).toHaveBeenCalledTimes(3);

    await controller.control("pause");
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("paused"));
    expect(controller.snapshot.synthesisReadyCount).toBe(3);
    expect(controller.snapshot.synthesisActive).toBe(false);

    await controller.control("stop");
    expect(controller.snapshot.synthesisActive).toBe(false);
  });

  it("播放成功后暂停，会突破 prefetchKey 去重继续合成后文", async () => {
    // 4 句：第 0 句播放成功后已触发一次 prefetch（key=a:0），随后用户暂停。
    // 修复前：prefetchFollowing 用同一 ordinal 调 prefetch 被 prefetchKey 早退，
    // 第 3 句永远不被合成，进度条停在 3/4。
    const first = segments.get("a")![0]!;
    segments.set("a", [
      first,
      { ...first, id: "a-1", ordinal: 1, text: "第二句。", normalizedText: "第二句。" },
      { ...first, id: "a-2", ordinal: 2, text: "第三句。", normalizedText: "第三句。" },
      { ...first, id: "a-3", ordinal: 3, text: "第四句。", normalizedText: "第四句。" },
    ]);
    articles.get("a")!.segmentCount = 4;
    // prefetchCount=2，播放成功后只覆盖 1、2 句；第 3 句需暂停续跑才能触达。
    settingsReady = Promise.resolve({ ...(await settingsReady), prefetchCount: 2 });
    const controller = new PlaybackController();
    await controller.start("a");
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("playing"));
    await vi.waitFor(() => expect(controller.snapshot.synthesisReadyCount).toBe(3));
    expect(synthesizeSegment).toHaveBeenCalledTimes(3);

    // 把 prefetchCount 调大到 3，暂停续跑应覆盖到第 3 句。
    settingsReady = Promise.resolve({ ...(await settingsReady), prefetchCount: 3 });
    await controller.control("pause");
    await vi.waitFor(() => expect(controller.snapshot.synthesisReadyCount).toBe(4));
    expect(controller.snapshot.status).toBe("paused");
    expect(synthesizeSegment).toHaveBeenCalledTimes(4);
  });

  it("暂停 loading 会话也会启动后文预取", async () => {
    const first = segments.get("a")![0]!;
    segments.set("a", [
      first,
      { ...first, id: "a-1", ordinal: 1, text: "第二句。", normalizedText: "第二句。" },
    ]);
    articles.get("a")!.segmentCount = 2;
    settingsReady = Promise.resolve({ ...(await settingsReady), prefetchCount: 1 });
    let releaseCurrent: (() => void) | undefined;
    vi.mocked(synthesizeSegment).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseCurrent = () => resolve({ cacheKey: "a:第一句。", cached: false });
        }),
    );
    const controller = new PlaybackController();
    await controller.start("a");
    await vi.waitFor(() => expect(controller.snapshot.synthesisActive).toBe(true));
    await controller.control("pause");
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("paused"));
    releaseCurrent?.();
    await vi.waitFor(() => expect(controller.snapshot.synthesisReadyCount).toBe(2));
    expect(controller.snapshot.status).toBe("paused");
  });

  it("清缓存后的 loading 会话重新合成，不采用已删除的旧音频", async () => {
    chrome.storage.session.get = () =>
      Promise.resolve({
        "reader:activePlayback": {
          sessionId: "cleared-cache",
          articleId: "a",
          currentOrdinal: 0,
          status: "loading",
          activeCacheKey: "deleted-key",
        },
      });
    vi.mocked(wasCacheDeleted).mockReturnValue(true);
    const controller = new PlaybackController();
    await controller.ensureRestored();
    await vi.waitFor(() => {
      expect(controller.snapshot.status).toBe("playing");
    });
    expect(synthesizeSegment).toHaveBeenCalledTimes(1);
    expect(runtimeMessages.some((message) => message.type === "offscreen/play")).toBe(true);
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

  it("恢复后采用 Offscreen 的实际序号，但不沿用上一句 cacheKey", async () => {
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
    await Promise.resolve();
    expect(controller.snapshot.currentOrdinal).toBe(1);
    expect(controller.snapshot.synthesisReadyCount).toBe(0);
    expect(controller.snapshot.synthesisActive).toBe(false);
    expect(recordSegmentHistory).not.toHaveBeenCalled();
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
    await vi.waitFor(() => {
      expect(controller.snapshot.status).toBe("playing");
    });
    expect(runtimeMessages.some((message) => message.type === "offscreen/play")).toBe(true);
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

  it("缓存重建失败会回退到当前句重新合成", async () => {
    vi.mocked(hasCachedAudio).mockResolvedValue(true);
    let attempts = 0;
    chrome.runtime.sendMessage = ((message: {
      type?: string;
      payload?: { cacheKey?: string; sessionId?: string; ordinal?: number };
    }) => {
      runtimeMessages.push(message);
      if (message.type === "offscreen/play") {
        attempts += 1;
        return Promise.resolve({
          applied: attempts > 1,
          sessionId: message.payload?.sessionId ?? "current",
          ordinal: message.payload?.ordinal ?? 0,
        });
      }
      return Promise.resolve();
    }) as typeof chrome.runtime.sendMessage;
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
    await controller.control("resume");
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("playing"));
    expect(attempts).toBe(2);
  });

  it("被更新请求取消的启动仍返回已有会话快照", async () => {
    let releaseOffscreen: (() => void) | undefined;
    offscreenReady = new Promise<void>((resolve) => {
      releaseOffscreen = resolve;
    });
    const controller = new PlaybackController();
    const starting = controller.start("a");
    await Promise.resolve();
    const resuming = controller.control("resume");
    releaseOffscreen?.();
    const [started] = await Promise.all([starting, resuming]);
    expect(started.sessionId).toBeTruthy();
  });

  it("缓存已删除时冷恢复重新合成，不沿用旧播放实例", async () => {
    vi.mocked(wasCacheDeleted).mockReturnValue(true);
    const controller = new PlaybackController();
    await controller.start("a");
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("playing"));
    await controller.control("pause");
    vi.mocked(hasCachedAudio).mockResolvedValue(true);
    const resuming = controller.control("resume");
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("playing"));
    await resuming;
    expect(synthesizeSegment).toHaveBeenCalledTimes(2);
  });

  it("播放未被 Offscreen 应用时不写成播放中", async () => {
    chrome.runtime.sendMessage = ((message: {
      type?: string;
      payload?: { cacheKey?: string; sessionId?: string; ordinal?: number };
    }) => {
      runtimeMessages.push(message);
      if (message.type === "offscreen/play") {
        return Promise.resolve({
          applied: false,
          sessionId: message.payload?.sessionId ?? "current",
          ordinal: message.payload?.ordinal ?? 0,
        });
      }
      return Promise.resolve();
    }) as typeof chrome.runtime.sendMessage;
    const controller = new PlaybackController();
    await controller.start("a");
    await vi.waitFor(() => {
      expect(runtimeMessages.some((message) => message.type === "offscreen/play")).toBe(true);
    });
    expect(controller.snapshot.status).not.toBe("playing");
  });

  it("播放消息等待期间停止会解除等待，重新朗读可以建立新会话", async () => {
    let releasePlay: (() => void) | undefined;
    chrome.runtime.sendMessage = ((message: {
      type?: string;
      payload?: { cacheKey?: string; sessionId?: string; ordinal?: number };
    }) => {
      runtimeMessages.push(message);
      if (message.type === "offscreen/play") {
        if (message.payload?.cacheKey?.startsWith("b:")) {
          return Promise.resolve({
            applied: true,
            sessionId: message.payload.sessionId ?? "current",
            ordinal: message.payload.ordinal ?? 0,
          });
        }
        return new Promise<{
          applied: boolean;
          sessionId: string;
          ordinal: number;
        }>((resolve) => {
          releasePlay = () =>
            resolve({
              applied: true,
              sessionId: message.payload?.sessionId ?? "current",
              ordinal: message.payload?.ordinal ?? 0,
            });
        });
      }
      return Promise.resolve();
    }) as typeof chrome.runtime.sendMessage;

    const controller = new PlaybackController();
    const starting = controller.start("a");
    await vi.waitFor(() =>
      expect(runtimeMessages.some((message) => message.type === "offscreen/play")).toBe(true),
    );
    await controller.control("stop");
    await starting;
    expect(controller.snapshot.status).toBe("stopped");
    expect(releasePlay).toBeDefined();

    await controller.start("b");
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("playing"));
    expect(controller.snapshot.articleId).toBe("b");
    releasePlay?.();
  });

  it("播放未应用时退出 loading，停止后可重新合成已有正文", async () => {
    chrome.runtime.sendMessage = ((message: {
      type?: string;
      payload?: { cacheKey?: string; sessionId?: string; ordinal?: number };
    }) => {
      runtimeMessages.push(message);
      if (message.type === "offscreen/play") {
        return Promise.resolve({ applied: false }) as Promise<never>;
      }
      return Promise.resolve();
    }) as typeof chrome.runtime.sendMessage;
    const controller = new PlaybackController();
    const starting = controller.start("a");
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("error"));
    await starting;
    await controller.control("stop");
    const retrying = controller.start("a");
    await vi.waitFor(() => expect(synthesizeSegment).toHaveBeenCalledTimes(2));
    await retrying;
    expect(controller.snapshot.status).toBe("error");
    expect(synthesizeSegment).toHaveBeenCalledTimes(2);
  });

  it("暂停状态收到 ended 不推进下一句", async () => {
    const controller = new PlaybackController();
    await controller.start("a");
    const sessionId = controller.snapshot.sessionId!;
    await controller.control("pause");
    await controller.handleOffscreenEvent({ event: "ended", sessionId, ordinal: 0 });
    expect(controller.snapshot.status).toBe("paused");
    expect(controller.snapshot.currentOrdinal).toBe(0);
  });

  it("合成期间暂停后 ended 接续不会自动播放", async () => {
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

    let releaseSynthesize: (() => void) | undefined;
    vi.mocked(synthesizeSegment).mockImplementationOnce(
      () =>
        new Promise<{ cacheKey: string; cached: boolean }>((resolve) => {
          releaseSynthesize = () => resolve({ cacheKey: "a:第一句。", cached: false });
        }),
    );

    const controller = new PlaybackController();
    const starting = controller.start("a");
    await vi.waitFor(() => expect(synthesizeSegment).toHaveBeenCalledTimes(1));
    const sessionId = controller.snapshot.sessionId!;

    // ended 先到：序号推进到下一句并排队接续，此时用户按下暂停。
    await controller.handleOffscreenEvent({ event: "ended", sessionId, ordinal: 0 });
    await controller.control("pause");
    expect(controller.snapshot.status).toBe("paused");

    releaseSynthesize?.();
    await starting;
    await vi.waitFor(() =>
      expect(runtimeMessages.some((message) => message.type === "offscreen/play")).toBe(true),
    );
    const plays = runtimeMessages.filter((message) => message.type === "offscreen/play");
    expect(plays[plays.length - 1]?.payload).toMatchObject({ ordinal: 1, autoPlay: false });
    expect(controller.snapshot.status).toBe("paused");
  });

  it("合成期间暂停后播放请求不自动播放", async () => {
    let releaseSynthesize: (() => void) | undefined;
    vi.mocked(synthesizeSegment).mockImplementationOnce(
      () =>
        new Promise<{ cacheKey: string; cached: boolean }>((resolve) => {
          releaseSynthesize = () => resolve({ cacheKey: "a:第一句。", cached: false });
        }),
    );
    const controller = new PlaybackController();
    const starting = controller.start("a");
    await vi.waitFor(() => expect(synthesizeSegment).toHaveBeenCalledTimes(1));
    await controller.control("pause");
    releaseSynthesize?.();
    await starting;
    await vi.waitFor(() =>
      expect(runtimeMessages.some((message) => message.type === "offscreen/play")).toBe(true),
    );
    const play = runtimeMessages.find((message) => message.type === "offscreen/play");
    expect(play?.payload).toMatchObject({ autoPlay: false });
    expect(controller.snapshot.status).toBe("paused");
  });

  it("合成期间暂停再继续仍保持 loading，直到 Offscreen 确认播放", async () => {
    let releaseSynthesize: (() => void) | undefined;
    vi.mocked(synthesizeSegment).mockImplementationOnce(
      () =>
        new Promise<{ cacheKey: string; cached: boolean }>((resolve) => {
          releaseSynthesize = () => resolve({ cacheKey: "a:第一句。", cached: false });
        }),
    );
    const controller = new PlaybackController();
    const starting = controller.start("a");
    await vi.waitFor(() => expect(synthesizeSegment).toHaveBeenCalledTimes(1));
    await controller.control("pause");
    expect(controller.snapshot.status).toBe("paused");

    const resuming = controller.control("resume");
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("loading"));

    releaseSynthesize?.();
    await starting;
    await resuming;
    await vi.waitFor(() => expect(controller.snapshot.status).toBe("playing"));
  });

  it("继续时采用 Offscreen 的实际偏移", async () => {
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
    chrome.runtime.sendMessage = ((message: {
      type?: string;
      payload?: { sessionId?: string; ordinal?: number };
    }) => {
      runtimeMessages.push(message);
      if (message.type === "offscreen/control") {
        return Promise.resolve({
          loaded: true,
          sessionId: message.payload?.sessionId ?? "",
          ordinal: message.payload?.ordinal ?? 0,
          offsetMs: 4321,
        });
      }
      return Promise.resolve();
    }) as typeof chrome.runtime.sendMessage;

    const controller = new PlaybackController();
    await controller.ensureRestored();
    await controller.control("resume");

    expect(controller.snapshot.status).toBe("playing");
    expect(controller.snapshot.segmentOffsetMs).toBe(4321);
    expect(updatePlaybackState).toHaveBeenCalledWith("a", {
      status: "playing",
      segmentOffsetMs: 4321,
    });
  });

  describe("恢复会话时确保 Offscreen 存在", () => {
    function stubRestoredLoading(): void {
      chrome.storage.session.get = () =>
        Promise.resolve({
          "reader:activePlayback": {
            sessionId: "restored",
            articleId: "a",
            currentOrdinal: 0,
            status: "loading",
          },
        });
    }

    it("Offscreen 创建失败时降级为暂停并提示继续，不发送播放请求", async () => {
      stubRestoredLoading();
      const removeActive = vi.fn(() => Promise.resolve());
      const writeActive = vi.fn((_items: unknown) => Promise.resolve());
      chrome.storage.session.remove = removeActive;
      chrome.storage.session.set = writeActive;
      vi.mocked(ensureOffscreen).mockRejectedValue(
        new AppError("OFFSCREEN_UNSUPPORTED", "当前浏览器不支持后台播放。"),
      );

      const controller = new PlaybackController();
      await controller.ensureRestored();
      await vi.waitFor(() => expect(controller.snapshot.status).toBe("paused"));

      // 不许假 playing：既不播放，也不写成 error。
      expect(runtimeMessages.some((message) => message.type === "offscreen/play")).toBe(false);
      expect(controller.snapshot.error).toBe(ERROR_MESSAGES.OFFSCREEN_UNAVAILABLE);
      expect(updatePlaybackState).not.toHaveBeenCalledWith(
        "a",
        expect.objectContaining({ status: "error" }),
      );

      // 不清持久化会话：用户点“继续”要从当前句接着播，不能从头再来。
      expect(removeActive).not.toHaveBeenCalled();
      const persisted = writeActive.mock.calls.at(-1)?.[0] as
        { "reader:activePlayback"?: { status?: string; currentOrdinal?: number } } | undefined;
      expect(persisted?.["reader:activePlayback"]).toMatchObject({
        status: "paused",
        currentOrdinal: 0,
      });
    });

    it("Offscreen 就绪后才发送播放请求并进入播放中", async () => {
      stubRestoredLoading();
      const order: string[] = [];
      vi.mocked(ensureOffscreen).mockImplementation(() => {
        order.push("ensure");
        return Promise.resolve();
      });
      chrome.runtime.sendMessage = ((message: {
        type?: string;
        payload?: { cacheKey?: string; sessionId?: string; ordinal?: number };
      }) => {
        runtimeMessages.push(message);
        if (message.type === "offscreen/play") {
          order.push("play");
          return Promise.resolve({
            applied: true,
            sessionId: message.payload?.sessionId ?? "",
            ordinal: message.payload?.ordinal ?? 0,
          });
        }
        return Promise.resolve();
      }) as typeof chrome.runtime.sendMessage;

      const controller = new PlaybackController();
      await controller.ensureRestored();
      await vi.waitFor(() => expect(controller.snapshot.status).toBe("playing"));

      expect(order).toEqual(["ensure", "play"]);
      expect(runtimeMessages.filter((message) => message.type === "offscreen/play")).toHaveLength(
        1,
      );
      expect(controller.snapshot.error).toBeUndefined();
    });

    it("Offscreen 创建被取消时走取消路径，不弹错误提示", async () => {
      stubRestoredLoading();
      let rejectOffscreen: ((error: unknown) => void) | undefined;
      offscreenReady = new Promise<void>((_resolve, reject) => {
        rejectOffscreen = reject;
      });

      const controller = new PlaybackController();
      await controller.ensureRestored();
      await vi.waitFor(() => expect(ensureOffscreen).toHaveBeenCalled());
      await controller.control("stop");
      expect(controller.snapshot.status).toBe("stopped");

      rejectOffscreen?.(new DOMException("操作已取消", "AbortError"));
      await Promise.resolve();
      await Promise.resolve();

      expect(controller.snapshot.status).toBe("stopped");
      expect(controller.snapshot.error).toBeUndefined();
      expect(runtimeMessages.some((message) => message.type === "offscreen/play")).toBe(false);
      expect(vi.mocked(announcePlayback)).not.toHaveBeenCalledWith(
        expect.objectContaining({ status: "error" }),
        expect.anything(),
      );
    });

    it("Offscreen 就绪前不会对外宣布播放中", async () => {
      stubRestoredLoading();
      let resolveOffscreen: (() => void) | undefined;
      offscreenReady = new Promise<void>((resolve) => {
        resolveOffscreen = resolve;
      });

      const controller = new PlaybackController();
      await controller.ensureRestored();
      await vi.waitFor(() => expect(ensureOffscreen).toHaveBeenCalled());

      // 恢复后的 loading 阶段可以广播，但不能出现 playing。
      expect(controller.snapshot.status).toBe("loading");
      const announced = vi.mocked(announcePlayback).mock.calls.map(([progress]) => progress.status);
      expect(announced).not.toContain("playing");

      resolveOffscreen?.();
      await vi.waitFor(() => expect(controller.snapshot.status).toBe("playing"));
    });

    it("重复进入 run 不会重复创建 Offscreen", async () => {
      const first = segments.get("a")![0]!;
      segments.set("a", [
        first,
        {
          ...first,
          id: "a-1",
          ordinal: 1,
          text: "第二句。",
          normalizedText: "第二句。",
          textHash: "a-1",
        },
      ]);
      articles.get("a")!.segmentCount = 2;

      // 第三次创建（第二句的 run）挂起，用来观察等待期间没有额外的重复创建。
      let releaseThird: (() => void) | undefined;
      vi.mocked(ensureOffscreen).mockImplementation(() => {
        if (vi.mocked(ensureOffscreen).mock.calls.length < 3) return Promise.resolve();
        return new Promise<void>((resolve) => {
          releaseThird = resolve;
        });
      });

      const controller = new PlaybackController();
      await controller.start("a");
      await vi.waitFor(() =>
        expect(runtimeMessages.filter((message) => message.type === "offscreen/play")).toHaveLength(
          1,
        ),
      );
      // startExclusive 一次 + 第一句的 run 一次。
      expect(ensureOffscreen).toHaveBeenCalledTimes(2);

      const sessionId = controller.snapshot.sessionId!;
      await controller.handleOffscreenEvent({ event: "ended", sessionId, ordinal: 0 });
      await vi.waitFor(() => expect(ensureOffscreen).toHaveBeenCalledTimes(3));

      // 创建在途时再触发一次接续：run 已被 runningSessionId 挡住，不会再建一遍。
      await controller.handleOffscreenEvent({ event: "ended", sessionId, ordinal: 0 });
      expect(ensureOffscreen).toHaveBeenCalledTimes(3);
      expect(runtimeMessages.filter((message) => message.type === "offscreen/play")).toHaveLength(
        1,
      );

      releaseThird?.();
      await vi.waitFor(() =>
        expect(runtimeMessages.filter((message) => message.type === "offscreen/play")).toHaveLength(
          2,
        ),
      );
      expect(ensureOffscreen).toHaveBeenCalledTimes(3);
    });
  });
});
