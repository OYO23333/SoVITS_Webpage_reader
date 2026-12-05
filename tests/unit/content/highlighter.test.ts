// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { locateAndHighlight } from "@/entrypoints/content/highlighter";

let highlights: Map<string, { range: Range }>;

beforeEach(() => {
  document.body.innerHTML = "";
  highlights = new Map();
  vi.stubGlobal("CSS", { highlights });
  vi.stubGlobal(
    "Highlight",
    class {
      constructor(public range: Range) {}
    },
  );
});

function currentRange(): Range {
  const value = highlights.get("reader-current");
  if (!value) throw new Error("没有当前句高亮");
  return value.range;
}

describe("当前句高亮定位", () => {
  it("相同文本依据上下文命中后出现的句子", () => {
    document.body.innerHTML = "<p>开场。好的。中段。</p><p>继续。好的。结尾。</p>";
    const secondParagraph = document.querySelectorAll("p")[1]!;
    const result = locateAndHighlight("好的。", false, {
      textQuote: { prefix: "继续。", exact: "好的。", suffix: "结尾。" },
      occurrenceIndex: 1,
    });
    expect(result).toBe(true);
    expect(currentRange().startContainer).toBe(secondParagraph.firstChild);
  });

  it("命中重复句后滚动到当前句所在元素", () => {
    document.body.innerHTML = "<p>开场。好的。中段。</p><p>继续。好的。结尾。</p>";
    const secondParagraph = document.querySelectorAll("p")[1]!;
    const scrollIntoView = vi.fn();
    secondParagraph.scrollIntoView = scrollIntoView;
    const result = locateAndHighlight("好的。", true, {
      textQuote: { prefix: "继续。", exact: "好的。", suffix: "结尾。" },
      occurrenceIndex: 1,
    });
    expect(result).toBe(true);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
  });

  it("缺少上下文时仍可按相同句子的序号定位", () => {
    document.body.innerHTML = "<p>好的。</p><p>好的。</p><p>好的。</p>";
    const result = locateAndHighlight("好的。", false, { occurrenceIndex: 2 });
    expect(result).toBe(true);
    expect(currentRange().startContainer).toBe(document.querySelectorAll("p")[2]!.firstChild);
  });
});
