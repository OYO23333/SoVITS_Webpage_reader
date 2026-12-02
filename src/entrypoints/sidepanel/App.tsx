import { useEffect, useRef, useState } from "react";
import { sendMessage } from "@/messaging/client";
import { ArticlePreview } from "@/components/reader/ArticlePreview";
import { ExtractionOptions } from "@/components/reader/ExtractionOptions";
import { SegmentList } from "@/components/reader/SegmentList";
import { HistoryPanel } from "@/components/history/HistoryPanel";
import { PlayerControls } from "@/components/player/PlayerControls";
import { ProgressBar } from "@/components/player/ProgressBar";
import { STATUS_LABELS } from "@/components/player/PlaybackStatus";
import { usePlayerStore } from "@/stores/player-store";
import { toUserMessage } from "@/utils/error-messages";
import type { ArticleInput } from "@/types/article";
import type { ArticleHistoryItem, SegmentHistoryItem } from "@/types/history";

interface ExtractionData {
  title: string;
  text: string;
  sourceType: "page" | "selection";
  sourceUrl?: string;
  author?: string;
  language?: string;
}

interface ExtractionResponse {
  ok: boolean;
  data?: ExtractionData;
  error?: string;
}

export default function App() {
  const [text, setText] = useState("");
  const [title, setTitle] = useState("网页正文");
  const [sourceType, setSourceType] = useState<"page" | "selection" | "manual">("manual");
  const [sourceUrl, setSourceUrl] = useState("");
  const [author, setAuthor] = useState("");
  const [language, setLanguage] = useState("");
  const [articleId, setArticleId] = useState("");
  const [tabId, setTabId] = useState<number | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  const { progress, setProgress } = usePlayerStore();

  useEffect(() => {
    void sendMessage("playback/get", undefined)
      .then((state) => setProgress(state))
      .catch(() => undefined);
    void sendMessage("article/last", undefined)
      .then(async ([article]) => {
        if (!article) return;
        const saved = await sendMessage("article/get", { articleId: article.id });
        setText(saved.article.rawText);
        setTitle(saved.article.title);
        setSourceType(saved.article.sourceType);
        setSourceUrl(saved.article.sourceUrl ?? "");
        setAuthor(saved.article.author ?? "");
        setLanguage(saved.article.language ?? "");
        setArticleId(saved.article.id);
      })
      .catch(() => undefined);
    const listener = (message: { type?: string; payload?: typeof progress }) => {
      if (message.type === "reader:playback-changed" && message.payload)
        setProgress(message.payload);
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [setProgress]);

  async function withBusy(task: () => Promise<void>): Promise<void> {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (cause) {
      setError(toUserMessage(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function extract(): void {
    void withBusy(async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error("找不到当前标签页");
      try {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["reader.js"] });
      } catch {
        // 已注入时允许继续；若页面受限，下面的消息会给出错误。
      }
      const result = await chrome.tabs.sendMessage<unknown, ExtractionResponse>(tab.id, {
        type: "reader:extract",
      });
      if (!result.ok || !result.data) throw new Error(result.error ?? "提取失败");
      const data = result.data;
      setText(data.text);
      setTitle(data.title);
      setSourceType(data.sourceType);
      setSourceUrl(data.sourceUrl ?? "");
      setAuthor(data.author ?? "");
      setLanguage(data.language ?? "");
      setArticleId("");
      setTabId(tab.id);
    });
  }

  async function persistArticle(): Promise<string> {
    const input: ArticleInput = {
      sourceType,
      title,
      text,
      ...(sourceUrl ? { sourceUrl } : {}),
      ...(author ? { author } : {}),
      ...(language ? { language } : {}),
    };
    const result = await sendMessage("article/create", input);
    setArticleId(result.articleId);
    return result.articleId;
  }

  function save(): void {
    void withBusy(async () => {
      await persistArticle();
    });
  }

  function start(): void {
    void withBusy(async () => {
      const id = articleId || (await persistArticle());
      const isCurrentArticle = progress.articleId === id;
      const startOrdinal =
        isCurrentArticle && progress.status !== "completed" ? progress.currentOrdinal : 0;
      await sendMessage("playback/start", {
        articleId: id,
        startOrdinal,
        ...(tabId !== undefined ? { tabId } : {}),
      });
    });
  }

  async function openArticleAndPlay(articleIdToOpen: string, ordinal: number): Promise<void> {
    const saved = await sendMessage("article/get", { articleId: articleIdToOpen });
    setText(saved.article.rawText);
    setTitle(saved.article.title);
    setSourceType(saved.article.sourceType);
    setSourceUrl(saved.article.sourceUrl ?? "");
    setAuthor(saved.article.author ?? "");
    setLanguage(saved.article.language ?? "");
    setArticleId(saved.article.id);
    setTabId(undefined);
    await sendMessage("playback/start", {
      articleId: articleIdToOpen,
      startOrdinal: ordinal,
    });
  }

  function openArticleHistory(item: ArticleHistoryItem): void {
    void withBusy(() => openArticleAndPlay(item.articleId, item.currentOrdinal));
  }

  function openSegmentHistory(item: SegmentHistoryItem): void {
    void withBusy(() => openArticleAndPlay(item.articleId, item.ordinal));
  }

  return (
    <main>
      <h1>GPT-SoVITS 阅读器</h1>
      <ExtractionOptions />
      <div className="toolbar">
        <button disabled={busy} onClick={extract}>
          提取当前网页
        </button>
        <button onClick={() => chrome.runtime.openOptionsPage()}>声音设置</button>
      </div>
      <ArticlePreview
        text={text}
        onChange={(value) => {
          setText(value);
          setSourceType("manual");
          setArticleId("");
        }}
      />
      <p className="hint">{text.length} 字</p>
      <div className="toolbar">
        <button disabled={busy || !text.trim()} onClick={save}>
          保存文章
        </button>
        <button className="primary" disabled={busy || !text.trim()} onClick={start}>
          {articleId && progress.currentOrdinal > 0 ? "开始朗读" : "从头朗读"}
        </button>
      </div>
      <SegmentList count={progress.totalSegments} current={progress.currentOrdinal} />
      <ProgressBar current={progress.currentOrdinal} total={progress.totalSegments} />
      <p>{STATUS_LABELS[progress.status] ?? progress.status}</p>
      <PlayerControls status={progress.status} disabled={!progress.articleId} />
      <HistoryPanel
        refreshKey={`${progress.articleId ?? ""}:${progress.currentOrdinal}:${progress.status}`}
        onOpenArticle={openArticleHistory}
        onOpenSegment={openSegmentHistory}
      />
      {(error || progress.error) && (
        <p className="error" role="alert">
          {error || progress.error}
        </p>
      )}
    </main>
  );
}
