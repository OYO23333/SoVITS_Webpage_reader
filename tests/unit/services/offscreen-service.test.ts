import { beforeEach, describe, expect, it, vi } from "vitest";

interface OffscreenStub {
  createCalls: () => number;
  getContextsCalls: () => number;
  release: () => void;
  setExists: (value: boolean) => void;
  setProbeError: (error: unknown) => void;
}

interface StubOptions {
  exists?: boolean;
  withoutGetContexts?: boolean;
}

/** getContexts 默认报告“不存在”，createDocument 挂起直到测试显式放行。 */
function stubChrome(options: StubOptions = {}): OffscreenStub {
  let createCalls = 0;
  let getContextsCalls = 0;
  let exists = options.exists ?? false;
  let probeError: unknown;
  let releaseCreate: (() => void) | undefined;
  const runtime: Record<string, unknown> = {};
  if (!options.withoutGetContexts) {
    runtime.getContexts = () => {
      getContextsCalls += 1;
      if (probeError !== undefined) return Promise.reject(probeError);
      const contexts = exists
        ? [{ contextType: "OFFSCREEN_DOCUMENT", contextId: "offscreen" }]
        : [];
      return Promise.resolve(contexts);
    };
  }
  vi.stubGlobal("chrome", {
    runtime,
    offscreen: {
      Reason: { AUDIO_PLAYBACK: "AUDIO_PLAYBACK" },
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
    getContextsCalls: () => getContextsCalls,
    release: () => releaseCreate?.(),
    setExists: (value) => {
      exists = value;
    },
    setProbeError: (error) => {
      probeError = error;
    },
  };
}

/** 让所有已排队的微任务跑完，使调用都进入共享创建事务。 */
const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe("ensureOffscreen 探测与并发创建", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("已有 offscreen 文档时不重复创建", async () => {
    const stub = stubChrome({ exists: true });
    const { ensureOffscreen } = await import("@/services/offscreen-service");
    await ensureOffscreen();
    expect(stub.getContextsCalls()).toBeGreaterThanOrEqual(1);
    expect(stub.createCalls()).toBe(0);
  });

  it("没有 offscreen 文档时只创建一次", async () => {
    const stub = stubChrome();
    const { ensureOffscreen } = await import("@/services/offscreen-service");
    const call = ensureOffscreen();
    await tick();
    expect(stub.createCalls()).toBe(1);
    stub.release();
    await call;
  });

  it("并发 3 次调用只创建 1 次", async () => {
    const stub = stubChrome();
    const { ensureOffscreen } = await import("@/services/offscreen-service");
    const calls = [ensureOffscreen(), ensureOffscreen(), ensureOffscreen()];
    await tick();
    expect(stub.createCalls()).toBe(1);
    stub.release();
    await Promise.all(calls);
  });

  it("getContexts 抛错时返回 OFFSCREEN_UNSUPPORTED，且失败态不缓存", async () => {
    const stub = stubChrome();
    stub.setProbeError(new Error("getContexts unavailable"));
    const { ensureOffscreen, OFFSCREEN_UNSUPPORTED } = await import("@/services/offscreen-service");
    const error = await ensureOffscreen().then(
      () => undefined,
      (cause: unknown) => cause,
    );
    // vi.resetModules() 后服务与测试拿到的 AppError 不是同一个模块实例，按错误码断言。
    expect((error as { code?: string }).code).toBe(OFFSCREEN_UNSUPPORTED);
    expect(stub.createCalls()).toBe(0);

    // 失败不能被缓存在 creating 上：下一次调用必须重新探测并正常创建。
    stub.setProbeError(undefined);
    const retry = ensureOffscreen();
    await tick();
    expect(stub.getContextsCalls()).toBeGreaterThan(1);
    expect(stub.createCalls()).toBe(1);
    stub.release();
    await retry;
  });

  it("运行时缺少 getContexts 时返回 OFFSCREEN_UNSUPPORTED", async () => {
    stubChrome({ withoutGetContexts: true });
    const { ensureOffscreen, OFFSCREEN_UNSUPPORTED } = await import("@/services/offscreen-service");
    const error = await ensureOffscreen().then(
      () => undefined,
      (cause: unknown) => cause,
    );
    expect((error as { code?: string }).code).toBe(OFFSCREEN_UNSUPPORTED);
  });
});

describe("ensureOffscreen 并发取消", () => {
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
