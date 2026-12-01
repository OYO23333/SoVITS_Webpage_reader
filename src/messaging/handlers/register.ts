import type { ExtensionMessage, MessageMap, MessageResponse } from "../protocol";
import { toUserMessage } from "@/utils/error-messages";
import { logger } from "@/utils/logger";

type HandlerMap = {
  [K in keyof MessageMap]: (
    payload: MessageMap[K]["request"],
  ) => Promise<MessageMap[K]["response"]>;
};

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
      if (sender.id !== chrome.runtime.id || !message) return;
      if (message.protocolVersion !== 1 || typeof message.type !== "string") return;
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
