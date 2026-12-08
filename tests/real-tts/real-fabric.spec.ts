/**
 * 真实 Fabric 真机验收。默认跳过，只有显式设置 E2E_REAL_TTS=1 才运行。
 *
 * 走的消息链与用户点击完全一致：config/save → config/voices → 选角色再 config/save
 * → config/test（连接测试）→ article/create → playback/start → playback/get →
 * playback/control(stop)。音频断言用 cache/usage + IndexedDB audioCache 的 RIFF 头。
 *
 * 为什么独立目录：tests/e2e 的用例全部依赖 mock TTS 的计数与控制接口，
 * 真机用例不能共享那些断言；globalSetup 与扩展副本生成逻辑则直接复用。
 *
 * 用法：E2E_REAL_TTS=1 pnpm test:real-tts
 */
import {
  test,
  expect,
  seedProviderConfig,
  sendExtensionMessage,
  createArticle,
  startPlayback,
} from "../e2e/fixtures";
import type { Page, Worker } from "@playwright/test";
import type {
  VoiceInfo,
  HealthResult,
  ProviderConfig,
  VoicePreset,
} from "../../src/types/provider";

const REAL_BASE_URL = process.env.E2E_REAL_TTS_URL ?? "http://127.0.0.1:9881/v1";
const ARTICLE_TEXT = "这是真机验收。GPT-SoVITS 阅读器正在用本机 Fabric 合成这一句话。";

interface ProgressSample {
  status: string;
  synthesisReadyCount: number;
  synthesisTotal: number;
  synthesisActive: boolean;
  segmentOffsetMs: number;
  currentOrdinal: number;
  totalSegments: number;
}

test.skip(process.env.E2E_REAL_TTS !== "1", "真机验收需显式 E2E_REAL_TTS=1");

test("真实 Fabric：配置、取角色、连接测试、合成、播放、缓存 WAV", async ({
  workbench,
  extensionId,
}) => {
  // F2 真机控制台日志：捕获工作台页面与扩展 Service Worker 的所有 error。
  // 后台 fetch / Offscreen 的报错不会出现在工作台 console，必须两条都挂。
  const consoleErrors: string[] = [];
  const attachConsole = (source: string, emitter: Page | Worker) => {
    emitter.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(`[${source}] ${msg.text()}`);
    });
    // Worker 没有 pageerror，用 on 的事件名在两者间取交集即可。
    (emitter as Page).on("pageerror", (err) => consoleErrors.push(`[${source}] ${String(err)}`));
  };
  attachConsole("workbench", workbench);
  for (const worker of workbench.context().serviceWorkers()) {
    if (worker.url().startsWith("chrome-extension://")) attachConsole("sw", worker);
  }
  // Offscreen 文档是后创建的，在这里挂监听，覆盖真实音频解码/播放阶段的报错。
  workbench.context().on("page", (page) => {
    if (page.url().startsWith(`chrome-extension://${extensionId}/`)) {
      attachConsole(page.url().split("/").pop() ?? "page", page);
    }
  });

  console.log(`[real-tts] extensionId=${extensionId} base=${REAL_BASE_URL}`);

  await seedProviderConfig(workbench, REAL_BASE_URL);

  // 取真实角色列表，走 config/voices 而不是直接 fetch Fabric。
  const provider = (
    await sendExtensionMessage<{ provider: ProviderConfig }>(workbench, "config/get")
  ).provider;
  const voices = await sendExtensionMessage<VoiceInfo[]>(workbench, "config/voices", { provider });
  console.log(`[real-tts] voices=${voices.length}，第一个=${JSON.stringify(voices[0])}`);
  expect(voices.length, "Fabric 没有返回角色").toBeGreaterThan(0);

  const voice = voices[0]!;
  const preset: VoicePreset = {
    id: "e2e-preset",
    providerId: provider.id,
    name: "Real Voice",
    textLanguage: "zh",
    promptText: "",
    promptLanguage: "zh",
    referenceMode: "server-path",
    promptAudioPath: "",
    voiceId: voice.id,
    voiceName: voice.name,
    inferenceParams: { speedFactor: 1 },
    revision: 2,
  };
  await sendExtensionMessage(workbench, "config/save", {
    provider: { ...provider, timeoutMs: 90_000 },
    preset,
  });

  // 连接测试就是一次真实合成，等价于用户点「保存并试听」。
  const health = await sendExtensionMessage<HealthResult>(workbench, "config/test", {
    provider: { ...provider, timeoutMs: 90_000 },
    preset,
  });
  console.log(`[real-tts] config/test: ${JSON.stringify(health)}`);
  expect(health.ok, `连接测试失败: ${JSON.stringify(health)}`).toBe(true);

  const { articleId, segmentCount } = await createArticle(workbench, ARTICLE_TEXT, "真机验收");
  console.log(`[real-tts] article=${articleId} segments=${segmentCount}`);

  await startPlayback(workbench, articleId);
  // B4 双进度：在真实合成期间持续采样，合成进度（synthesisReadyCount/synthesisTotal）
  // 与播放进度（currentOrdinal/segmentOffsetMs）是两条独立的曲线，不能互相顶替。
  const samples = await sampleProgress(workbench, 60_000);
  console.log(
    `[real-tts] B4 采样 ${samples.length} 次:\n` +
      samples
        .map(
          (s) =>
            `  ${s.status} 合成 ${s.synthesisReadyCount}/${s.synthesisTotal} active=${s.synthesisActive} ` +
            `播放 ${s.currentOrdinal + 1}/${s.totalSegments} offset=${Math.round(s.segmentOffsetMs)}ms`,
        )
        .join("\n"),
  );
  expect(samples.length, "没有采到任何进度").toBeGreaterThan(0);
  const last = samples.at(-1)!;
  expect(last.synthesisTotal, "合成总数未上报").toBeGreaterThan(0);
  expect(last.synthesisReadyCount, "合成进度没有推进").toBeGreaterThan(0);
  expect(last.synthesisReadyCount).toBeLessThanOrEqual(last.synthesisTotal);
  expect(last.status).not.toBe("error");

  // 播放进度必须真的走过时间轴：读到过非零 segmentOffsetMs，
  // 或者整篇读完。两者都没有说明播放条是死的。
  const sawPlaybackMotion =
    samples.some((s) => s.segmentOffsetMs > 0) || last.status === "completed";
  console.log(`[real-tts] B4 播放时间轴有推进: ${sawPlaybackMotion}`);
  expect(sawPlaybackMotion, "播放进度没有推进（segmentOffsetMs 一直为 0）").toBe(true);

  // 等到至少一段音频真正落进 IndexedDB，再校验 RIFF 头。
  const audio = await waitForCachedWav(workbench);
  console.log(`[real-tts] cached audio: ${JSON.stringify(audio)}`);
  expect(audio.found, "IndexedDB 里没有缓存到真实音频").toBe(true);
  expect(audio.magic, "缓存内容不是 WAV").toBe("RIFF");

  const usage = await sendExtensionMessage<{ bytes: number; limitBytes: number }>(
    workbench,
    "cache/usage",
  );
  console.log(`[real-tts] cache usage: ${usage.bytes} / ${usage.limitBytes}`);
  expect(usage.bytes).toBeGreaterThan(0);

  await sendExtensionMessage(workbench, "playback/control", { action: "stop" });

  // F2：整条链路结束后统一判定，避免播放中的瞬时告警被误记成错误。
  console.log(`[real-tts] 控制台错误 ${consoleErrors.length} 条`);
  if (consoleErrors.length) console.log(consoleErrors.join("\n"));
  expect(consoleErrors, "真机控制台出现错误").toEqual([]);
  console.log("[real-tts] PASS");
});

/** 每 500ms 取一次 playback/get，直到读完或超时；返回全部样本供双进度断言。 */
async function sampleProgress(
  page: Parameters<typeof sendExtensionMessage>[0],
  timeoutMs: number,
): Promise<ProgressSample[]> {
  const deadline = Date.now() + timeoutMs;
  const samples: ProgressSample[] = [];
  while (Date.now() < deadline) {
    const progress = await sendExtensionMessage<ProgressSample>(page, "playback/get");
    samples.push(progress);
    if (progress.status === "completed" || progress.status === "error") break;
    await page.waitForTimeout(500);
  }
  return samples;
}

/** 轮询 audioCache 表，直到出现 >1KB 的 Blob 并读出前 4 字节。 */
async function waitForCachedWav(
  page: Parameters<typeof sendExtensionMessage>[0],
  timeoutMs = 120_000,
): Promise<{ found: boolean; bytes?: number; magic?: string }> {
  const deadline = Date.now() + timeoutMs;
  let last: { found: boolean; bytes?: number; magic?: string } = { found: false };
  while (Date.now() < deadline) {
    last = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolveOpen, rejectOpen) => {
        const req = indexedDB.open("gpt-sovits-reader");
        req.onsuccess = () => resolveOpen(req.result);
        req.onerror = () => rejectOpen(req.error);
      });
      try {
        if (!db.objectStoreNames.contains("audioCache")) return { found: false };
        const rows = await new Promise<Array<Record<string, unknown>>>(
          (resolveRead, rejectRead) => {
            const req = db.transaction("audioCache", "readonly").objectStore("audioCache").getAll();
            req.onsuccess = () => resolveRead(req.result as Array<Record<string, unknown>>);
            req.onerror = () => rejectRead(req.error);
          },
        );
        for (const row of rows) {
          const blob = (row.blob ?? row.data ?? row.audio) as Blob | undefined;
          if (blob instanceof Blob && blob.size > 1000) {
            return { found: true, bytes: blob.size, magic: await blob.slice(0, 4).text() };
          }
        }
        return { found: false };
      } finally {
        db.close();
      }
    });
    if (last.found) return last;
    await page.waitForTimeout(500);
  }
  return last;
}
