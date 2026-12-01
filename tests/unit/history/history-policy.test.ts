import { describe, expect, it } from "vitest";
import {
  clampHistoryLimit,
  DEFAULT_HISTORY_LIMIT,
  isHistoryEnabled,
  makeSegmentHistoryId,
  MAX_HISTORY_LIMIT,
  summarizeHistoryText,
} from "@/core/history/history-policy";

describe("朗读历史策略", () => {
  it("条数限制夹在 0–50", () => {
    expect(clampHistoryLimit(0)).toBe(0);
    expect(clampHistoryLimit(-1)).toBe(0);
    expect(clampHistoryLimit(13.6)).toBe(14);
    expect(clampHistoryLimit(999)).toBe(MAX_HISTORY_LIMIT);
    expect(clampHistoryLimit(Number.NaN)).toBe(DEFAULT_HISTORY_LIMIT);
  });

  it("0 条表示关闭", () => {
    expect(isHistoryEnabled(0)).toBe(false);
    expect(isHistoryEnabled(1)).toBe(true);
  });

  it("同一句同一份音频生成稳定 id", () => {
    expect(makeSegmentHistoryId("article", 3, "cache")).toBe("article:3:cache");
  });

  it("历史文本压缩空白并截断", () => {
    expect(summarizeHistoryText("  第一句 \n 第二句  ")).toBe("第一句 第二句");
    expect(summarizeHistoryText("x".repeat(200), 10)).toBe(`${"x".repeat(10)}…`);
  });
});
