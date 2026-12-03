import { Readability } from "@mozilla/readability";
import type { ExtractedArticle } from "@/types/article";
import { normalizeText } from "@/core/segmentation/normalize";

const REMOVED_TAGS = "script,style,noscript,nav,footer,aside,form,iframe,svg,canvas";
const CONTENT_BLOCKS = "p,h1,h2,h3,h4,li,blockquote,pre,td,th,figcaption";

export function extractArticle(document: Document): ExtractedArticle {
  const clone = document.cloneNode(true) as Document;
  clone.querySelectorAll(REMOVED_TAGS).forEach((node) => node.remove());
  clone.querySelectorAll('[data-gpt-sovits-overlay="true"]').forEach((node) => node.remove());
  clone.querySelectorAll("*").forEach((node) => {
    if (
      node instanceof HTMLElement &&
      (node.hidden ||
        node.getAttribute("aria-hidden") === "true" ||
        node.style.display === "none" ||
        node.style.visibility === "hidden")
    ) {
      node.remove();
    }
  });
  const parsed = new Readability(clone, { charThreshold: 100 }).parse();
  const container = document.createElement("div");
  container.innerHTML = parsed?.content ?? clone.body?.innerHTML ?? "";
  container.querySelectorAll(REMOVED_TAGS).forEach((node) => node.remove());
  const paragraphs = Array.from(container.querySelectorAll(CONTENT_BLOCKS))
    .filter((node) => {
      // 排除同时包含在列表/引用等容器内产生的重复文本；标题允许位于正文容器内。
      if (/^H[1-6]$/.test(node.tagName)) return true;
      return !node.parentElement?.closest("p,li,blockquote,pre,td,th,figcaption");
    })
    .map((node) => normalizeText(node.textContent ?? ""))
    .filter(Boolean);
  const rawText = normalizeText(
    paragraphs.length ? paragraphs.join("\n\n") : (container.textContent ?? ""),
  );
  if (!rawText) throw new Error("没有提取到正文，请在页面选择文字或手动粘贴。");
  return {
    title: parsed?.title || document.title || "未命名文章",
    ...(parsed?.byline ? { author: parsed.byline } : {}),
    ...(document.location?.href ? { sourceUrl: document.location.href } : {}),
    ...(document.documentElement.lang ? { language: document.documentElement.lang } : {}),
    rawText,
    paragraphs: paragraphs.length ? paragraphs : [rawText],
  };
}
