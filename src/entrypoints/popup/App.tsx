import { useEffect, useState } from "react";
import { sendMessage } from "@/messaging/client";
import { PlayerControls } from "@/components/player/PlayerControls";
import { ProgressBar } from "@/components/player/ProgressBar";
import { STATUS_LABELS } from "@/components/player/PlaybackStatus";
import { usePlayerStore } from "@/stores/player-store";
import { toUserMessage } from "@/utils/error-messages";

export default function App() {
  const { progress, setProgress } = usePlayerStore();
  const [error, setError] = useState("");

  useEffect(() => {
    void sendMessage("playback/get", undefined)
      .then((state) => setProgress(state))
      .catch(() => undefined);
    const listener = (message: { type?: string; payload?: typeof progress }) => {
      if (message.type === "reader:playback-changed" && message.payload)
        setProgress(message.payload);
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [setProgress]);

  function openSidePanel(): void {
    // 同步调用以保留用户手势；WINDOW_ID_CURRENT 失败时再异步回退到 tabId。
    try {
      chrome.sidePanel
        .open({ windowId: chrome.windows.WINDOW_ID_CURRENT })
        .catch(() => openSidePanelByTab());
    } catch {
      openSidePanelByTab();
    }
  }

  function openSidePanelByTab(): void {
    chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
      if (tab?.id === undefined) {
        setError("找不到当前标签页");
        return;
      }
      void chrome.sidePanel
        .open({ tabId: tab.id })
        .catch((cause) => setError(toUserMessage(cause)));
    });
  }

  return (
    <main>
      <h1>阅读器</h1>
      <button onClick={openSidePanel}>打开阅读侧栏</button>
      <p>{STATUS_LABELS[progress.status] ?? progress.status}</p>
      <ProgressBar current={progress.currentOrdinal} total={progress.totalSegments} />
      <PlayerControls status={progress.status} disabled={!progress.articleId} />
      {(error || progress.error) && (
        <p className="error" role="alert">
          {error || progress.error}
        </p>
      )}
    </main>
  );
}
