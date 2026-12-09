// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { extractArticle } from "@/core/extraction/extract-article";

describe("网页提取路径", () => {
  it("普通 HTML 仍走 Readability，不受 PDF 路由影响", () => {
    const paragraph =
      "这是一段足够长的网页正文，用来验证 Readability 仍然按原有逻辑提取内容，不会被 PDF 路由截走。";
    document.title = "网页标题";
    document.body.innerHTML = `<article><h1>网页标题</h1><p>${paragraph}</p><p>${paragraph}</p></article>`;

    const article = extractArticle(document);

    expect(article.title).toBe("网页标题");
    expect(article.rawText).toContain("这是一段足够长的网页正文");
    expect(article.extractionMeta).toBeUndefined();
  });
});
