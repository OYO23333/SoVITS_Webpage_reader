import type { PlaybackProgress } from "@/types/playback";
export const PLAYBACK_CHANGED = "reader:playback-changed";
export function announcePlayback(progress: PlaybackProgress, tabId?: number): void {
  chrome.runtime
    .sendMessage({
      protocolVersion: 1,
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
