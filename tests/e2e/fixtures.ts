import { test as base, expect, chromium, type BrowserContext, type Worker } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";

/** 固定 mock TTS 端口，与 playwright.config.ts 的 webServer 保持一致。 */
export const MOCK_TTS_BASE_URL = `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? "19881"}/v1`;

const EXTENSION_DIR = resolve(process.env.E2E_EXTENSION_DIR ?? ".output/chrome-mv3-e2e");

/**
 * MV3 Service Worker 是事件驱动的，启动后可能很快休眠。
 * 先订阅 serviceworker 事件，再轮询 context.serviceWorkers()，
 * 拿到 chrome-extension:// 的 worker 后从 URL 解析扩展 ID。
 */
async function findExtensionWorker(context: BrowserContext): Promise<Worker> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const worker = context
      .serviceWorkers()
      .find((candidate) => candidate.url().startsWith("chrome-extension://"));
    if (worker) return worker;
    // 打开任意 http 页面不会唤醒扩展 SW；打开扩展页需要先知道 ID。
    // 因此这里只能等 context 自己把 worker 报出来，每次等待 250ms。
    await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  }
  throw new Error(
    `没有等到扩展 Service Worker。已加载目录: ${EXTENSION_DIR}，` +
      `当前 workers: ${
        context
          .serviceWorkers()
          .map((w) => w.url())
          .join(", ") || "(空)"
      }`,
  );
}

export const test = base.extend<{
  context: BrowserContext;
  extensionId: string;
  /** 已 seed mock TTS 配置的工作台页面。 */
  workbench: Awaited<ReturnType<BrowserContext["newPage"]>>;
  /** 可选地通过 CDP 关闭真实 Offscreen 文档；返回 false 时保留人工验收。 */
  offscreen: {
    close: () => Promise<boolean>;
  };
  mockState: () => Promise<MockState>;
  mockReset: void;
}>({
  /**
   * mock TTS 服务由 webServer 在整个测试运行期间共享。
   * 每个用例开始前复位计数、挂起开关和请求体，避免前一个用例的
   * pauseSpeech / 计数泄漏到后一个用例。
   */
  mockReset: [
    async ({}, use) => {
      const response = await fetch(`${MOCK_TTS_BASE_URL.replace(/\/v1$/, "")}/__reset`, {
        method: "POST",
      });
      if (!response.ok) throw new Error(`mock TTS 复位失败: HTTP ${response.status}`);
      await use();
    },
    { auto: true },
  ],

  // 每个测试独占一个临时 Chrome profile，避免 IndexedDB / SW 状态串扰。
  context: async ({}, use) => {
    const userDataDir = await mkdtemp(join(tmpdir(), "gpt-sovits-reader-e2e-"));
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: process.env.E2E_HEADLESS === "1",
      args: [
        `--disable-extensions-except=${EXTENSION_DIR}`,
        `--load-extension=${EXTENSION_DIR}`,
        // 让无用户手势的音频播放也走通，避免 E2E 依赖真实点击音频元素。
        "--autoplay-policy=no-user-gesture-required",
        "--mute-audio",
      ],
    });
    let closeError: unknown;
    try {
      await use(context);
    } finally {
      // Playwright 1.65 在 Windows 上关闭带 CDP/SW 操作的 context 时，
      // trace 分片可能已被清理，close 会报 traces/... ENOENT。用例本身已通过，
      // 这里只吞掉这一种测试设施噪声；其它 close 失败仍然抛出让用例失败。
      closeError = await context.close().then(
        () => null,
        (error: unknown) => error,
      );
      // Windows 上文件锁释放可能滞后，失败可忽略，临时目录在系统清理范围内。
      await rm(userDataDir, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
    }
    if (closeError) {
      const message = closeError instanceof Error ? closeError.message : String(closeError);
      if (!(message.includes("ENOENT") && message.includes("traces"))) throw closeError;
    }
  },

  extensionId: async ({ context }, use) => {
    const worker = await findExtensionWorker(context);
    const url = new URL(worker.url());
    expect(url.protocol).toBe("chrome-extension:");
    await use(url.hostname);
  },

  workbench: async ({ context, extensionId }, use) => {
    const page = await context.newPage();
    // workbench.html 是扩展页面，不需要 tabId；这里只测手动正文与播放链路。
    await page.goto(`chrome-extension://${extensionId}/workbench.html`);
    await page.waitForLoadState("domcontentloaded");
    await use(page);
    await page.close();
  },

  offscreen: async ({ context, extensionId }, use) => {
    await use({
      async close() {
        const cdp = await context.newCDPSession(context.pages()[0]!);
        const { targetInfos } = await cdp.send("Target.getTargets");
        const target = targetInfos.find(
          (item) => item.url === `chrome-extension://${extensionId}/offscreen.html`,
        );
        if (!target) return false;
        await cdp.send("Target.closeTarget", { targetId: target.targetId });
        return true;
      },
    });
  },

  mockState: async ({}, use) => {
    await use(async () => {
      const response = await fetch(`${MOCK_TTS_BASE_URL.replace(/\/v1$/, "")}/__state`);
      if (!response.ok) throw new Error(`mock state 读取失败: HTTP ${response.status}`);
      return (await response.json()) as MockState;
    });
  },
});

export { expect };

export interface MockState {
  voiceRequests: number;
  speechRequests: number;
  lastSpeechBody?: string;
  /** 最近请求过的文本；用于断言某篇文章没有被送去合成。 */
  speechInputs: string[];
  pauseSpeech: boolean;
  speechDelayMs: number;
  speechRequestsStarted: number;
}

/** 只用于测试诊断，精确卡住一条 TTS 请求以验证停止与新启动。 */
export async function setMockTts(options: {
  pauseSpeech?: boolean;
  speechDelayMs?: number;
}): Promise<void> {
  const response = await fetch(`${MOCK_TTS_BASE_URL.replace(/\/v1$/, "")}/__control`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(options),
  });
  if (!response.ok) throw new Error(`mock TTS 控制失败: HTTP ${response.status}`);
}

/** 通过真实后台消息执行设置、缓存与播放控制，避免绕过待验收的消息链。 */
export async function sendExtensionMessage<T>(
  page: Awaited<ReturnType<BrowserContext["newPage"]>>,
  type: string,
  payload?: unknown,
): Promise<T> {
  const result = await page.evaluate(
    async ({ messageType, messagePayload }) => {
      return (await chrome.runtime.sendMessage({
        protocolVersion: 1,
        type: messageType,
        requestId: crypto.randomUUID(),
        payload: messagePayload,
      })) as { ok: boolean; data?: T; error?: string };
    },
    { messageType: type, messagePayload: payload },
  );
  if (!result?.ok) throw new Error(`${type} 失败: ${result?.error ?? "无响应"}`);
  return result.data as T;
}

/**
 * 通过现有 config/save 消息把 mock TTS 写进 Dexie 与 chrome.storage.local。
 * 不手搓 IndexedDB，避免 schema 漂移时测试比产品先坏。
 */
export async function seedProviderConfig(
  page: Awaited<ReturnType<BrowserContext["newPage"]>>,
  baseUrl = MOCK_TTS_BASE_URL,
): Promise<void> {
  const result = await page.evaluate(async (url) => {
    const provider = {
      id: "e2e-provider",
      type: "gpt-sovits",
      name: "E2E Mock TTS",
      baseUrl: url,
      apiProfile: "gpt-sovits-fabric-v1",
      timeoutMs: 10_000,
    };
    const preset = {
      id: "e2e-preset",
      providerId: provider.id,
      name: "E2E Voice",
      textLanguage: "zh",
      promptText: "",
      promptLanguage: "zh",
      referenceMode: "server-path",
      promptAudioPath: "",
      voiceId: "e2e-voice",
      voiceName: "E2E Voice",
      inferenceParams: { speedFactor: 1 },
      revision: 1,
    };
    const response = await chrome.runtime.sendMessage({
      protocolVersion: 1,
      type: "config/save",
      requestId: crypto.randomUUID(),
      payload: { provider, preset },
    });
    return response as { ok: boolean; error?: string };
  }, baseUrl);

  if (!result?.ok) {
    throw new Error(`config/save 失败: ${result?.error ?? "无响应"}`);
  }
}

/** 通过后台消息创建文章，返回 articleId 与分句数。 */
export async function createArticle(
  page: Awaited<ReturnType<BrowserContext["newPage"]>>,
  text: string,
  title = "E2E 测试文章",
): Promise<{ articleId: string; segmentCount: number }> {
  const result = await page.evaluate(
    async ({ title: articleTitle, text: articleText }) => {
      const response = await chrome.runtime.sendMessage({
        protocolVersion: 1,
        type: "article/create",
        requestId: crypto.randomUUID(),
        payload: {
          title: articleTitle,
          text: articleText,
          sourceType: "manual",
        },
      });
      return response as {
        ok: boolean;
        data?: { articleId: string; segmentCount: number };
        error?: string;
      };
    },
    { title, text },
  );
  if (!result?.ok || !result.data) {
    throw new Error(`article/create 失败: ${result?.error ?? "无响应"}`);
  }
  return result.data;
}

/** 启动播放并返回初始会话快照。 */
export async function startPlayback(
  page: Awaited<ReturnType<BrowserContext["newPage"]>>,
  articleId: string,
  startOrdinal = 0,
): Promise<{ sessionId?: string; status?: string }> {
  const result = await page.evaluate(
    async ({ id, ordinal }) => {
      const response = await chrome.runtime.sendMessage({
        protocolVersion: 1,
        type: "playback/start",
        requestId: crypto.randomUUID(),
        payload: { articleId: id, startOrdinal: ordinal },
      });
      return response as { ok: boolean; data?: unknown; error?: string };
    },
    { id: articleId, ordinal: startOrdinal },
  );
  if (!result?.ok) throw new Error(`playback/start 失败: ${result?.error ?? "无响应"}`);
  return result.data as { sessionId?: string; status?: string };
}

/** 轮询 playback/get，直到状态满足条件或超时。 */
export async function waitForPlaybackStatus(
  page: Awaited<ReturnType<BrowserContext["newPage"]>>,
  expected: string[],
  timeoutMs = 20_000,
): Promise<{ status: string; currentOrdinal: number; error?: string }> {
  const deadline = Date.now() + timeoutMs;
  let last: { status: string; currentOrdinal: number; error?: string } = {
    status: "unknown",
    currentOrdinal: -1,
  };
  while (Date.now() < deadline) {
    const result = await page.evaluate(async () => {
      const response = await chrome.runtime.sendMessage({
        protocolVersion: 1,
        type: "playback/get",
        requestId: crypto.randomUUID(),
        payload: undefined,
      });
      return response as { ok: boolean; data?: unknown; error?: string };
    });
    if (result?.ok && result.data) {
      last = result.data as { status: string; currentOrdinal: number; error?: string };
      if (expected.includes(last.status)) return last;
      if (last.status === "error" && !expected.includes("error")) return last;
    }
    await page.waitForTimeout(250);
  }
  throw new Error(
    `等待播放状态 ${expected.join("/")} 超时，最后状态: ${last.status}` +
      (last.error ? `（${last.error}）` : ""),
  );
}

/**
 * 等到 mock TTS 的请求计数在 quietMs 内不再变化。
 * 预取是并发发起的，固定 sleep 在慢机器上可能过早读到基线；
 * 这里以“计数稳定”为条件，避免不同机器上的抖动。
 */
export async function waitForSpeechRequestsToSettle(
  page: Awaited<ReturnType<BrowserContext["newPage"]>>,
  mockState: () => Promise<MockState>,
  { quietMs = 500, timeoutMs = 10_000 }: { quietMs?: number; timeoutMs?: number } = {},
): Promise<number> {
  const deadline = Date.now() + timeoutMs;
  let last = -1;
  let stableSince = Date.now();
  while (Date.now() < deadline) {
    const { speechRequests } = await mockState();
    if (speechRequests !== last) {
      last = speechRequests;
      stableSince = Date.now();
    } else if (Date.now() - stableSince >= quietMs) {
      return last;
    }
    await page.waitForTimeout(100);
  }
  return last;
}
