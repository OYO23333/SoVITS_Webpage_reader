import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ExtensionMessage, MessageMap, MessageResponse } from "@/messaging/protocol";

const EXTENSION_ID = "test-extension-id";
const EXTENSION_BASE = `chrome-extension://${EXTENSION_ID}/`;

type Listener = (
  message: ExtensionMessage,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: MessageResponse<keyof MessageMap>) => void,
) => boolean | undefined;

let listener: Listener;

function stubChrome(): void {
  vi.stubGlobal("chrome", {
    runtime: {
      id: EXTENSION_ID,
      getURL: (path: string) => `${EXTENSION_BASE}${path}`,
      onMessage: { addListener: (next: Listener) => (listener = next) },
    },
  });
}

function dispatch<K extends keyof MessageMap>(
  type: K,
  payload: unknown,
  sender: Partial<chrome.runtime.MessageSender>,
): Promise<unknown> {
  const message = { protocolVersion: 1, type, requestId: "req-1", payload } as ExtensionMessage;
  return new Promise((resolve) => {
    const handled = listener(
      message,
      { id: EXTENSION_ID, ...sender } as chrome.runtime.MessageSender,
      resolve as (response: MessageResponse<keyof MessageMap>) => void,
    );
    if (!handled) resolve("ignored");
  });
}

async function loadHandler(handlers: Partial<Record<keyof MessageMap, ReturnType<typeof vi.fn>>>) {
  vi.resetModules();
  stubChrome();
  const { registerMessageHandler } = await import("@/messaging/handlers/register");
  registerMessageHandler(handlers as never);
}

describe("消息注册处理器", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    stubChrome();
  });

  it("按消息 type 分发给已注册处理器", async () => {
    const playbackGet = vi.fn().mockResolvedValue({ status: "idle" });
    const settingsUpdate = vi.fn().mockResolvedValue({ theme: "dark" });
    await loadHandler({ "playback/get": playbackGet, "settings/update": settingsUpdate });

    await expect(
      dispatch("playback/get", undefined, { url: `${EXTENSION_BASE}popup.html` }),
    ).resolves.toEqual({
      ok: true,
      data: { status: "idle" },
    });
    await expect(
      dispatch("settings/update", { theme: "dark" }, { url: `${EXTENSION_BASE}options.html` }),
    ).resolves.toEqual({ ok: true, data: { theme: "dark" } });
    expect(playbackGet).toHaveBeenCalledWith(undefined);
    expect(settingsUpdate).toHaveBeenCalledWith({ theme: "dark" });
  });

  it("载荷校验失败时返回用户可见错误且不调用处理器", async () => {
    const handler = vi.fn();
    await loadHandler({ "settings/update": handler });

    await expect(
      dispatch(
        "settings/update",
        { playbackRate: "fast" },
        { url: `${EXTENSION_BASE}options.html` },
      ),
    ).resolves.toEqual({ ok: false, error: "消息载荷格式无效" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("config/save 仅允许扩展页面发送", async () => {
    const { isSenderAllowed } = await import("@/messaging/sender-policy");
    const page = {
      id: EXTENSION_ID,
      url: `${EXTENSION_BASE}options.html`,
    } as chrome.runtime.MessageSender;
    const content = {
      id: EXTENSION_ID,
      url: "https://example.com/",
      tab: { id: 7 } as chrome.tabs.Tab,
    } as chrome.runtime.MessageSender;
    expect(isSenderAllowed("config/save", page)).toBe(true);
    expect(isSenderAllowed("config/save", content)).toBe(false);
  });

  it("offscreen/event 仅允许扩展上下文发送", async () => {
    const { isSenderAllowed } = await import("@/messaging/sender-policy");
    const context = { id: EXTENSION_ID } as chrome.runtime.MessageSender;
    const content = {
      id: EXTENSION_ID,
      url: "https://example.com/",
      tab: { id: 7 } as chrome.tabs.Tab,
    } as chrome.runtime.MessageSender;
    expect(isSenderAllowed("offscreen/event", context)).toBe(true);
    expect(isSenderAllowed("offscreen/event", content)).toBe(false);
  });

  it("playback/get 允许内容脚本发送", async () => {
    const { isSenderAllowed } = await import("@/messaging/sender-policy");
    const content = {
      id: EXTENSION_ID,
      url: "https://example.com/",
      tab: { id: 7 } as chrome.tabs.Tab,
    } as chrome.runtime.MessageSender;
    expect(isSenderAllowed("playback/get", content)).toBe(true);
  });

  it("非法来源会被静默拒绝，不调用 sendResponse", async () => {
    const handler = vi.fn().mockResolvedValue({ status: "idle" });
    await loadHandler({ "playback/get": handler });
    const sendResponse = vi.fn();
    const handled = listener(
      { protocolVersion: 1, type: "playback/get", requestId: "req-1", payload: undefined },
      { id: "other-extension", url: `${EXTENSION_BASE}popup.html` } as chrome.runtime.MessageSender,
      sendResponse,
    );

    expect(handled).toBeUndefined();
    expect(sendResponse).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });
});
