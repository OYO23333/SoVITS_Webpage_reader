import { beforeEach, describe, expect, it, vi } from "vitest";

const EXTENSION_ID = "test-extension-id";
const EXTENSION_BASE = `chrome-extension://${EXTENSION_ID}/`;

type Listener = (
  message: { protocolVersion?: number; type?: string; payload?: unknown },
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: unknown) => void,
) => boolean | undefined;

let listener: Listener;

class FakeAudio {
  preload = "";
  currentTime = 0;
  playbackRate = 1;
  volume = 1;
  error: MediaError | null = null;
  private attributes = new Map<string, string>();

  addEventListener(): void {}
  pause(): void {}
  load(): void {}
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
}

async function loadPlayer(): Promise<void> {
  vi.resetModules();
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("chrome", {
    runtime: {
      id: EXTENSION_ID,
      getURL: (path: string) => `${EXTENSION_BASE}${path}`,
      onMessage: { addListener: (next: Listener) => (listener = next) },
      sendMessage: vi.fn().mockResolvedValue(undefined),
    },
  });
  await import("@/entrypoints/offscreen/audio-player");
}

function dispatch(
  payload: unknown,
  sender: Partial<chrome.runtime.MessageSender> = {},
): Promise<unknown> {
  return new Promise((resolve) => {
    const handled = listener(
      { protocolVersion: 1, type: "offscreen/control", payload },
      { id: EXTENSION_ID, ...sender } as chrome.runtime.MessageSender,
      resolve,
    );
    if (!handled) resolve("ignored");
  });
}

describe("AudioPlayer 旁路消息监听器", () => {
  beforeEach(() => vi.unstubAllGlobals());

  it("拒绝不合法的 offscreen/control 载荷", async () => {
    await loadPlayer();

    await expect(dispatch({ action: "skip" })).resolves.toEqual({
      loaded: false,
      sessionId: "",
      ordinal: -1,
      offsetMs: 0,
    });
  });

  it("允许来自扩展上下文的有效控制请求", async () => {
    await loadPlayer();

    await expect(dispatch({ action: "stop" })).resolves.toEqual({
      loaded: false,
      sessionId: "",
      ordinal: -1,
      offsetMs: 0,
    });
  });
});
