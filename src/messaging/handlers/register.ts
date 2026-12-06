import type { ExtensionMessage, MessageMap, MessageResponse } from "../protocol";
import { PROTOCOL_VERSION } from "../protocol";
import { toUserMessage } from "@/utils/error-messages";
import { logger } from "@/utils/logger";

type HandlerMap = {
  [K in keyof MessageMap]: (
    payload: MessageMap[K]["request"],
  ) => Promise<MessageMap[K]["response"]>;
};

/** 扩展页面（popup / options / workbench / offscreen / SW）的 URL 前缀。 */
export function isExtensionPage(sender: chrome.runtime.MessageSender): boolean {
  const base = chrome.runtime.getURL("");
  return typeof sender.url === "string" && sender.url.startsWith(base);
}

/**
 * 扩展自身上下文（Service Worker / Offscreen / 扩展页面）发出的消息。
 * Service Worker 发出的消息可能没有 url，因此以“无 tab”作为扩展上下文的判据；
 * 内容脚本与网页 iframe 一定带 tab，会被排除。
 */
export function isExtensionContext(sender: chrome.runtime.MessageSender): boolean {
  if (sender.id !== chrome.runtime.id) return false;
  if (sender.tab !== undefined) return false;
  return sender.url === undefined || isExtensionPage(sender);
}

/**
 * 只接受扩展自身页面，或由本扩展注入的内容脚本（带 sender.tab）。
 * sender.id 只能证明“同一扩展”，不能区分内容脚本与扩展页面；
 * 需要严格来源的处理器（如 Offscreen 播放）应改用 isExtensionContext。
 */
function isTrustedSender(sender: chrome.runtime.MessageSender): boolean {
  if (sender.id !== chrome.runtime.id) return false;
  return isExtensionPage(sender) || sender.tab !== undefined;
}

/**
 * 只注册当前上下文真正负责的消息。
 * Offscreen 的 offscreen/play、offscreen/control 只能由 Offscreen 自己监听，
 * 后台不能再注册同名 handler，否则会抢走发给 Offscreen 的消息。
 */
export function registerMessageHandler(handlers: Partial<HandlerMap>): void {
  chrome.runtime.onMessage.addListener(
    (
      message: ExtensionMessage,
      sender,
      sendResponse: (response: MessageResponse<keyof MessageMap>) => void,
    ) => {
      if (!isTrustedSender(sender) || !message) return;
      if (message.protocolVersion !== PROTOCOL_VERSION || typeof message.type !== "string") return;
      if (!Object.hasOwn(handlers, message.type)) return;
      const handler = (handlers as HandlerMap)[message.type];
      if (typeof handler !== "function") return;
      if (
        message.payload !== undefined &&
        (typeof message.payload !== "object" || message.payload === null)
      ) {
        sendResponse({ ok: false, error: "消息载荷格式无效" });
        return true;
      }

      const handle = async () => {
        try {
          const data = await handler(message.payload as never);
          sendResponse({ ok: true, data });
        } catch (error) {
          // 技术摘要进日志，用户看到的是可操作的提示。
          logger.error(`消息处理失败（${message.type}）`, error);
          sendResponse({ ok: false, error: toUserMessage(error) });
        }
      };
      void handle();
      return true;
    },
  );
}
