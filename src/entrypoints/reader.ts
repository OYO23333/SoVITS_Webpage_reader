import { extractArticle } from "@/core/extraction/extract-article";
import { CONTENT_EVENTS } from "@/messaging/content-events";
import { extractCurrentSelection } from "./content/selection";
import { clearHighlight, locateAndHighlight } from "./content/highlighter";

const READY_FLAG = "__gptSovitsReaderReady__";

// 普通名称 + defineUnlistedScript：按需注入，不加入 manifest.content_scripts。
export default defineUnlistedScript(() => {
  const scope = globalThis as typeof globalThis & { [READY_FLAG]?: boolean };
  // 重复点击“提取当前网页”时会再次注入脚本，避免监听器累积。
  if (scope[READY_FLAG]) return;
  scope[READY_FLAG] = true;
  const overlayReady = import("../components/floating/overlay");
  void overlayReady
    .then(({ mountReaderOverlay }) => {
      mountReaderOverlay();
    })
    .catch((error) => {
      console.error("[Reader] 悬浮控件加载失败", error);
    });

  chrome.runtime.onMessage.addListener(
    (message: { type?: string; payload?: unknown }, _sender, sendResponse) => {
      if (
        message.type === CONTENT_EVENTS.showOverlay ||
        message.type === CONTENT_EVENTS.hideOverlay
      ) {
        void overlayReady
          .then(({ showReaderOverlay, hideReaderOverlay }) => {
            if (message.type === CONTENT_EVENTS.showOverlay) showReaderOverlay();
            else hideReaderOverlay();
            sendResponse({ ok: true });
          })
          .catch((error) => {
            sendResponse({ ok: false, error: String(error) });
          });
        return true;
      }
      if (message.type === CONTENT_EVENTS.extract) {
        try {
          const selection = extractCurrentSelection();
          if (selection.trim()) {
            sendResponse({
              ok: true,
              data: {
                title: "选中文字",
                text: selection,
                sourceType: "selection",
                sourceUrl: location.href,
              },
            });
          } else {
            const article = extractArticle(document);
            sendResponse({
              ok: true,
              data: {
                title: article.title,
                text: article.rawText,
                sourceType: "page",
                sourceUrl: article.sourceUrl ?? location.href,
                ...(article.author ? { author: article.author } : {}),
                ...(article.language ? { language: article.language } : {}),
              },
            });
          }
        } catch (error) {
          sendResponse({
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          });
        }
        return;
      }

      if (message.type === CONTENT_EVENTS.highlight) {
        const payload = message.payload as
          | {
              text?: unknown;
              scroll?: unknown;
              textQuote?: unknown;
              occurrenceIndex?: unknown;
              charRatio?: unknown;
            }
          | undefined;
        if (typeof payload?.text !== "string") {
          sendResponse({ ok: false, error: "高亮文本无效" });
          return;
        }
        const locator = {
          ...(payload.textQuote && typeof payload.textQuote === "object"
            ? { textQuote: payload.textQuote as import("@/types/article").TextQuote }
            : {}),
          ...(typeof payload.occurrenceIndex === "number"
            ? { occurrenceIndex: payload.occurrenceIndex }
            : {}),
          ...(typeof payload.charRatio === "number" ? { charRatio: payload.charRatio } : {}),
        };
        sendResponse({
          ok: locateAndHighlight(payload.text, payload.scroll !== false, locator),
        });
        return;
      }

      if (message.type === CONTENT_EVENTS.clearHighlight) {
        clearHighlight();
        sendResponse({ ok: true });
      }
    },
  );
});
