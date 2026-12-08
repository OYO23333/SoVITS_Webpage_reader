import { useCallback, useEffect, useRef, useState } from "react";
import { sendMessage } from "@/messaging/client";
import { usePlaybackProgress } from "@/stores/use-playback-progress";
import { useReaderStore } from "@/stores/reader-store";
import { ArticleEditor } from "@/components/reader/ArticleEditor";
import { SegmentList } from "@/components/reader/SegmentList";
import { HistoryPanel } from "@/components/history/HistoryPanel";
import { PlayerControls } from "@/components/player/PlayerControls";
import { ProgressBar } from "@/components/player/ProgressBar";
import { STATUS_LABELS } from "@/components/player/PlaybackStatus";
import OptionsPanel from "@/components/provider/OptionsPanel";
import { toUserMessage } from "@/utils/error-messages";
import type { ArticleSegment } from "@/types/article";
import type { ArticleHistoryItem, SegmentHistoryItem } from "@/types/history";
import "./workbench.css";

export default function App() {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [articleId, setArticleId] = useState("");
  const initialTabId = Number(new URLSearchParams(location.search).get("tabId"));
  const [tabId, setTabId] = useState<number | undefined>(
    Number.isInteger(initialTabId) && initialTabId > 0 ? initialTabId : undefined,
  );
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceType, setSourceType] = useState<"page" | "selection" | "manual">("manual");
  const [segments, setSegments] = useState<ArticleSegment[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  const requestedArticleId = useRef(new URLSearchParams(location.search).get("articleId"));
  const progress = usePlaybackProgress((message) => setError(message));
  const { tab, setTab } = useReaderStore();

  useEffect(() => {
    const requestedTab = new URLSearchParams(location.search).get("tab");
    if (requestedTab === "reader" || requestedTab === "history" || requestedTab === "settings") {
      setTab(requestedTab);
    }
  }, [setTab]);

  const loadArticle = useCallback(async (id: string) => {
    const saved = await sendMessage("article/get", { articleId: id });
    setArticleId(id);
    setTitle(saved.article.title);
    setText(saved.article.rawText);
    setSourceUrl(saved.article.sourceUrl ?? "");
    setSourceType(saved.article.sourceType);
    setSegments(saved.segments);
    if (requestedArticleId.current && requestedArticleId.current !== id) setTabId(undefined);
  }, []);

  useEffect(() => {
    const requested = new URLSearchParams(location.search).get("articleId");
    void (
      requested
        ? loadArticle(requested)
        : sendMessage("article/last", undefined).then(([article]) =>
            article ? loadArticle(article.id) : undefined,
          )
    ).catch((cause) => setError(toUserMessage(cause)));
  }, [loadArticle]);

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

  async function persist(): Promise<string> {
    if (!text.trim()) throw new Error("请先粘贴或提取正文");
    const result = await sendMessage("article/create", {
      title: title.trim() || "网页正文",
      text,
      sourceType,
      ...(sourceUrl ? { sourceUrl } : {}),
    });
    setArticleId(result.articleId);
    await loadArticle(result.articleId);
    return result.articleId;
  }

  function start(): void {
    void withBusy(async () => {
      const id = articleId || (await persist());
      await sendMessage("playback/start", {
        articleId: id,
        startOrdinal:
          progress.articleId === id && progress.status !== "completed"
            ? progress.currentOrdinal
            : 0,
        ...(tabId !== undefined ? { tabId } : {}),
      });
    });
  }

  function openArticle(item: ArticleHistoryItem): void {
    void withBusy(async () => {
      await loadArticle(item.articleId);
      await sendMessage("playback/start", {
        articleId: item.articleId,
        startOrdinal: item.status === "completed" ? 0 : item.currentOrdinal,
        // 从历史打开时保留来源标签页，高亮与浮层才能继续联动。
        ...(tabId !== undefined ? { tabId } : {}),
      });
    });
  }

  function openSegment(item: SegmentHistoryItem): void {
    void withBusy(async () => {
      await loadArticle(item.articleId);
      await sendMessage("playback/start", {
        articleId: item.articleId,
        startOrdinal: item.ordinal,
        ...(tabId !== undefined ? { tabId } : {}),
      });
    });
  }

  return (
    <main className="workbench">
      <aside className="workbench__sidebar">
        <div className="workbench__brand">
          <span>读</span>
          <strong>阅读器</strong>
        </div>
        <nav>
          <button className={tab === "reader" ? "active" : ""} onClick={() => setTab("reader")}>
            正文与分句
          </button>
          <button className={tab === "history" ? "active" : ""} onClick={() => setTab("history")}>
            朗读历史
          </button>
          <button className={tab === "settings" ? "active" : ""} onClick={() => setTab("settings")}>
            声音设置
          </button>
        </nav>
        <p>本机合成 · 分句朗读</p>
      </aside>
      <section className="workbench__content">
        <header className="workbench__topbar">
          <div>
            <span className="workbench__eyebrow">阅读工作台</span>
            <h1>{title || "选择一篇正文开始"}</h1>
          </div>
          <button onClick={() => setTab("settings")}>高级设置</button>
        </header>
        {tab === "reader" && (
          <>
            <div className="workbench__actions">
              <button
                className="primary"
                data-testid="workbench-start"
                disabled={busy || !text.trim()}
                onClick={start}
              >
                开始朗读
              </button>
              <button
                data-testid="workbench-save"
                disabled={busy || !text.trim()}
                onClick={() =>
                  void withBusy(async () => {
                    await persist();
                  })
                }
              >
                保存正文
              </button>
              <button
                data-testid="workbench-new"
                onClick={() => {
                  setArticleId("");
                  setTitle("");
                  setText("");
                  setSegments([]);
                  setSourceUrl("");
                  setSourceType("manual");
                  setTabId(undefined);
                }}
              >
                新建正文
              </button>
            </div>
            <div className="workbench__status" data-testid="playback-status">
              <span>
                {progress.status === "paused" && progress.synthesisActive
                  ? "已暂停（后文仍在合成）"
                  : (STATUS_LABELS[progress.status] ?? progress.status)}
              </span>
              <span>
                {progress.totalSegments
                  ? `第 ${progress.currentOrdinal + 1} / ${progress.totalSegments} 句`
                  : "尚未开始"}
              </span>
            </div>
            <ProgressBar
              current={progress.currentOrdinal}
              total={progress.totalSegments}
              synthesisReady={progress.synthesisReadyCount}
              readingCompleted={progress.readingCompleted}
            />
            <PlayerControls status={progress.status} disabled={!progress.articleId} />
            <div className="workbench__reader-grid">
              <section className="workbench__card">
                <ArticleEditor
                  title={title}
                  text={text}
                  onTitleChange={(value) => {
                    setTitle(value);
                    setArticleId("");
                    setSegments([]);
                    setTabId(undefined);
                  }}
                  onTextChange={(value) => {
                    setText(value);
                    setArticleId("");
                    setSegments([]);
                    setTabId(undefined);
                    setSourceType("manual");
                  }}
                />
              </section>
              <section className="workbench__card">
                <SegmentList
                  segments={segments}
                  currentOrdinal={progress.currentOrdinal}
                  onSeek={(ordinal) => {
                    if (!articleId) return;
                    void withBusy(async () => {
                      await sendMessage("playback/start", {
                        articleId,
                        startOrdinal: ordinal,
                        ...(tabId !== undefined ? { tabId } : {}),
                      });
                    });
                  }}
                />
              </section>
            </div>
          </>
        )}
        {tab === "history" && (
          <HistoryPanel
            refreshKey={`${progress.articleId ?? ""}:${progress.currentOrdinal}:${progress.status}`}
            onOpenArticle={openArticle}
            onOpenSegment={openSegment}
          />
        )}
        {tab === "settings" && (
          <div className="workbench__card">
            <OptionsPanel />
          </div>
        )}
        {(error || progress.error) && (
          <p className="error" role="alert">
            {error || progress.error}
          </p>
        )}
      </section>
    </main>
  );
}
