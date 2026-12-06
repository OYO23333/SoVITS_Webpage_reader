import type { PlaybackProgress } from "@/types/playback";
import { PROTOCOL_VERSION } from "./protocol";
export const PLAYBACK_CHANGED = "reader:playback-changed";
/** Offscreen 试听失败时通知设置面板（不经 background 路由）。 */
export const VOICE_TEST_ERROR = "reader:voice-test-error";
export function announcePlayback(progress: PlaybackProgress, tabId?: number): void {
  chrome.runtime
    .sendMessage({
      protocolVersion: PROTOCOL_VERSION,
      type: PLAYBACK_CHANGED,
      requestId: crypto.randomUUID(),
      payload: progress,
    })
    .catch(() => undefined);
  // 内容脚本不在 runtime 广播范围内，页面浮层必须单独用 tabs.sendMessage。
  if (tabId !== undefined) {
    void chrome.tabs
      .sendMessage(tabId, { type: PLAYBACK_CHANGED, payload: progress })
      .catch(() => undefined);
  }
}
