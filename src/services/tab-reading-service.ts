import { CONTENT_EVENTS } from "@/messaging/content-events";

export interface TabArticle {
  title: string;
  text: string;
  sourceType: "page" | "selection";
  sourceUrl?: string;
  author?: string;
  language?: string;
}

interface ExtractionResponse {
  ok: boolean;
  data?: TabArticle;
  error?: string;
}

/** activeTab 由用户点击扩展入口触发；工作台不会绕过网页权限读取其它标签页。 */
export async function extractActiveTab(): Promise<{ article: TabArticle; tabId: number }> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("找不到当前标签页");
  const tabId = tab.id;
  await chrome.scripting.executeScript({ target: { tabId }, files: ["reader.js"] });
  const response = await chrome.tabs.sendMessage<unknown, ExtractionResponse>(tabId, {
    type: CONTENT_EVENTS.extract,
  });
  if (!response?.ok || !response.data) throw new Error(response?.error ?? "未能提取正文");
  return { article: response.data, tabId };
}
