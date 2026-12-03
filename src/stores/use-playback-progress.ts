import { useEffect } from "react";
import type { PlaybackProgress } from "@/types/playback";
import { usePlayerStore } from "@/stores/player-store";
import { sendMessage } from "@/messaging/client";

/** 所有 UI 入口复用同一份后台播放快照，不在组件内另建播放状态。 */
export function usePlaybackProgress(onError: (message: string) => void): PlaybackProgress {
  const { progress, setProgress } = usePlayerStore();

  useEffect(() => {
    void sendMessage("playback/get", undefined)
      .then(setProgress)
      .catch((error: unknown) => onError(String(error)));
    const listener = (message: { type?: string; payload?: PlaybackProgress }) => {
      if (message.type === "reader:playback-changed" && message.payload) {
        setProgress(message.payload);
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [setProgress, onError]);

  return progress;
}
