import type { ReaderHighlightPayload } from "@/core/playback/highlight-target";
import { PROTOCOL_VERSION, type MessageMap } from "@/messaging/protocol";
import { CONTENT_EVENTS } from "@/messaging/content-events";
import { AppError } from "@/utils/errors";

type OffscreenControlRequest = MessageMap["offscreen/control"]["request"];
type OffscreenControlState = MessageMap["offscreen/control"]["response"];
type OffscreenPlayRequest = MessageMap["offscreen/play"]["request"];
type OffscreenPlayResult = MessageMap["offscreen/play"]["response"];

const OFFSCREEN_RESPONSE_TIMEOUT_MS = 10_000;

function timeoutRejection(): { promise: Promise<never>; dispose: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new AppError("OFFSCREEN_TIMEOUT", "后台播放器没有响应，请重试。")),
      OFFSCREEN_RESPONSE_TIMEOUT_MS,
    );
  });
  return { promise, dispose: () => clearTimeout(timer) };
}

function abortRejection(signal: AbortSignal): { promise: Promise<never>; dispose: () => void } {
  let dispose: () => void = () => undefined;
  const promise = new Promise<never>((_resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("操作已取消", "AbortError"));
      return;
    }
    const onAbort = () => reject(new DOMException("操作已取消", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    dispose = () => signal.removeEventListener("abort", onAbort);
  });
  return { promise, dispose };
}

/** Chrome 消息通道没有取消协议：停止必须立即结束等待，迟到响应由控制器按会话丢弃。 */
export async function raceWithAbort<T>(operation: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) throw new DOMException("操作已取消", "AbortError");
  const abort = signal ? abortRejection(signal) : undefined;
  const timeout = timeoutRejection();
  const pending = [operation, timeout.promise, ...(abort ? [abort.promise] : [])];
  try {
    return await Promise.race(pending);
  } finally {
    timeout.dispose();
    abort?.dispose();
  }
}

/**
 * Background 与 Offscreen / 内容脚本之间的薄网关。
 * 只负责发消息与吞掉“接收端已关闭”的可恢复错误，不持有播放状态。
 */
export async function requestOffscreenControl(
  payload: OffscreenControlRequest,
  signal?: AbortSignal,
): Promise<OffscreenControlState | undefined> {
  try {
    return await raceWithAbort(
      chrome.runtime.sendMessage({
        protocolVersion: PROTOCOL_VERSION,
        type: "offscreen/control",
        requestId: crypto.randomUUID(),
        payload,
      }),
      signal,
    );
  } catch (error) {
    if (signal?.aborted) throw new DOMException("操作已取消", "AbortError");
    if (error instanceof AppError && error.code === "OFFSCREEN_TIMEOUT") throw error;
    if (error instanceof AppError) throw error;
    // Offscreen 可能尚未创建，或者在停止后已被回收。
    return undefined;
  }
}

export function requestOffscreenPlay(
  payload: OffscreenPlayRequest,
  signal?: AbortSignal,
): Promise<OffscreenPlayResult | undefined> {
  return raceWithAbort(
    chrome.runtime.sendMessage({
      protocolVersion: PROTOCOL_VERSION,
      type: "offscreen/play",
      requestId: crypto.randomUUID(),
      payload,
    }),
    signal,
  );
}

export function pushReaderHighlight(tabId: number, payload: ReaderHighlightPayload): void {
  void chrome.tabs
    .sendMessage(tabId, { type: CONTENT_EVENTS.highlight, payload })
    .catch(() => undefined);
}

export function clearReaderHighlight(tabId: number): void {
  void chrome.tabs
    .sendMessage(tabId, { type: CONTENT_EVENTS.clearHighlight, payload: {} })
    .catch(() => undefined);
}
