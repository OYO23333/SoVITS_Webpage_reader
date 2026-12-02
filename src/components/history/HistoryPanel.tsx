import { useEffect, useState } from "react";
import { sendMessage } from "@/messaging/client";
import { STATUS_LABELS } from "@/components/player/PlaybackStatus";
import { isHistoryEnabled } from "@/core/history/history-policy";
import { toUserMessage } from "@/utils/error-messages";
import type { ArticleHistoryItem, SegmentHistoryItem } from "@/types/history";

interface Props {
  refreshKey: string;
  onOpenArticle: (item: ArticleHistoryItem) => void;
  onOpenSegment: (item: SegmentHistoryItem) => void;
}

type Tab = "article" | "segment";

export function HistoryPanel({ refreshKey, onOpenArticle, onOpenSegment }: Props) {
  const [tab, setTab] = useState<Tab>("article");
  const [limit, setLimit] = useState<number | undefined>(undefined);
  const [articles, setArticles] = useState<ArticleHistoryItem[]>([]);
  const [segments, setSegments] = useState<SegmentHistoryItem[]>([]);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const handleStorageChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ): void => {
      if (areaName === "local" && changes.settings) setRefresh((value) => value + 1);
    };
    chrome.storage.onChanged.addListener(handleStorageChange);
    return () => chrome.storage.onChanged.removeListener(handleStorageChange);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const settings = await sendMessage("settings/get", undefined);
        if (cancelled) return;
        setLimit(settings.historyLimit);
        if (!isHistoryEnabled(settings.historyLimit)) {
          setArticles([]);
          setSegments([]);
          setError("");
          return;
        }
        const [articleItems, segmentItems] = await Promise.all([
          sendMessage("history/articles", { limit: settings.historyLimit }),
          sendMessage("history/segments", { limit: settings.historyLimit }),
        ]);
        if (cancelled) return;
        setArticles(articleItems);
        setSegments(segmentItems);
        setError("");
      } catch (cause) {
        if (!cancelled) setError(toUserMessage(cause));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshKey, refresh]);

  if (limit === undefined || !isHistoryEnabled(limit)) return null;

  async function clearSegments(): Promise<void> {
    try {
      await sendMessage("history/segments/clear", undefined);
      setSegments([]);
      setRefresh((value) => value + 1);
    } catch (cause) {
      setError(toUserMessage(cause));
    }
  }

  return (
    <section className="history">
      <div className="history-head">
        <h2>朗读历史</h2>
        <div className="history-tabs">
          <button
            type="button"
            className={tab === "article" ? "active" : ""}
            onClick={() => setTab("article")}
          >
            文章 {articles.length}
          </button>
          <button
            type="button"
            className={tab === "segment" ? "active" : ""}
            onClick={() => setTab("segment")}
          >
            片段 {segments.length}
          </button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {tab === "article" &&
        (articles.length === 0 ? (
          <p className="hint">还没有朗读记录。</p>
        ) : (
          <div className="history-list">
            {articles.map((item) => (
              <button
                type="button"
                className="history-item"
                key={item.articleId}
                onClick={() => onOpenArticle(item)}
              >
                <span className="history-title">{item.title}</span>
                <span className="history-meta">
                  {STATUS_LABELS[item.status] ?? item.status} · 第{" "}
                  {Math.min(item.currentOrdinal + 1, item.totalSegments)} / {item.totalSegments} 句
                  · {new Date(item.lastReadAt).toLocaleString()}
                </span>
              </button>
            ))}
          </div>
        ))}
      {tab === "segment" && (
        <>
          {segments.length > 0 && (
            <button type="button" className="history-clear" onClick={() => void clearSegments()}>
              清空音频历史
            </button>
          )}
          {segments.length === 0 ? (
            <p className="hint">还没有音频片段记录。</p>
          ) : (
            <div className="history-list">
              {segments.map((item) => (
                <button
                  type="button"
                  className="history-item"
                  key={item.id}
                  onClick={() => onOpenSegment(item)}
                >
                  <span className="history-title">
                    {item.articleTitle} · 第 {item.ordinal + 1} 句
                  </span>
                  <span className="history-text">{item.text}</span>
                  <span className="history-meta">
                    {item.voiceId ? `角色 ${item.voiceId} · ` : ""}
                    语速 {item.speedFactor ?? 1} · {new Date(item.playedAt).toLocaleString()} ·{" "}
                    {item.hasAudio ? "缓存可用" : "缓存已清理，点击后重新合成"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
