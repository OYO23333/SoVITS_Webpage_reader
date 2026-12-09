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
import { extractPdfArticle, isPdfBinary } from "@/core/extraction/extract-article";
import { findOrdinalForPage } from "@/core/extraction/pdf/page-navigation";
import { AppError } from "@/utils/errors";
import { toUserMessage } from "@/utils/error-messages";
import type { ArticleSegment, PageOffset, SourceType } from "@/types/article";
import type { ArticleHistoryItem, SegmentHistoryItem } from "@/types/history";
import "./workbench.css";

/** 超过这个大小直接拒绝：解析会占用大量内存，且没有可用的进度回显。 */
const MAX_PDF_BYTES = 50 * 1024 * 1024;

export default function App() {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [articleId, setArticleId] = useState("");
  const initialTabId = Number(new URLSearchParams(location.search).get("tabId"));
  const [tabId, setTabId] = useState<number | undefined>(
    Number.isInteger(initialTabId) && initialTabId > 0 ? initialTabId : undefined,
  );
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceType, setSourceType] = useState<SourceType>("manual");
  const [segments, setSegments] = useState<ArticleSegment[]>([]);
  const [pageOffsets, setPageOffsets] = useState<PageOffset[]>([]);
  const [pageInput, setPageInput] = useState("");
  const [selectedOrdinal, setSelectedOrdinal] = useState<number | undefined>(undefined);
  const [scrollOrdinal, setScrollOrdinal] = useState<number | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [busyHint, setBusyHint] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  const pdfInputRef = useRef<HTMLInputElement>(null);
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
    setPageOffsets(saved.article.pageOffsets ?? []);
    setSelectedOrdinal(undefined);
    setScrollOrdinal(undefined);
    setPageInput("");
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

  async function withBusy(task: () => Promise<void>, hint = "正在处理，请稍候…"): Promise<void> {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setBusyHint(hint);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (cause) {
      setError(toUserMessage(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
      setBusyHint("");
    }
  }

  async function persist(): Promise<string> {
    if (!text.trim()) throw new Error("请先粘贴或提取正文");
    const result = await sendMessage("article/create", {
      title: title.trim() || "网页正文",
      text,
      sourceType,
      ...(sourceUrl ? { sourceUrl } : {}),
      ...(pageOffsets.length > 0 ? { pageOffsets } : {}),
    });
    setArticleId(result.articleId);
    await loadArticle(result.articleId);
    return result.articleId;
  }

  async function importPdf(file: File): Promise<void> {
    if (file.size > MAX_PDF_BYTES) {
      throw new AppError("PDF_TOO_LARGE", `PDF 大小为 ${(file.size / 1024 / 1024).toFixed(1)} MB`);
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!isPdfBinary(bytes, file.name)) {
      throw new AppError("PDF_NOT_PDF", `文件 ${file.name} 不是 PDF`);
    }
    const extracted = await extractPdfArticle(bytes, { fileName: file.name });
    if (extracted.extractionMeta.emptyTextLayer === true) {
      // 扫描件没有文本层：保留当前文章不动，只提示用户，不保存空文章。
      setNotice("这个 PDF 没有文本层，可能是扫描件；暂不支持 OCR。");
      return;
    }
    const created = await sendMessage("article/create", {
      title: extracted.title,
      text: extracted.rawText,
      sourceType: "pdf",
      ...(extracted.pageOffsets ? { pageOffsets: extracted.pageOffsets } : {}),
      extractionMeta: extracted.extractionMeta,
    });
    await loadArticle(created.articleId);
    setNotice(`已导入《${extracted.title}》，可以开始朗读了。`);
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

  function jumpToPage(): void {
    const pageNumber = Number(pageInput);
    const ordinal = findOrdinalForPage(segments, pageOffsets, pageNumber);
    if (ordinal === undefined) {
      setError(`第 ${pageInput || "?"} 页没有可朗读的分句，请输入 1–${pageOffsets.length}。`);
      return;
    }
    setError("");
    setScrollOrdinal(ordinal);
    // 正在播放时沿用播放起点，暂停/未播放时只移动本地高亮，不启动音频。
    // 必须确认播放会话属于当前文章：导入新文章后，旧文章仍在播放时不能把播放切过去。
    if (
      articleId &&
      progress.articleId === articleId &&
      (progress.status === "playing" || progress.status === "loading")
    ) {
      void withBusy(async () => {
        await sendMessage("playback/start", {
          articleId,
          startOrdinal: ordinal,
          ...(tabId !== undefined ? { tabId } : {}),
        });
      });
    } else if (
      articleId &&
      progress.articleId === articleId &&
      progress.status === "paused"
    ) {
      setSelectedOrdinal(undefined);
      void sendMessage("playback/control", { action: "jump", ordinal }).catch((cause) =>
        setError(toUserMessage(cause)),
      );
    } else {
      setSelectedOrdinal(ordinal);
    }
  }

  // 播放中由进度驱动高亮；暂停或未播放时，允许“跳到第 N 页”只移动本地高亮。
  const playbackActive =
    articleId !== "" &&
    progress.articleId === articleId &&
    (progress.status === "playing" || progress.status === "loading");
  const displayOrdinal = playbackActive
    ? progress.currentOrdinal
    : (selectedOrdinal ??
      (progress.articleId === articleId && articleId ? progress.currentOrdinal : 0));
  const displayPage = segments.find((segment) => segment.ordinal === displayOrdinal)?.sourceLocator
    ?.pageIndex;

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
                data-testid="workbench-import-pdf"
                disabled={busy}
                onClick={() => pdfInputRef.current?.click()}
              >
                导入 PDF
              </button>
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf,.pdf"
                data-testid="workbench-pdf-input"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  // 清空 value，允许连续导入同一个文件。
                  event.target.value = "";
                  if (!file) return;
                  void withBusy(() => importPdf(file), "正在解析 PDF，文件较大时可能需要几十秒…");
                }}
              />
              <button
                data-testid="workbench-new"
                onClick={() => {
                  setArticleId("");
                  setTitle("");
                  setText("");
                  setSegments([]);
                  setPageOffsets([]);
                  setSelectedOrdinal(undefined);
                  setScrollOrdinal(undefined);
                  setSourceUrl("");
                  setSourceType("manual");
                  setTabId(undefined);
                }}
              >
                新建正文
              </button>
            </div>
            {busyHint && (
              <p className="workbench__busy" data-testid="workbench-busy" role="status">
                {busyHint}
              </p>
            )}
            {notice && (
              <p className="workbench__notice" data-testid="workbench-notice" role="status">
                {notice}
              </p>
            )}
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
              {sourceType === "pdf" && displayPage !== undefined && pageOffsets.length > 0 && (
                <span data-testid="pdf-page-progress">
                  第 {displayPage} / {pageOffsets.length} 页
                </span>
              )}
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
                    setPageOffsets([]);
                    setSelectedOrdinal(undefined);
                    setScrollOrdinal(undefined);
                    setTabId(undefined);
                  }}
                  onTextChange={(value) => {
                    setText(value);
                    setArticleId("");
                    setSegments([]);
                    setPageOffsets([]);
                    setSelectedOrdinal(undefined);
                    setScrollOrdinal(undefined);
                    setTabId(undefined);
                    setSourceType("manual");
                  }}
                />
              </section>
              <section className="workbench__card">
                {sourceType === "pdf" && pageOffsets.length > 0 && (
                  <div className="workbench__page-nav">
                    <label htmlFor="pdf-page-input">跳到第</label>
                    <input
                      id="pdf-page-input"
                      data-testid="pdf-page-input"
                      type="number"
                      min={1}
                      max={pageOffsets.length}
                      value={pageInput}
                      onChange={(event) => setPageInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") jumpToPage();
                      }}
                    />
                    <span>页 / 共 {pageOffsets.length} 页</span>
                    <button
                      type="button"
                      data-testid="pdf-page-jump"
                      disabled={!articleId}
                      onClick={jumpToPage}
                    >
                      跳转
                    </button>
                  </div>
                )}
                <SegmentList
                  segments={segments}
                  currentOrdinal={displayOrdinal}
                  {...(scrollOrdinal === undefined ? {} : { scrollOrdinal })}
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
