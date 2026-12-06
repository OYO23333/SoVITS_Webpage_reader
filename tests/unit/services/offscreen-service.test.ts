import { beforeEach, describe, expect, it, vi } from "vitest";

interface OffscreenStub {
  createCalls: () => number;
  release: () => void;
}

/** hasDocument 恒为 false，createDocument 挂起直到测试显式放行。 */
function stubChrome(): OffscreenStub {
  let createCalls = 0;
  let releaseCreate: (() => void) | undefined;
  vi.stubGlobal("chrome", {
    offscreen: {
      Reason: { AUDIO_PLAYBACK: "AUDIO_PLAYBACK" },
      hasDocument: () => Promise.resolve(false),
      createDocument: () => {
        createCalls += 1;
        return new Promise<void>((resolve) => {
          releaseCreate = resolve;
        });
      },
    },
  });
  return {
    createCalls: () => createCalls,
    release: () => releaseCreate?.(),
  };
}

/** 让所有已排队的微任务跑完，使两个调用都进入共享创建事务。 */
const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe("ensureOffscreen 并发创建", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("单个等待方中止不会连带中止仍在等待的调用方", async () => {
    const stub = stubChrome();
    const { ensureOffscreen } = await import("@/services/offscreen-service");
    const first = new AbortController();
    const second = new AbortController();
    let secondSettled = false;
    const firstCall = ensureOffscreen(first.signal);
    const secondCall = ensureOffscreen(second.signal).finally(() => {
      secondSettled = true;
    });
    await tick();

    first.abort();
    const error = await firstCall.then(
      () => undefined,
      (cause: unknown) => cause,
    );
    expect((error as DOMException).name).toBe("AbortError");
    await tick();
    expect(secondSettled).toBe(false);
    expect(stub.createCalls()).toBe(1);

    stub.release();
    await secondCall;
    expect(secondSettled).toBe(true);
    expect(stub.createCalls()).toBe(1);
  });

  it("共享创建已中止但尚未清空时，新调用不会附着到旧的 pending", async () => {
    const stub = stubChrome();
    const { ensureOffscreen } = await import("@/services/offscreen-service");
    const first = new AbortController();
    const firstCall = ensureOffscreen(first.signal).catch(() => undefined);
    await tick();

    first.abort();
    // 不等待 first 的 finally：模拟 creating 仍指向已中止 pending 的窗口。
    const retry = ensureOffscreen();
    await tick();
    expect(stub.createCalls()).toBe(2);

    stub.release();
    await retry;
    await firstCall;
  });

  it("全部等待方中止后中止共享创建，后续调用重新创建", async () => {
    const stub = stubChrome();
    const { ensureOffscreen } = await import("@/services/offscreen-service");
    const first = new AbortController();
    const second = new AbortController();
    const firstCall = ensureOffscreen(first.signal);
    const secondCall = ensureOffscreen(second.signal);
    await tick();

    first.abort();
    await firstCall.catch(() => undefined);
    second.abort();
    await secondCall.catch(() => undefined);
    await tick();

    const retry = ensureOffscreen();
    await tick();
    expect(stub.createCalls()).toBe(2);
    stub.release();
    await retry;
  });
});
