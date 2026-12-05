import { describe, expect, it } from "vitest";
import type { ArticleSegment } from "@/types/article";
import { DEFAULT_SETTINGS } from "@/types/settings";
import { buildHighlightPayload } from "@/core/playback/highlight-target";

function segment(
  ordinal: number,
  text: string,
  charStart: number,
  charEnd: number,
): ArticleSegment {
  return {
    id: `s${ordinal}`,
    articleId: "a",
    ordinal,
    text,
    normalizedText: text,
    textHash: `h${ordinal}`,
    charStart,
    charEnd,
    createdAt: 1,
    sourceLocator: { textQuote: { prefix: `前${ordinal}`, exact: text, suffix: `后${ordinal}` } },
  };
}

describe("高亮定位载荷", () => {
  const segments = [
    segment(0, "好的。", 0, 10),
    segment(1, "继续。", 10, 20),
    segment(2, "好的。", 20, 30),
  ];

  it("重复句记录出现序号，并提供全文位置比例", () => {
    const payload = buildHighlightPayload(segments, segments[2]!, DEFAULT_SETTINGS);
    expect(payload).toMatchObject({
      text: "好的。",
      occurrenceIndex: 1,
      charRatio: 20 / 30,
      scroll: true,
    });
    expect(payload?.textQuote).toEqual({ prefix: "前2", exact: "好的。", suffix: "后2" });
  });

  it("空文本不生成定位", () => {
    const empty = { ...segments[0]!, text: "" };
    expect(buildHighlightPayload(segments, empty, DEFAULT_SETTINGS)).toBeUndefined();
  });
});
