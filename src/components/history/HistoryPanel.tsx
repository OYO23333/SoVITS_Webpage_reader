import { useEffect, useState } from "react";
import { sendMessage } from "@/messaging/client";
import { toUserMessage } from "@/utils/error-messages";
import { STATUS_LABELS } from "@/components/player/PlaybackStatus";
import type { ArticleHistoryItem, SegmentHistoryItem } from "@/types/history";
import { isHistoryEnabled } from "@/core/history/history-policy";

export function HistoryPanel({
  onOpenArticle,
  onOpenSegment,
  refreshKey = "",
}: {
  onOpenArticle: (item: ArticleHistoryItem) => void;
  onOpenSegment: (item: SegmentHistoryItem) => void;
  refreshKey?: string;
}) {
  const [articles, setArticles] = useState<ArticleHistoryItem[]>([]);
  const [segments, setSegments] = useState<SegmentHistoryItem[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const settings = await sendMessage("settings/get", undefined);
        if (cancelled) return;
        setEnabled(isHistoryEnabled(settings.historyLimit));
        if (!isHistoryEnabled(settings.historyLimit)) return;
        const [articleItems, segmentItems] = await Promise.all([
          sendMessage("history/articles", { limit: settings.historyLimit }),
          sendMessage("history/segments", { limit: settings.historyLimit }),
        ]);
        if (!cancelled) {
          setArticles(articleItems);
          setSegments(segmentItems);
        }
      } catch (cause) {
        if (!cancelled) setError(toUserMessage(cause));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  if (!enabled) return <p className="reader-empty">历史记录已关闭。</p>;
  if (error) return <p className="reader-error">{error}</p>;
  return (
    <div className="reader-history">
      <section>
        <h2>最近文章</h2>
        {articles.length === 0 ? (
          <p className="reader-empty">还没有文章历史。</p>
        ) : (
          articles.map((item) => (
            <button key={item.articleId} type="button" onClick={() => onOpenArticle(item)}>
              <strong>{item.title}</strong>
              <span>
                {STATUS_LABELS[item.status] ?? item.status} · {item.currentOrdinal + 1} /{" "}
                {item.totalSegments} 句
              </span>
            </button>
          ))
        )}
      </section>
      <section>
        <h2>最近句子</h2>
        {segments.length === 0 ? (
          <p className="reader-empty">还没有句子历史。</p>
        ) : (
          segments.map((item) => (
            <button key={item.id} type="button" onClick={() => onOpenSegment(item)}>
              <strong>{item.articleTitle}</strong>
              <span>
                第 {item.ordinal + 1} 句 · {item.text}
              </span>
              <small>{item.hasAudio ? "缓存可用" : "缓存已清理，将重新合成"}</small>
            </button>
          ))
        )}
      </section>
    </div>
  );
}
