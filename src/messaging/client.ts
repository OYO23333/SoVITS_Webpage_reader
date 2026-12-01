import {
  PROTOCOL_VERSION,
  type ExtensionMessage,
  type MessageMap,
  type MessageResponse,
} from "./protocol";

export async function sendMessage<K extends keyof MessageMap>(
  type: K,
  payload: MessageMap[K]["request"],
): Promise<MessageMap[K]["response"]> {
  const message: ExtensionMessage<K> = {
    protocolVersion: PROTOCOL_VERSION,
    type,
    requestId: crypto.randomUUID(),
    payload,
  };
  const result = await chrome.runtime.sendMessage<ExtensionMessage<K>, MessageResponse<K>>(message);
  if (!result) throw new Error("扩展后台没有响应，请重新加载扩展。");
  if (!result.ok) throw new Error(result.error);
  return result.data;
}
