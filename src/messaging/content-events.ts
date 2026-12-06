import type { ReaderHighlightPayload } from "@/core/playback/highlight-target";

/**
 * 内容脚本与扩展页面之间的事件通道。
 * 这些消息不进 MessageMap：它们不经过 background 的 registerMessageHandler，
 * 而是用 chrome.tabs.sendMessage / runtime.onMessage 直接对话。
 */
export const CONTENT_EVENTS = {
  showOverlay: "reader:show-overlay",
  hideOverlay: "reader:hide-overlay",
  visibility: "reader:visibility",
  extract: "reader:extract",
  highlight: "reader:highlight",
  clearHighlight: "reader:clear-highlight",
} as const;

export type ContentEventType = (typeof CONTENT_EVENTS)[keyof typeof CONTENT_EVENTS];

export interface ContentEventPayloads {
  "reader:show-overlay": Record<string, never>;
  "reader:hide-overlay": Record<string, never>;
  "reader:visibility": { visible: boolean };
  "reader:extract": Record<string, never>;
  "reader:highlight": ReaderHighlightPayload;
  "reader:clear-highlight": Record<string, never>;
}

export interface ContentEvent<K extends ContentEventType = ContentEventType> {
  type: K;
  payload: ContentEventPayloads[K];
}

export function isContentEvent(message: unknown): message is ContentEvent {
  if (typeof message !== "object" || message === null) return false;
  const type = (message as { type?: unknown }).type;
  return (
    typeof type === "string" && Object.values(CONTENT_EVENTS).includes(type as ContentEventType)
  );
}
