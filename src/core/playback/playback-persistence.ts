import { SerialQueue } from "@/core/queue/serial-queue";
import type { PersistedPlayback } from "@/core/playback/playback-restore";

const ACTIVE_PLAYBACK_KEY = "reader:activePlayback";
const LAST_PLAYBACK_KEY = "lastPlayback";

export interface LastPlayback {
  articleId: string;
  currentOrdinal: number;
  tabId?: number;
}

/**
 * 播放会话的持久化出口。
 * chrome.storage 没有读改写事务，session.set 与 remove 必须经同一队列串行，
 * 否则 stop 的 remove 可能晚于下一次 start 的 set，把新会话删掉。
 */
export class PlaybackPersistence {
  private queue = new SerialQueue();

  async readActive(): Promise<unknown> {
    const stored = await chrome.storage.session.get(ACTIVE_PLAYBACK_KEY);
    return stored[ACTIVE_PLAYBACK_KEY];
  }

  writeActive(active: PersistedPlayback): void {
    void this.queue.run(() => chrome.storage.session.set({ [ACTIVE_PLAYBACK_KEY]: active }));
  }

  clearActive(): void {
    void this.queue.run(() => chrome.storage.session.remove(ACTIVE_PLAYBACK_KEY));
  }

  async whenIdle(): Promise<void> {
    await this.queue.whenIdle();
  }
}

/** 最近一次播放位置，供冷启动没有 session 时续播；与 session 存储分开，SW 回收后仍保留。 */
export async function readLastPlayback(): Promise<LastPlayback | undefined> {
  const result = await chrome.storage.local.get(LAST_PLAYBACK_KEY);
  const last = result[LAST_PLAYBACK_KEY] as LastPlayback | undefined;
  return last?.articleId ? last : undefined;
}

export function writeLastPlayback(last: LastPlayback): void {
  void chrome.storage.local.set({ [LAST_PLAYBACK_KEY]: last }).catch(() => undefined);
}
