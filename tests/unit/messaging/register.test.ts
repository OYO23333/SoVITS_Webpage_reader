import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ExtensionMessage, MessageResponse } from "@/messaging/protocol";

const EXTENSION_ID = "test-extension-id";
const EXTENSION_BASE = `chrome-extension://${EXTENSION_ID}/`;

type Listener = (
  message: ExtensionMessage,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: MessageResponse<"playback/get">) => void,
) => boolean | undefined;

let listener: Listener;

function stubChrome(): void {
  vi.stubGlobal("chrome", {
    runtime: {
      id: EXTENSION_ID,
      getURL: (path: string) => `${EXTENSION_BASE}${path}`,
      onMessage: {
        addListener: (next: Listener) => {
          listener = next;
        },
      },
    },
  });
}

function dispatch(sender: Partial<chrome.runtime.MessageSender>): Promise<unknown> {
  const message: ExtensionMessage = {
    protocolVersion: 1,
    type: "playback/get",
    requestId: "req-1",
    payload: undefined,
  };
  return new Promise((resolve) => {
    const handled = listener(
      message,
      { id: EXTENSION_ID, ...sender } as chrome.runtime.MessageSender,
      resolve as (response: MessageResponse<"playback/get">) => void,
    );
    if (!handled) resolve("ignored");
  });
}

async function loadHandler() {
  vi.resetModules();
  stubChrome();
  const { registerMessageHandler, isExtensionContext, isExtensionPage } =
    await import("@/messaging/handlers/register");
  const handler = vi.fn(() =>
    Promise.resolve({
      sessionId: "",
      articleId: "",
      articleTitle: "",
      currentText: "",
      currentOrdinal: 0,
      totalSegments: 0,
      synthesisReadyCount: 0,
      synthesisTotal: 0,
      synthesisActive: false,
      segmentOffsetMs: 0,
      status: "idle" as const,
    }),
  );
  registerMessageHandler({ "playback/get": handler });
  return { handler, isExtensionContext, isExtensionPage };
}

describe("消息来源校验", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("接受扩展页面与内容脚本，拒绝其它扩展 id", async () => {
    const { handler } = await loadHandler();

    await dispatch({ url: `${EXTENSION_BASE}popup.html` });
    await dispatch({ url: "https://example.com/", tab: { id: 7 } as chrome.tabs.Tab });
    expect(handler).toHaveBeenCalledTimes(2);

    const rejected = await dispatch({ id: "other-extension", url: `${EXTENSION_BASE}popup.html` });
    expect(rejected).toBe("ignored");
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it("拒绝既非扩展页面、也没有 tab 的来源", async () => {
    const { handler } = await loadHandler();
    const rejected = await dispatch({ url: "https://evil.example/script.js" });
    expect(rejected).toBe("ignored");
    expect(handler).not.toHaveBeenCalled();
  });

  it("Offscreen 使用的 isExtensionContext 排除内容脚本", async () => {
    const { isExtensionContext, isExtensionPage } = await loadHandler();
    const contentScript = {
      id: EXTENSION_ID,
      url: "https://example.com/",
      tab: { id: 7 } as chrome.tabs.Tab,
    } as chrome.runtime.MessageSender;
    const offscreen = {
      id: EXTENSION_ID,
      url: `${EXTENSION_BASE}offscreen.html`,
    } as chrome.runtime.MessageSender;
    const serviceWorker = { id: EXTENSION_ID } as chrome.runtime.MessageSender;

    expect(isExtensionPage(contentScript)).toBe(false);
    expect(isExtensionContext(contentScript)).toBe(false);
    expect(isExtensionContext(offscreen)).toBe(true);
    expect(isExtensionContext(serviceWorker)).toBe(true);
  });
});
