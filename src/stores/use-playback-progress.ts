import { useEffect, useRef } from "react";
import type { PlaybackProgress } from "@/types/playback";
import { usePlayerStore } from "@/stores/player-store";
import { sendMessage } from "@/messaging/client";
import { PLAYBACK_CHANGED } from "@/messaging/events";

/**
 * 所有 UI 入口复用同一份后台播放快照，不在组件内另建播放状态。
 * 每个扩展页面/内容脚本仍各需一个监听器（runtime 广播不跨上下文共享内存），
 * 但同一页面内只应调用一次本 hook，避免重复 setProgress 与重复渲染。
 */
export function usePlaybackProgress(onError: (message: string) => void): PlaybackProgress {
  const progress = usePlayerStore((state) => state.progress);
  const setProgress = usePlayerStore((state) => state.setProgress);
  // 把回调放进 ref，避免调用方每次渲染传入新函数导致反复重订阅。
  const errorRef = useRef(onError);
  errorRef.current = onError;

  useEffect(() => {
    void sendMessage("playback/get", undefined)
      .then(setProgress)
      .catch((error: unknown) => errorRef.current(String(error)));
    const listener = (message: { type?: string; payload?: PlaybackProgress }) => {
      if (message.type === PLAYBACK_CHANGED && message.payload) {
        setProgress(message.payload);
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [setProgress]);

  return progress;
}
