import { useEffect, useRef } from "react";
import type { ArticleSegment } from "@/types/article";

export function SegmentList({
  segments,
  currentOrdinal,
  scrollOrdinal,
  onSeek,
}: {
  segments: ArticleSegment[];
  currentOrdinal: number;
  scrollOrdinal?: number;
  onSeek: (ordinal: number) => void;
}) {
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (scrollOrdinal === undefined) return;
    listRef.current
      ?.querySelector(`[data-ordinal="${scrollOrdinal}"]`)
      ?.scrollIntoView({ block: "center" });
  }, [scrollOrdinal, segments]);

  return (
    <div className="reader-segments">
      {segments.length === 0 ? (
        <p>保存正文后会在这里显示分句。</p>
      ) : (
        <ol ref={listRef}>
          {segments.map((segment) => (
            <li
              key={segment.id}
              className={segment.ordinal === currentOrdinal ? "active" : ""}
              data-testid="segment-item"
              data-ordinal={segment.ordinal}
              data-page={segment.sourceLocator?.pageIndex}
            >
              <button type="button" onClick={() => onSeek(segment.ordinal)}>
                <span>{String(segment.ordinal + 1).padStart(2, "0")}</span>
                <span className="reader-segments__text">
                  {segment.sourceLocator?.pageIndex !== undefined && (
                    <span className="reader-segments__page">
                      P{segment.sourceLocator.pageIndex}
                    </span>
                  )}
                  {segment.text}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
