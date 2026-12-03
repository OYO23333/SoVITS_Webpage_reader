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
      .catch((cause) => setError(toUserMessage(cause)));
    const listener = (message: { type?: string; payload?: typeof progress }) => {
      if (message.type === "reader:playback-changed" && message.payload)
        setProgress(message.payload);
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [setProgress]);

  return (
    <main>
      <h1>阅读器</h1>
      <div className="toolbar">
        <button type="button" onClick={() => chrome.runtime.openOptionsPage()}>
          声音设置
        </button>
      </div>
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
