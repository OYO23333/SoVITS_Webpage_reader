import { beforeEach, describe, expect, it, vi } from "vitest";

const sessionStore = new Map<string, unknown>();
const localStore = new Map<string, unknown>();

function stubChrome() {
  vi.stubGlobal("chrome", {
    storage: {
      session: {
        get: (key: string) => Promise.resolve({ [key]: sessionStore.get(key) }),
        set: (items: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(items)) sessionStore.set(key, value);
          return Promise.resolve();
        },
        // 故意让 remove 比 set 慢：真实 Chrome 里两个异步写也可能乱序完成。
        remove: async (key: string) => {
          await new Promise((resolve) => setTimeout(resolve, 20));
          sessionStore.delete(key);
        },
      },
      local: {
        get: (key: string) => Promise.resolve({ [key]: localStore.get(key) }),
        set: (items: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(items)) localStore.set(key, value);
          return Promise.resolve();
        },
      },
    },
  });
}

beforeEach(() => {
  sessionStore.clear();
  localStore.clear();
  stubChrome();
  vi.resetModules();
});

const active = {
  sessionId: "s1",
  articleId: "a1",
  currentOrdinal: 0,
  status: "playing" as const,
  segmentOffsetMs: 0,
};

describe("播放持久化", () => {
  it("停止的 remove 不会删掉随后写入的新会话", async () => {
    const { PlaybackPersistence } = await import("@/core/playback/playback-persistence");
    const persistence = new PlaybackPersistence();

    // 先排队一次 remove（stop），紧接着写入新会话（start）：队列保证顺序执行。
    persistence.clearActive();
    persistence.writeActive({ ...active, sessionId: "s2" });
    await persistence.whenIdle();
    // 队列空闲后再等一拍，未串行的实现会在这段时间里把新会话删掉。
    await new Promise((resolve) => setTimeout(resolve, 40));

    await expect(persistence.readActive()).resolves.toMatchObject({ sessionId: "s2" });
  });

  it("最近播放位置与 session 存储分开保存", async () => {
    const { readLastPlayback, writeLastPlayback } =
      await import("@/core/playback/playback-persistence");
    expect(await readLastPlayback()).toBeUndefined();

    writeLastPlayback({ articleId: "a1", currentOrdinal: 3, tabId: 7 });
    await vi.waitFor(async () => {
      expect(await readLastPlayback()).toEqual({ articleId: "a1", currentOrdinal: 3, tabId: 7 });
    });
    // 清空 session 不影响最近播放位置。
    sessionStore.clear();
    expect(await readLastPlayback()).toMatchObject({ articleId: "a1" });
  });

  it("没有 articleId 的记录按缺失处理", async () => {
    const { readLastPlayback } = await import("@/core/playback/playback-persistence");
    localStore.set("lastPlayback", { currentOrdinal: 2 });
    expect(await readLastPlayback()).toBeUndefined();
  });
});
