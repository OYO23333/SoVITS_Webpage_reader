import { useCallback, useEffect, useState } from "react";
import { sendMessage } from "@/messaging/client";
import { PlayerControls } from "@/components/player/PlayerControls";
import { ProgressBar } from "@/components/player/ProgressBar";
import { STATUS_LABELS } from "@/components/player/PlaybackStatus";
import { usePlayerStore } from "@/stores/player-store";
import { toUserMessage } from "@/utils/error-messages";
import { extractActiveTab } from "@/services/tab-reading-service";

export default function App() {
  const { progress, setProgress } = usePlayerStore();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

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

  const openWorkbench = useCallback(() => {
    // 不强行带入正在播放的旧文章，让工作台按最近编辑/打开记录选择。
    void sendMessage("workbench/open", {}).catch((cause) => setError(toUserMessage(cause)));
  }, []);

  async function readCurrent(): Promise<void> {
    setBusy(true);
    setError("");
    try {
      const { article, tabId } = await extractActiveTab();
      const created = await sendMessage("article/create", {
        title: article.title,
        text: article.text,
        sourceType: article.sourceType,
        ...(article.sourceUrl ? { sourceUrl: article.sourceUrl } : {}),
        ...(article.author ? { author: article.author } : {}),
        ...(article.language ? { language: article.language } : {}),
      });
      await sendMessage("playback/start", { articleId: created.articleId, tabId });
      // 留在当前文章页，用户可立即使用悬浮控件；工作台仍可从其按钮单独打开。
      await chrome.tabs.sendMessage(tabId, { type: "reader:show-overlay", payload: {} });
    } catch (cause) {
      setError(toUserMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>阅读器</h1>
      <div className="toolbar">
        <button type="button" disabled={busy} onClick={() => void readCurrent()}>
          {busy ? "正在提取…" : "提取并朗读"}
        </button>
        <button type="button" onClick={openWorkbench}>
          阅读工作台
        </button>
        <button type="button" onClick={() => chrome.runtime.openOptionsPage()}>
          声音设置
        </button>
      </div>
      <p className="hint">选区优先；没有选区时提取当前网页正文。</p>
      {progress.articleTitle && <p>{progress.articleTitle}</p>}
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
