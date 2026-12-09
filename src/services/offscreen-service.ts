/**
 * Offscreen Document 生命周期管理。
 *
 * 最低 Chrome 版本：119。
 * - chrome.offscreen.createDocument() 自 Chrome 109 提供；
 * - chrome.offscreen.hasDocument() 自 Chrome 150 才提供，不能用于存在性探测；
 * - chrome.runtime.getContexts() 自 Chrome 116 提供，因此统一用它判断 offscreen 文档是否已存在。
 * wxt.config.ts 的 minimum_chrome_version 与发布校验必须与此保持一致。
 */
import { raceWithAbort } from "@/services/playback-gateway";
import { AppError, isAbortError } from "@/utils/errors";

/** 运行时缺少 chrome.runtime.getContexts（Chrome < 116）时抛出的错误码。 */
export const OFFSCREEN_UNSUPPORTED = "OFFSCREEN_UNSUPPORTED";

// @types/chrome 把 ContextType 声明为字符串枚举，字面量不能直接赋给枚举类型。
const OFFSCREEN_CONTEXT_TYPE = "OFFSCREEN_DOCUMENT" as chrome.runtime.ContextType;

let creating: Promise<void> | null = null;
let creatingController: AbortController | undefined;
let creatingWaiters = 0;

function unsupportedError(cause?: unknown): AppError {
  const error = new AppError(
    OFFSCREEN_UNSUPPORTED,
    "当前浏览器不支持后台播放器所需的 offscreen 文档探测，请升级到 Chrome 119 或更高版本。",
  );
  if (cause !== undefined) error.cause = cause;
  return error;
}

/**
 * 只判断是否存在 offscreen 文档。扩展只创建一个 offscreen.html，
 * 因此不按 documentUrls 过滤，保持与旧 hasDocument() 相同的语义。
 */
async function hasOffscreenDocument(signal?: AbortSignal): Promise<boolean> {
  const getContexts = chrome.runtime?.getContexts;
  if (typeof getContexts !== "function") throw unsupportedError();
  try {
    const contexts = await raceWithAbort(
      chrome.runtime.getContexts({ contextTypes: [OFFSCREEN_CONTEXT_TYPE] }),
      signal,
    );
    return contexts.length > 0;
  } catch (error) {
    // 取消与 10 秒超时保持原有语义，不能被误报成“浏览器不支持”。
    if (isAbortError(error) || signal?.aborted) throw error;
    if (error instanceof AppError && error.code === "OFFSCREEN_TIMEOUT") throw error;
    throw unsupportedError(error);
  }
}

/** 所有调用方等待同一个创建事务；最后一个等待方停止时才中止创建。 */
async function createOffscreen(signal?: AbortSignal): Promise<void> {
  if (await hasOffscreenDocument(signal)) return;
  if (await hasOffscreenDocument(signal)) return;
  await raceWithAbort(
    chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK],
      justification: "在后台播放 GPT-SoVITS 合成的分句音频",
    }),
    signal,
  );
}

export async function ensureOffscreen(signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  if (await hasOffscreenDocument(signal)) return;
  // 最后一个等待方离开后会中止共享创建；此时 finally 可能还没来得及清空 creating。
  // 新调用方不能附着到已中止的 pending 上，否则会直接收到 AbortError。
  if (creatingController?.signal.aborted) {
    creating = null;
    creatingController = undefined;
  }
  if (!creating) {
    creatingController = new AbortController();
    creating = createOffscreen(creatingController.signal);
  }
  const pending = creating;
  creatingWaiters++;
  // abort 监听与 finally 都会调用 release；必须幂等，否则单个等待方离开会把计数清零，
  // 连带中止仍在等待同一个创建事务的其它调用方。
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    creatingWaiters = Math.max(0, creatingWaiters - 1);
    if (creatingWaiters === 0 && creating === pending) creatingController?.abort();
  };
  signal?.addEventListener("abort", release, { once: true });
  try {
    await raceWithAbort(pending, signal);
  } finally {
    signal?.removeEventListener("abort", release);
    release();
    if (creating === pending && creatingWaiters === 0) {
      // 没有等待方的创建可以立即中止；仍有等待方时保留同一个创建事务。
      await pending.catch(() => undefined);
      if (creating === pending) {
        creating = null;
        creatingController = undefined;
      }
    }
  }
}
