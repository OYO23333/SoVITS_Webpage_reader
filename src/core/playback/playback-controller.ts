import type { ArticleSegment } from "@/types/article";
import type { PlaybackProgress, PlaybackStatus } from "@/types/playback";
import { getArticle, getSegments, touchArticle } from "@/storage/repositories/article-repository";
import { getActiveConfiguration } from "@/storage/repositories/preset-repository";
import { getPlaybackState, updatePlaybackState } from "@/storage/repositories/progress-repository";
import { releaseSessionCacheKeys, synthesizeSegment } from "@/services/synthesis-service";
import { ensureOffscreen } from "@/services/offscreen-service";
import { getSettings } from "@/services/settings-service";
import type { AppSettings } from "@/types/settings";
import { announcePlayback } from "@/messaging/events";
import { SerialScheduler } from "@/core/queue/synthesis-scheduler";
import { SessionRegistry } from "@/core/queue/cancellation";
import { clearAudioCache, hasCachedAudio } from "@/core/cache/audio-cache";
import {
  isHistoryEnabled,
  makeSegmentHistoryId,
  summarizeHistoryText,
} from "@/core/history/history-policy";
import { recordSegmentHistory } from "@/storage/repositories/history-repository";
import { toUserMessage } from "@/utils/error-messages";
import { logger } from "@/utils/logger";

const ACTIVE_PLAYBACK_KEY = "reader:activePlayback";
const OFFSET_PERSIST_INTERVAL_MS = 5_000;
const RESUMABLE_STATUSES: PlaybackStatus[] = ["loading", "playing", "paused"];

interface PersistedPlayback {
  sessionId: string;
  articleId: string;
  currentOrdinal: number;
  status: PlaybackStatus;
  tabId?: number;
  segmentOffsetMs?: number;
  /** 恢复 paused/playing 后是否必须先确认 Offscreen 仍有当前音频。 */
  needsOffscreenSync?: boolean;
  /** 当前句的缓存键；冷启动接管后据此补记朗读历史。 */
  cacheKey?: string;
  voicePresetId?: string;
  voiceId?: string;
  speedFactor?: number;
}

export class PlaybackController {
  private sessions = new SessionRegistry();
  private scheduler = new SerialScheduler();
  private segments: ArticleSegment[] = [];
  private articleId = "";
  private articleTitle = "";
  private ordinal = 0;
  private status: PlaybackStatus = "idle";
  private error: string | undefined;
  private segmentOffsetMs = 0;
  private sessionId: string | undefined;
  private tabId: number | undefined;

  private prefetchKey: string | undefined;
  private restorePromise: Promise<void> | undefined;
  private lastPersistedOffsetAt = 0;

  private activeCacheKey: string | undefined;
  private activeOrdinal = -1;
  private activeVoicePresetId = "";
  private activeVoiceId: string | undefined;
  private activeSpeedFactor = 1;
  private persistenceQueue: Promise<void> = Promise.resolve();
  private startQueue: Promise<void> = Promise.resolve();
  private startSequence = 0;
  /** 冷启动恢复 loading 后防止同一会话并发跑两条 run 循环。 */
  private runningSessionId: string | undefined;
  /** 停止已失效的旧播放，只在新 Offscreen 请求尚未发出时执行。 */
  private playRequestSequence = 0;
  /** 只用于压掉同一句连续 timeupdate 的重复写入；离开该句后允许重新记录。 */
  private lastRecorded: { ordinal: number; cacheKey: string } | undefined;

  get snapshot(): PlaybackProgress {
    const currentText = this.segments[this.ordinal]?.text;
    return {
      ...(this.sessionId ? { sessionId: this.sessionId } : {}),
      ...(this.articleId ? { articleId: this.articleId } : {}),
      ...(this.articleTitle ? { articleTitle: this.articleTitle } : {}),
      ...(currentText ? { currentText } : {}),
      currentOrdinal: this.ordinal,
      totalSegments: this.segments.length,
      segmentOffsetMs: this.segmentOffsetMs,
      status: this.status,
      ...(this.error ? { error: this.error } : {}),
    };
  }

  /**
   * Service Worker 被回收后，Offscreen 里的音频仍可能继续播放。
   * 收到任何播放消息前先尝试从 chrome.storage.session 恢复会话。
   */
  async ensureRestored(): Promise<void> {
    if (!this.restorePromise) this.restorePromise = this.restoreFromStorage();
    await this.restorePromise;
  }

  private async restoreFromStorage(): Promise<void> {
    if (this.sessionId) return;
    try {
      const stored = await chrome.storage.session.get(ACTIVE_PLAYBACK_KEY);
      const active = stored[ACTIVE_PLAYBACK_KEY] as PersistedPlayback | undefined;
      if (active?.sessionId && active.articleId && RESUMABLE_STATUSES.includes(active.status)) {
        const segments = await getSegments(active.articleId);
        if (segments.length && !this.sessionId) {
          const article = await getArticle(active.articleId);
          this.sessions.adopt(active.sessionId);
          this.sessionId = active.sessionId;
          this.articleId = active.articleId;
          this.articleTitle = article?.title ?? "";
          this.segments = segments;
          this.ordinal = Math.max(0, Math.min(active.currentOrdinal, segments.length - 1));
          this.status = active.status;
          this.tabId = active.tabId;
          this.error = undefined;
          this.segmentOffsetMs = active.segmentOffsetMs ?? 0;
          this.prefetchKey = undefined;
          this.runningSessionId = undefined;
          this.activeCacheKey = active.cacheKey;
          this.activeOrdinal = active.cacheKey ? this.ordinal : -1;
          this.activeVoicePresetId = active.voicePresetId ?? "";
          this.activeVoiceId = active.voiceId;
          this.activeSpeedFactor = active.speedFactor ?? 1;
          void touchArticle(active.articleId).catch((error) =>
            logger.error("刷新文章打开时间失败", error),
          );
          this.publish();
          if (active.status === "loading") {
            const restored = this.sessions.continue(active.sessionId);
            if (restored) void this.run(restored.id, restored.signal);
          }
          return;
        }
      }
      await this.restoreLastState();
    } catch (error) {
      logger.error("恢复播放会话失败", error);
    }
  }

  private persistActive(): void {
    if (!this.sessionId || !this.articleId) return;
    if (!RESUMABLE_STATUSES.includes(this.status)) return;
    const active: PersistedPlayback = {
      sessionId: this.sessionId,
      articleId: this.articleId,
      currentOrdinal: this.ordinal,
      status: this.status,
      segmentOffsetMs: this.segmentOffsetMs,
      ...(this.tabId !== undefined ? { tabId: this.tabId } : {}),
      ...(this.activeCacheKey ? { cacheKey: this.activeCacheKey } : {}),
      ...(this.activeVoicePresetId ? { voicePresetId: this.activeVoicePresetId } : {}),
      ...(this.activeVoiceId ? { voiceId: this.activeVoiceId } : {}),
      speedFactor: this.activeSpeedFactor,
    };
    void this.enqueuePersistence(() =>
      chrome.storage.session.set({ [ACTIVE_PLAYBACK_KEY]: active }),
    );
  }

  private clearPersisted(): void {
    void this.enqueuePersistence(() => chrome.storage.session.remove(ACTIVE_PLAYBACK_KEY));
  }

  /** storage 写入没有完成顺序保证，按会话变更顺序串行执行，禁止旧 set 越过新 remove。 */
  private enqueuePersistence(operation: () => Promise<void>): Promise<void> {
    this.persistenceQueue = this.persistenceQueue.then(operation, operation).catch(() => undefined);
    return this.persistenceQueue;
  }

  /** SW 冷启动后没有任何持久化会话时，用最近一次文章状态作为续播入口。 */
  private async restoreLastState(): Promise<void> {
    const result = await chrome.storage.local.get("lastPlayback");
    const last = result.lastPlayback as
      { articleId: string; currentOrdinal: number; tabId?: number } | undefined;
    if (!last?.articleId) return;
    const state = await getPlaybackState(last.articleId);
    if (!state || state.completed) return;
    const [segments, article] = await Promise.all([
      getSegments(last.articleId),
      getArticle(last.articleId),
    ]);
    if (!segments.length) return;
    this.articleId = last.articleId;
    this.articleTitle = article?.title ?? "";
    this.segments = segments;
    this.ordinal = Math.max(0, Math.min(state.currentOrdinal, segments.length - 1));
    this.segmentOffsetMs = state.segmentOffsetMs;
    this.status = "ready";
    this.tabId = last.tabId;
    this.publish();
  }

  private rememberLast(): void {
    if (!this.articleId) return;
    void chrome.storage.local
      .set({
        lastPlayback: {
          articleId: this.articleId,
          currentOrdinal: this.ordinal,
          ...(this.tabId !== undefined ? { tabId: this.tabId } : {}),
        },
      })
      .catch(() => undefined);
  }

  async start(articleId: string, startOrdinal = 0, tabId?: number): Promise<PlaybackProgress> {
    const sequence = ++this.startSequence;
    const result = this.startQueue.then(() => {
      if (sequence !== this.startSequence) return this.snapshot;
      return this.startExclusive(articleId, startOrdinal, tabId, sequence);
    });
    this.startQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  /** Offscreen 初始化会跨多个 await；启动事务串行执行，避免共享字段被另一个会话覆盖。 */
  private async startExclusive(
    articleId: string,
    startOrdinal: number,
    tabId: number | undefined,
    sequence: number,
  ): Promise<PlaybackProgress> {
    await this.ensureRestored();
    if (sequence !== this.startSequence) return this.snapshot;
    const [article, segments] = await Promise.all([getArticle(articleId), getSegments(articleId)]);
    if (!article) throw new Error("文章不存在");
    if (!segments.length) throw new Error("文章没有可朗读分段");

    await ensureOffscreen();
    if (sequence !== this.startSequence) return this.snapshot;
    releaseSessionCacheKeys(this.sessionId);
    await this.sendOffscreen({ action: "stop" });
    if (sequence !== this.startSequence) return this.snapshot;

    const previousTabId = this.tabId;
    const session = this.sessions.start();
    this.sessionId = session.id;
    this.tabId = tabId;
    if (previousTabId !== undefined && previousTabId !== tabId) this.clearHighlight(previousTabId);
    this.articleId = articleId;
    this.articleTitle = article.title;
    this.prefetchKey = undefined;
    this.segments = segments;
    this.ordinal = Math.max(0, Math.min(startOrdinal, segments.length - 1));
    this.error = undefined;
    this.segmentOffsetMs = 0;
    this.lastPersistedOffsetAt = 0;
    this.activeCacheKey = undefined;
    this.activeOrdinal = -1;
    this.activeVoicePresetId = "";
    this.activeVoiceId = undefined;
    this.activeSpeedFactor = 1;
    this.lastRecorded = undefined;
    void touchArticle(articleId).catch((error) => logger.error("刷新文章打开时间失败", error));
    await updatePlaybackState(articleId, {
      sessionId: session.id,
      currentOrdinal: this.ordinal,
      segmentOffsetMs: 0,
      status: "loading",
      completed: false,
      historyHidden: false,
    });
    if (sequence !== this.startSequence) {
      this.sessions.stop();
      return this.snapshot;
    }
    this.persistActive();
    void this.run(session.id, session.signal);
    const snapshot = this.publish();
    await this.persistenceQueue;
    return snapshot;
  }

  private async run(sessionId: string, signal: AbortSignal): Promise<void> {
    if (this.runningSessionId === sessionId) return;
    const session = this.sessions.continue(sessionId);
    if (!session) return;
    this.runningSessionId = sessionId;
    try {
      while (this.sessions.isCurrent(sessionId) && this.ordinal < this.segments.length) {
        const ordinal = this.ordinal;
        const segment = this.segments[ordinal];
        const articleId = this.articleId;
        if (!segment) return;
        this.status = "loading";
        this.error = undefined;
        this.publish();
        try {
          // 权重切换与合成未来也在同一 SerialScheduler 事务内。
          const result = await this.scheduler.enqueue(async () => {
            const { provider, preset } = await getActiveConfiguration();
            if (!this.sessions.isCurrent(sessionId))
              throw new DOMException("操作已取消", "AbortError");
            this.activeVoicePresetId = preset.id;
            this.activeVoiceId = preset.voiceId;
            this.activeSpeedFactor = preset.inferenceParams.speedFactor ?? 1;
            return synthesizeSegment(
              segment.normalizedText,
              signal,
              { providerId: provider.id, voicePresetId: preset.id },
              { articleId, segmentId: segment.id, playbackSessionId: sessionId },
            );
          });
          if (!this.sessions.isCurrent(sessionId) || this.ordinal !== ordinal) return;
          this.activeCacheKey = result.cacheKey;
          this.activeOrdinal = ordinal;
          const settings = await getSettings();
          if (!this.isCurrentSegment(sessionId, ordinal, signal)) return;
          const playSequence = ++this.playRequestSequence;
          await this.sendPlay({
            cacheKey: result.cacheKey,
            sessionId,
            ordinal,
            playbackRate: settings.playbackRate,
            volume: settings.volume,
            autoPlay: !this.isPaused(),
          });
          if (
            !this.isCurrentSegment(sessionId, ordinal, signal) ||
            playSequence !== this.playRequestSequence
          ) {
            // 若播放消息已排队而此后收到停止，撤销本条；新播放自带更新序号，不受影响。
            if (playSequence === this.playRequestSequence && !this.sessionId) {
              void this.sendOffscreen({ action: "stop" });
            }
            return;
          }
          this.status = this.isPaused() ? "paused" : "playing";
          this.publish();
          if (this.sessions.isCurrent(sessionId)) {
            await updatePlaybackState(articleId, {
              currentOrdinal: ordinal,
              currentSegmentId: segment.id,
              status: this.status,
            });
          }
          this.updateHighlight(segment, settings);
          void this.prefetch(sessionId, signal, ordinal, settings.prefetchCount);
          return; // ended 事件推进到下一句，避免 ended 前启动两个音频。
        } catch (error) {
          if (!this.sessions.isCurrent(sessionId) || signal.aborted) return;
          this.error = toUserMessage(error);
          this.status = "error";
          this.clearPersisted();
          this.clearHighlight();
          await updatePlaybackState(articleId, {
            currentOrdinal: ordinal,
            status: "error",
          });
          this.publish();
          return;
        }
      }
      if (this.sessions.isCurrent(sessionId)) await this.markCompleted();
    } finally {
      if (this.runningSessionId === sessionId) this.runningSessionId = undefined;
    }
  }

  private async markCompleted(): Promise<void> {
    this.status = "completed";
    this.ordinal = Math.max(0, this.segments.length - 1);
    this.segmentOffsetMs = 0;
    this.clearPersisted();
    this.clearHighlight();
    if (this.articleId) {
      await updatePlaybackState(this.articleId, {
        status: "completed",
        completed: true,
        currentOrdinal: this.ordinal,
        segmentOffsetMs: 0,
      });
    }
    this.publish();
  }

  /** timeupdate 才算真正开始朗读；预取和入队不写历史。 */
  private recordPlayback(ordinal: number, cacheKey: string): void {
    if (this.lastRecorded?.ordinal === ordinal && this.lastRecorded.cacheKey === cacheKey) return;

    const segment = this.segments[ordinal];
    const articleId = this.articleId;
    if (!segment || !articleId) return;
    this.lastRecorded = { ordinal, cacheKey };

    const articleTitle = this.articleTitle;
    const voicePresetId = this.activeVoicePresetId;
    const voiceId = this.activeVoiceId;
    const speedFactor = this.activeSpeedFactor;
    void (async () => {
      const settings = await getSettings();
      if (!isHistoryEnabled(settings.historyLimit)) return;
      await recordSegmentHistory(
        {
          id: makeSegmentHistoryId(articleId, ordinal, cacheKey),
          articleId,
          articleTitle,
          segmentId: segment.id,
          ordinal,
          text: summarizeHistoryText(segment.text),
          cacheKey,
          voicePresetId,
          ...(voiceId ? { voiceId } : {}),
          speedFactor,
          playedAt: Date.now(),
        },
        settings.historyLimit,
      );
    })().catch((error) => logger.error("记录朗读历史失败", error));
  }

  private async prefetch(
    sessionId: string,
    signal: AbortSignal,
    currentOrdinal: number,
    count: number,
  ): Promise<void> {
    if (this.prefetchKey === `${sessionId}:${currentOrdinal}`) return;
    this.prefetchKey = `${sessionId}:${currentOrdinal}`;
    const { provider, preset } = await getActiveConfiguration();
    const ids = { providerId: provider.id, voicePresetId: preset.id };
    const articleId = this.articleId;
    for (
      let index = currentOrdinal + 1;
      index <= Math.min(currentOrdinal + count, this.segments.length - 1);
      index++
    ) {
      const segment = this.segments[index];
      if (!segment || !this.sessions.isCurrent(sessionId)) return;
      try {
        await this.scheduler.enqueue(() =>
          synthesizeSegment(segment.normalizedText, signal, ids, {
            articleId,
            segmentId: segment.id,
            playbackSessionId: sessionId,
          }),
        );
      } catch {
        // 预取失败保留到用户播放到该句时显示；不能打断当前句。
      }
    }
  }

  async handleOffscreenEvent(request: {
    event: "ended" | "error" | "timeupdate";
    sessionId: string;
    ordinal: number;
    offsetMs?: number;
    error?: string;
  }): Promise<void> {
    await this.ensureRestored();
    if (!this.sessions.isCurrent(request.sessionId)) return;

    if (request.event === "timeupdate") {
      // 冷启动时持久化的序号可能落后于 Offscreen 实际播放的句子。
      if (request.ordinal < this.ordinal) return;
      if (request.ordinal > this.ordinal) {
        this.ordinal = request.ordinal;
        this.activeOrdinal = request.ordinal;
        if (!this.segments[request.ordinal]) this.activeCacheKey = undefined;
      }
      this.segmentOffsetMs = request.offsetMs ?? 0;
      this.persistActive();
      if (request.ordinal === this.activeOrdinal && this.activeCacheKey) {
        this.recordPlayback(request.ordinal, this.activeCacheKey);
      }
      if (this.articleId && Date.now() - this.lastPersistedOffsetAt >= OFFSET_PERSIST_INTERVAL_MS) {
        this.lastPersistedOffsetAt = Date.now();
        await updatePlaybackState(this.articleId, {
          segmentOffsetMs: this.segmentOffsetMs,
          currentOrdinal: this.ordinal,
        });
      }
      return;
    }

    // 冷启动后持久化序号可能落后于 Offscreen 实际播放的句子；旧序号事件直接丢弃。
    if (request.ordinal < this.ordinal) return;
    if (request.ordinal > this.ordinal) this.ordinal = request.ordinal;

    if (request.event === "error") {
      this.status = "error";
      this.error = request.error ?? "音频播放失败";
      this.clearPersisted();
      this.clearHighlight();
      if (this.articleId) {
        await updatePlaybackState(this.articleId, {
          currentOrdinal: this.ordinal,
          status: "error",
        });
      }
      this.publish();
      return;
    }

    const lastOrdinal = this.segments.length - 1;
    if (request.ordinal >= lastOrdinal) {
      await this.markCompleted();
      return;
    }

    const next = this.sessions.continue(request.sessionId);
    if (!next) return;
    this.ordinal = request.ordinal + 1;
    this.segmentOffsetMs = 0;
    this.status = "loading";
    this.publish();
    void this.run(request.sessionId, next.signal);
  }

  async control(
    action: "pause" | "resume" | "stop" | "next" | "previous" | "seek",
    ordinal?: number,
  ): Promise<void> {
    if (action === "stop") this.startSequence++;
    await this.ensureRestored();

    if (action === "pause") {
      if (this.status !== "playing" && this.status !== "loading") return;
      this.status = "paused";
      await this.sendOffscreen({ action: "pause" });
    } else if (action === "resume") {
      if (this.status === "paused") {
        await this.resumePaused();
        return;
      } else if (
        this.articleId &&
        (this.status === "stopped" ||
          this.status === "completed" ||
          this.status === "idle" ||
          this.status === "ready" ||
          this.status === "error")
      ) {
        const target = this.status === "completed" ? 0 : this.ordinal;
        await this.start(this.articleId, target, this.tabId);
        return;
      } else {
        return;
      }
    } else if (action === "stop") {
      this.playRequestSequence++;
      releaseSessionCacheKeys(this.sessionId);
      this.sessions.stop();
      this.status = "stopped";
      this.sessionId = undefined;
      this.segmentOffsetMs = 0;
      this.clearPersisted();
      this.clearHighlight();
      await this.sendOffscreen({ action: "stop" });
      if (this.articleId) {
        await updatePlaybackState(this.articleId, {
          status: "stopped",
          currentOrdinal: this.ordinal,
          segmentOffsetMs: 0,
        });
      }
      this.publish();
      return;
    } else {
      if (!this.articleId || !this.segments.length) return;
      const lastOrdinal = this.segments.length - 1;
      if (action === "next" && this.ordinal >= lastOrdinal) return;
      if (action === "previous" && this.ordinal <= 0) return;
      const target =
        action === "next"
          ? this.ordinal + 1
          : action === "previous"
            ? this.ordinal - 1
            : Math.max(0, Math.min(ordinal ?? this.ordinal, lastOrdinal));
      await this.start(this.articleId, target, this.tabId);
      return;
    }

    if (this.articleId) {
      await updatePlaybackState(this.articleId, {
        status: this.status,
        currentOrdinal: this.ordinal,
      });
    }
    this.publish();
  }

  private async sendOffscreen(payload: {
    action: "pause" | "resume" | "stop";
    playbackRate?: number;
    volume?: number;
    sessionId?: string;
    ordinal?: number;
  }): Promise<
    | {
        loaded: boolean;
        sessionId: string;
        ordinal: number;
        offsetMs: number;
      }
    | undefined
  > {
    try {
      return await chrome.runtime.sendMessage({
        protocolVersion: 1,
        type: "offscreen/control",
        requestId: crypto.randomUUID(),
        payload,
      });
    } catch {
      // Offscreen 可能尚未创建，或在停止后已经关闭；控制指令允许丢失。
      return undefined;
    }
  }

  private async sendPlay(payload: {
    cacheKey: string;
    sessionId: string;
    ordinal: number;
    playbackRate: number;
    volume: number;
    autoPlay: boolean;
    offsetMs?: number;
  }): Promise<{ applied: boolean; sessionId: string; ordinal: number } | undefined> {
    return chrome.runtime.sendMessage({
      protocolVersion: 1,
      type: "offscreen/play",
      requestId: crypto.randomUUID(),
      payload,
    });
  }

  private isCurrentSegment(sessionId: string, ordinal: number, signal: AbortSignal): boolean {
    return (
      this.sessions.isCurrent(sessionId) &&
      this.sessionId === sessionId &&
      this.ordinal === ordinal &&
      !signal.aborted
    );
  }

  private async resumePaused(): Promise<void> {
    const sessionId = this.sessionId;
    const ordinal = this.ordinal;
    const session = this.sessions.continue(sessionId ?? "");
    const segment = this.segments[ordinal];
    if (!sessionId || !session || !segment) return;
    const offsetMs = this.segmentOffsetMs;
    const settings = await getSettings();
    if (!this.isCurrentSegment(sessionId, ordinal, session.signal)) return;

    const current = await this.sendOffscreen({
      action: "resume",
      sessionId,
      ordinal,
    });
    if (
      current?.loaded &&
      current.sessionId === sessionId &&
      current.ordinal === ordinal &&
      this.sessions.isCurrent(sessionId)
    ) {
      this.segmentOffsetMs = current.offsetMs;
      this.status = "playing";
      await updatePlaybackState(this.articleId, { status: "playing", segmentOffsetMs: offsetMs });
      this.publish();
      return;
    }

    // Offscreen 已被回收或音频不是当前会话：重新创建文档并恢复当前句。
    await ensureOffscreen();
    if (!this.isCurrentSegment(sessionId, ordinal, session.signal)) return;
    if (
      this.activeCacheKey &&
      this.activeOrdinal === ordinal &&
      (await hasCachedAudio(this.activeCacheKey))
    ) {
      const playSequence = ++this.playRequestSequence;
      const result = await this.sendPlay({
        cacheKey: this.activeCacheKey,
        sessionId,
        ordinal,
        playbackRate: settings.playbackRate,
        volume: settings.volume,
        autoPlay: true,
        offsetMs,
      });
      if (
        result?.applied &&
        result.sessionId === sessionId &&
        result.ordinal === ordinal &&
        playSequence === this.playRequestSequence &&
        this.isCurrentSegment(sessionId, ordinal, session.signal)
      ) {
        this.status = "playing";
        await updatePlaybackState(this.articleId, {
          currentOrdinal: ordinal,
          currentSegmentId: segment.id,
          segmentOffsetMs: offsetMs,
          status: "playing",
        });
        this.publish();
        this.updateHighlight(segment, settings);
        void this.prefetch(sessionId, session.signal, ordinal, settings.prefetchCount);
      }
      return;
    }
    this.segmentOffsetMs = offsetMs;
    await this.run(sessionId, session.signal);
  }

  private updateHighlight(segment: ArticleSegment, settings: AppSettings): void {
    if (this.tabId === undefined) return;
    if (!settings.highlightEnabled) {
      this.clearHighlight();
      return;
    }
    const occurrenceIndex = this.segments
      .slice(0, segment.ordinal)
      .filter((item) => item.text === segment.text).length;
    void chrome.tabs
      .sendMessage(this.tabId, {
        type: "reader:highlight",
        payload: {
          text: segment.text,
          scroll: settings.autoScroll,
          ...(segment.sourceLocator?.textQuote
            ? { textQuote: segment.sourceLocator.textQuote }
            : {}),
          occurrenceIndex,
          charRatio:
            segment.charStart / Math.max(1, this.segments[this.segments.length - 1]?.charEnd ?? 1),
        },
      })
      .catch(() => undefined);
  }

  private clearHighlight(tabId = this.tabId): void {
    if (tabId === undefined) return;
    void chrome.tabs.sendMessage(tabId, { type: "reader:clear-highlight" }).catch(() => undefined);
  }

  private isPaused(): boolean {
    return this.status === "paused";
  }

  private publish(): PlaybackProgress {
    const snapshot = this.snapshot;
    this.persistActive();
    this.rememberLast();
    announcePlayback(snapshot);
    return snapshot;
  }
}

export const playbackController = new PlaybackController();

export async function clearCache(): Promise<void> {
  await clearAudioCache();
}
