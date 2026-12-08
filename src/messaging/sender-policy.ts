import type { MessageMap } from "./protocol";
import type { SenderKind } from "./validate";

/** 扩展页面（popup / workbench / options / offscreen）的 URL 前缀。 */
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

/** 本扩展注入网页的内容脚本：带 tab，且来源 URL 不是扩展页面。 */
function isContentScript(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && sender.tab !== undefined && !isExtensionPage(sender);
}

/**
 * 单一身份标签，用于日志与诊断。
 * 优先级：扩展页面 > 扩展上下文 > 内容脚本；扩展页面同时也是扩展上下文，
 * 策略判定不走这个标签，而由 isSenderAllowed 按谓词逐项匹配。
 */
export function classifySender(sender: chrome.runtime.MessageSender): SenderKind | null {
  if (sender.id !== chrome.runtime.id) return null;
  if (isExtensionPage(sender)) return "extension-page";
  if (isExtensionContext(sender)) return "extension-context";
  if (isContentScript(sender)) return "content-script";
  return null;
}

function matchesSenderKind(kind: SenderKind, sender: chrome.runtime.MessageSender): boolean {
  switch (kind) {
    case "extension-page":
      return isExtensionPage(sender);
    case "extension-context":
      // isExtensionContext 本身包含扩展页面；这里沿用它的语义，只排除内容脚本。
      return isExtensionContext(sender);
    case "content-script":
      return isContentScript(sender);
  }
}

/** 消息类型 → 允许的发送方类别。 */
export const SENDER_POLICY: { [K in keyof MessageMap]: readonly SenderKind[] } = {
  "article/create": ["extension-page", "content-script"],
  "article/get": ["extension-page", "content-script"],
  "article/last": ["extension-page", "content-script"],
  "workbench/open": ["extension-page", "content-script"],
  "playback/start": ["extension-page", "content-script"],
  "playback/control": ["extension-page", "content-script"],
  "playback/get": ["extension-page", "content-script"],
  "config/save": ["extension-page"],
  "config/get": ["extension-page", "content-script"],
  "config/test": ["extension-page"],
  "config/voices": ["extension-page"],
  "cache/clear": ["extension-page"],
  "cache/usage": ["extension-page", "content-script"],
  "settings/get": ["extension-page", "content-script"],
  "settings/update": ["extension-page"],
  "history/articles": ["extension-page", "content-script"],
  "history/segments": ["extension-page", "content-script"],
  "offscreen/play": ["extension-context"],
  "offscreen/control": ["extension-context"],
  "offscreen/voice-test": ["extension-context"],
  "offscreen/event": ["extension-context"],
};

/** 发送方是否满足该消息类型允许的来源类别之一。 */
export function isSenderAllowed<K extends keyof MessageMap>(
  type: K,
  sender: chrome.runtime.MessageSender,
): boolean {
  if (sender.id !== chrome.runtime.id) return false;
  return SENDER_POLICY[type].some((kind) => matchesSenderKind(kind, sender));
}
