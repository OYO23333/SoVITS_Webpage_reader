import {
  PROTOCOL_VERSION,
  type ExtensionMessage,
  type MessageMap,
  type MessageResponse,
} from "./protocol";

/** http 页面不是 secure context，crypto.randomUUID 可能不存在。 */
function createRequestId(): string {
  const cryptoApi = globalThis.crypto as Crypto & { randomUUID?: () => string };
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export async function sendMessage<K extends keyof MessageMap>(
  type: K,
  payload: MessageMap[K]["request"],
): Promise<MessageMap[K]["response"]> {
  const message: ExtensionMessage<K> = {
    protocolVersion: PROTOCOL_VERSION,
    type,
    requestId: createRequestId(),
    payload,
  };
  const result = await chrome.runtime.sendMessage<ExtensionMessage<K>, MessageResponse<K>>(message);
  if (!result) throw new Error("扩展后台没有响应，请重新加载扩展。");
  if (!result.ok) throw new Error(result.error);
  return result.data;
}
