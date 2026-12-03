import type { ArticleSegment } from "@/types/article";

export function SegmentList({
  segments,
  currentOrdinal,
  onSeek,
}: {
  segments: ArticleSegment[];
  currentOrdinal: number;
  onSeek: (ordinal: number) => void;
}) {
  return (
    <div className="reader-segments">
      {segments.length === 0 ? (
        <p>保存正文后会在这里显示分句。</p>
      ) : (
        <ol>
          {segments.map((segment) => (
            <li
              key={segment.id}
              className={segment.ordinal === currentOrdinal ? "active" : ""}
              data-testid="segment-item"
              data-ordinal={segment.ordinal}
            >
              <button type="button" onClick={() => onSeek(segment.ordinal)}>
                <span>{String(segment.ordinal + 1).padStart(2, "0")}</span>
                {segment.text}
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
