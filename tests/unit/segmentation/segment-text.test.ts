import { describe, expect, it } from "vitest";
import { normalizeText } from "@/core/segmentation/normalize";
import { splitLongSegment } from "@/core/segmentation/split-long-segment";
import { splitText } from "@/core/segmentation/segment-text";
import { stableStringify } from "@/core/segmentation/fingerprint";

describe("文本分句", () => {
  it("清洗空白和不可见字符", () => {
    expect(normalizeText("  你好​，世界！！  \n")).toBe("你好，世界！");
  });

  it("按中英文句号分段", () => {
    expect(
      splitText("这是第一句。这是第二句。This is another sentence.", { minLength: 1 }),
    ).toHaveLength(3);
  });

  it("拆分超长片段且不产生空段", () => {
    const parts = splitLongSegment("甲".repeat(20) + "，" + "乙".repeat(20) + "。", 18);
    expect(parts.every((part) => part.length > 0 && part.length <= 18)).toBe(true);
  });

  it("分隔符落在长度上限位置时仍不超过上限", () => {
    const parts = splitLongSegment("甲".repeat(18) + "，" + "乙".repeat(10), 18);
    expect(parts.every((part) => part.length > 0 && part.length <= 18)).toBe(true);
  });

  it("合并短句时保留原文切片与字符偏移", () => {
    const text = "这是第一句。This is the second sentence.";
    const drafts = splitText(text, { minLength: 12 });
    expect(drafts).toHaveLength(1);
    const draft = drafts[0]!;
    expect(text.slice(draft.charStart, draft.charEnd)).toBe(draft.text);
  });

  it("每个分段的字符范围都能还原原文", () => {
    const text = "第一段的第一句。第一段的第二句。\n\n第二段的一句话。";
    const drafts = splitText(text, { minLength: 1 });
    for (const draft of drafts) {
      expect(text.slice(draft.charStart, draft.charEnd)).toBe(draft.text);
    }
  });

  it("保持对象键顺序不影响指纹输入", () => {
    expect(stableStringify({ b: 1, a: 2 })).toBe(stableStringify({ a: 2, b: 1 }));
  });
});
