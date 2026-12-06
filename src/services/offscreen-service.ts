import { raceWithAbort } from "@/services/playback-gateway";

let creating: Promise<void> | null = null;
let creatingController: AbortController | undefined;
let creatingWaiters = 0;

/** 所有调用方等待同一个创建事务；最后一个等待方停止时才中止创建。 */
async function createOffscreen(signal?: AbortSignal): Promise<void> {
  if (await raceWithAbort(chrome.offscreen.hasDocument(), signal)) return;
  if (await raceWithAbort(chrome.offscreen.hasDocument(), signal)) return;
  await raceWithAbort(
    chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK],
      justification: "在后台播放 GPT-SoVITS 合成的分句音频",
    }),
    signal,
  );
}

export async function ensureOffscreen(signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  if (await raceWithAbort(chrome.offscreen.hasDocument(), signal)) return;
  // 最后一个等待方离开后会中止共享创建；此时 finally 可能还没来得及清空 creating。
  // 新调用方不能附着到已中止的 pending 上，否则会直接收到 AbortError。
  if (creatingController?.signal.aborted) {
    creating = null;
    creatingController = undefined;
  }
  if (!creating) {
    creatingController = new AbortController();
    creating = createOffscreen(creatingController.signal);
  }
  const pending = creating;
  creatingWaiters++;
  // abort 监听与 finally 都会调用 release；必须幂等，否则单个等待方离开会把计数清零，
  // 连带中止仍在等待同一个创建事务的其它调用方。
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    creatingWaiters = Math.max(0, creatingWaiters - 1);
    if (creatingWaiters === 0 && creating === pending) creatingController?.abort();
  };
  signal?.addEventListener("abort", release, { once: true });
  try {
    await raceWithAbort(pending, signal);
  } finally {
    signal?.removeEventListener("abort", release);
    release();
    if (creating === pending && creatingWaiters === 0) {
      // 没有等待方的创建可以立即中止；仍有等待方时保留同一个创建事务。
      await pending.catch(() => undefined);
      if (creating === pending) {
        creating = null;
        creatingController = undefined;
      }
    }
  }
}
