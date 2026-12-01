import type { PlaybackProgress } from "@/types/playback";
export const PLAYBACK_CHANGED = "reader:playback-changed";
export function announcePlayback(progress: PlaybackProgress): void {
  chrome.runtime
    .sendMessage({
      protocolVersion: 1,
      type: PLAYBACK_CHANGED,
      requestId: crypto.randomUUID(),
      payload: progress,
    })
    .catch(() => undefined);
}
