import { describe, expect, it } from "vitest";
import type { ArticleSegment } from "@/types/article";
import {
  buildPersistedPlayback,
  buildRestoredPlayback,
  isResumablePlayback,
} from "@/core/playback/playback-restore";

function segment(
  ordinal: number,
  charStart = ordinal * 10,
  charEnd = charStart + 10,
): ArticleSegment {
  return {
    id: `s${ordinal}`,
    articleId: "a",
    ordinal,
    text: `第${ordinal}句。`,
    normalizedText: `第${ordinal}句。`,
    textHash: `h${ordinal}`,
    charStart,
    charEnd,
    createdAt: 1,
  };
}

describe("播放恢复状态", () => {
  it("只接受可恢复状态和完整标识", () => {
    expect(
      isResumablePlayback({
        sessionId: "s",
        articleId: "a",
        currentOrdinal: 0,
        status: "paused",
      }),
    ).toBe(true);
    expect(
      isResumablePlayback({
        sessionId: "s",
        articleId: "a",
        currentOrdinal: 0,
        status: "stopped",
      }),
    ).toBe(false);
    expect(isResumablePlayback({ sessionId: "", articleId: "a" })).toBe(false);
  });

  it("恢复时夹取越界序号和非法偏移", () => {
    const restored = buildRestoredPlayback(
      {
        sessionId: "s",
        articleId: "a",
        currentOrdinal: 99,
        status: "paused",
        segmentOffsetMs: -5,
        cacheKey: "cache",
      },
      [segment(0), segment(1), segment(2)],
      "标题",
    );
    expect(restored.ordinal).toBe(2);
    expect(restored.segmentOffsetMs).toBe(0);
    expect(restored.activeOrdinal).toBe(2);
    expect(restored.activeCacheKey).toBe("cache");
    expect(restored.activeVoicePresetId).toBe("");
    expect(restored.activeSpeedFactor).toBe(1);
  });

  it("只持久化 loading/playing/paused", () => {
    const base = {
      sessionId: "s",
      articleId: "a",
      ordinal: 3,
      segmentOffsetMs: 1200,
      activeCacheKey: "cache",
      activeVoicePresetId: "p",
      activeSpeedFactor: 1.25,
    } as const;
    expect(buildPersistedPlayback({ ...base, status: "stopped" })).toBeUndefined();
    expect(buildPersistedPlayback({ ...base, status: "playing" })).toMatchObject({
      currentOrdinal: 3,
      segmentOffsetMs: 1200,
      cacheKey: "cache",
      voicePresetId: "p",
      speedFactor: 1.25,
    });
  });
});
