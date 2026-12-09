import type { ArticleSegment } from "@/types/article";
import type { PlaybackProgress } from "@/types/playback";
import { getArticle, getSegments, touchArticle } from "@/storage/repositories/article-repository";
import { getActiveConfiguration } from "@/storage/repositories/preset-repository";
import { getPlaybackState, updatePlaybackState } from "@/storage/repositories/progress-repository";
import {
  releaseSessionCacheKeys,
  retainSessionCacheKeys,
  synthesizeSegment,
} from "@/services/synthesis-service";
import { ensureOffscreen } from "@/services/offscreen-service";
import { getSettings } from "@/services/settings-service";
import type { AppSettings } from "@/types/settings";
import { announcePlayback } from "@/messaging/events";
import { SerialScheduler } from "@/core/queue/synthesis-scheduler";
import { SerialQueue } from "@/core/queue/serial-queue";
import {
  PlaybackPersistence,
  readLastPlayback,
  writeLastPlayback,
} from "@/core/playback/playback-persistence";
import { SessionRegistry } from "@/core/queue/session-registry";
import { PlaybackRuntimeState } from "@/core/playback/playback-runtime-state";
import { PlaybackEffects, type PlaybackEffectsState } from "@/core/playback/playback-effects";
import {
  buildPersistedPlayback,
  buildRestoredPlayback,
  isResumablePlayback,
} from "@/core/playback/playback-restore";
import { buildHighlightPayload } from "@/core/playback/highlight-target";
import { scanCachedSegments } from "@/core/playback/cached-segments";
import {
  clearReaderHighlight,
  pushReaderHighlight,
  requestOffscreenControl,
  requestOffscreenPlay,
} from "@/services/playback-gateway";
import {
  clearAudioCache,
  getCacheGeneration,
  hasCachedAudio,
  wasCacheDeleted,
  wasCacheGenerationCleared,
} from "@/core/cache/audio-cache";
import { toUserMessage } from "@/utils/error-messages";
import { AppError } from "@/utils/errors";
import { logger } from "@/utils/logger";

const OFFSET_PERSIST_INTERVAL_MS = 5_000;

export class PlaybackController extends PlaybackRuntimeState {
  private sessions = new SessionRegistry();
  private scheduler = new SerialScheduler();
  private effects = new PlaybackEffects(this.scheduler);
  private restorePromise: Promise<void> | undefined;
  private persistence = new PlaybackPersistence();
  private startQueue = new SerialQueue();
  private startSequence = 0;
  /** 同一 session 的最新目标句，供 ended 在途时接续，避免卡在 loading。 */
  private pendingOrdinal: number | undefined;
  /** 停止已失效的旧播放，只在新 Offscreen 请求尚未发出时执行。 */
  private playRequestSequence = 0;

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
      const active = await this.persistence.readActive();
      if (isResumablePlayback(active)) {
        const segments = await getSegments(active.articleId);
        if (segments.length && !this.sessionId) {
          const article = await getArticle(active.articleId);
          const restored = buildRestoredPlayback(active, segments, article?.title ?? "");
          this.sessions.adopt(restored.sessionId);
          this.sessionId = restored.sessionId;
          this.articleId = restored.articleId;
          this.articleTitle = restored.articleTitle;
          this.segments = restored.segments;
          this.ordinal = restored.ordinal;
          this.status = restored.status;
          this.pauseRequested = restored.status === "paused";
          this.tabId = restored.tabId;
          this.error = undefined;
          this.segmentOffsetMs = restored.segmentOffsetMs;
          this.effects.reset();
          this.runningSessionId = undefined;
          this.activeCacheKey = restored.activeCacheKey;
          this.activeOrdinal = restored.activeOrdinal;
          this.activeVoicePresetId = restored.activeVoicePresetId;
          this.activeVoiceId = restored.activeVoiceId;
          this.activeSpeedFactor = restored.activeSpeedFactor;
          this.synthesisReady.clear();
          this.synthesisPending.clear();
          void this.restoreCachedReady(restored.sessionId);
          retainSessionCacheKeys(
            restored.sessionId,
            restored.activeCacheKey ? [restored.activeCacheKey] : [],
          );
          void touchArticle(restored.articleId).catch((error) =>
            logger.error("刷新文章打开时间失败", error),
          );
          // 停播约 30 秒后 Chrome 会回收 Offscreen；此时若直接对外宣布 playing，
          // 界面就会显示“播放中”却没有声音。先探活，死文档降级为 paused 并给出可点击的提示。
          if (restored.status === "playing" && !(await this.isOffscreenAlive())) {
            this.status = "paused";
            this.pauseRequested = true;
            this.error = toUserMessage(
              new AppError("OFFSCREEN_UNAVAILABLE", "后台播放器已停止，请点击“继续”。"),
            );
          }
          this.publish();
          if (restored.status === "loading") {
            // 内存里的删除标记在 SW 回收后会丢失，恢复时以 IndexedDB 实际记录为准。
            const stillCached = restored.activeCacheKey
              ? await hasCachedAudio(restored.activeCacheKey)
              : false;
            if (!stillCached || wasCacheDeleted(restored.activeCacheKey ?? "")) {
              this.activeCacheKey = undefined;
              this.activeCacheGeneration = getCacheGeneration();
              this.activeOrdinal = -1;
            }
            const resumed = this.sessions.continue(restored.sessionId);
            if (resumed) void this.run(resumed.id, resumed.signal);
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
    const active = buildPersistedPlayback({
      sessionId: this.sessionId,
      articleId: this.articleId,
      ordinal: this.ordinal,
      status: this.status,
      segmentOffsetMs: this.segmentOffsetMs,
      ...(this.tabId !== undefined ? { tabId: this.tabId } : {}),
      ...(this.activeCacheKey ? { activeCacheKey: this.activeCacheKey } : {}),
      activeVoicePresetId: this.activeVoicePresetId,
      ...(this.activeVoiceId ? { activeVoiceId: this.activeVoiceId } : {}),
      activeSpeedFactor: this.activeSpeedFactor,
    });
    if (!active) return;
    this.persistence.writeActive(active);
  }

  private clearPersisted(): void {
    this.persistence.clearActive();
  }

  /**
   * Offscreen 文档是否还在。停播约 30 秒后 Chrome 会回收 AUDIO_PLAYBACK 文档，
   * 冷启动恢复时它往往已经不存在；探活失败只按“还在”处理，交给 run() 里的创建兜底。
   */
  private async isOffscreenAlive(): Promise<boolean> {
    try {
      const runtime = chrome.runtime as {
        getContexts?: (filter: { contextTypes: string[] }) => Promise<unknown[]>;
      };
      if (typeof runtime.getContexts === "function") {
        const contexts = await runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] });
        return contexts.length > 0;
      }
      return true;
    } catch (error) {
      logger.error("检测后台播放器状态失败", error);
      return true;
    }
  }

  /** SW 冷启动后没有任何持久化会话时，用最近一次文章状态作为续播入口。 */
  private async restoreLastState(): Promise<void> {
    const last = await readLastPlayback();
    if (!last) return;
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
    writeLastPlayback({
      articleId: this.articleId,
      currentOrdinal: this.ordinal,
      ...(this.tabId !== undefined ? { tabId: this.tabId } : {}),
    });
  }

  async start(articleId: string, startOrdinal = 0, tabId?: number): Promise<PlaybackProgress> {
    const sequence = ++this.startSequence;
    return this.startQueue.run(async () => {
      if (sequence !== this.startSequence) return this.snapshot;
      return this.startExclusive(articleId, startOrdinal, tabId, sequence);
    });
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
    // 先撤销旧播放等待，不让 Offscreen 的 audio.play() 阻塞新启动。
    const previousSessionId = this.sessionId;
    this.sessions.stop();
    this.sessionId = undefined;
    this.playRequestSequence++;
    releaseSessionCacheKeys(previousSessionId);
    await requestOffscreenControl({ action: "stop" });
    if (sequence !== this.startSequence) return this.snapshot;

    const previousTabId = this.tabId;
    const session = this.sessions.start();
    this.sessionId = session.id;
    this.tabId = tabId;
    // 新会话代表一次全新的播放意图；旧会话遗留的暂停标记不能带进来。
    this.pauseRequested = false;
    if (previousTabId !== undefined && previousTabId !== tabId) this.clearHighlight(previousTabId);
    this.articleId = articleId;
    this.articleTitle = article.title;
    this.effects.reset();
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
    this.synthesisReady.clear();
    this.synthesisPending.clear();
    void this.restoreCachedReady(session.id);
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
    await this.persistence.whenIdle();
    return snapshot;
  }

  private async run(sessionId: string, signal: AbortSignal): Promise<void> {
    if (this.runningSessionId === sessionId) {
      this.pendingOrdinal = this.ordinal;
      // 同一会话已有 run 在途：只记录待接续的序号，不能清掉用户刚按下的暂停意图，
      // 否则 finally 里的接续 run 会把音频自动播放出来。
      this.status = this.pauseRequested ? "paused" : "loading";
      this.publish();
      return;
    }
    this.pendingOrdinal = undefined;
    const session = this.sessions.continue(sessionId);
    if (!session) return;
    this.runningSessionId = sessionId;
    try {
      while (this.sessions.isCurrent(sessionId) && this.ordinal < this.segments.length) {
        const ordinal = this.ordinal;
        const segment = this.segments[ordinal];
        const articleId = this.articleId;
        const sessionRevision = this.sessions.captureRevision();
        if (!segment) return;
        this.status = this.pauseRequested ? "paused" : "loading";
        this.error = undefined;
        this.beginSynthesis(ordinal, false);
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
              {
                articleId,
                segmentId: segment.id,
                playbackSessionId: sessionId,
                ...(segment.sourceLocator?.pageIndex === undefined
                  ? {}
                  : { pageIndex: segment.sourceLocator.pageIndex }),
              },
            );
          });
          this.finishSynthesis(ordinal, true, sessionId);
          if (!this.isCurrentSegment(sessionId, ordinal, signal)) return;
          this.activeCacheKey = result.cacheKey;
          this.activeCacheGeneration = getCacheGeneration();
          this.activeOrdinal = ordinal;
          const settings = await getSettings();
          if (!this.isCurrentSegment(sessionId, ordinal, signal)) return;
          // SW 被回收后 Offscreen 文档可能已被 Chrome 关闭：恢复路径不经过 startExclusive，
          // 必须在这里补一次创建，否则 offscreen/play 无人接收，UI 会假装在播放。
          try {
            await ensureOffscreen(signal);
          } catch (error) {
            // 取消不是故障：停止/切文已经走各自的收尾，这里静默退出。
            if (!this.sessions.isCurrent(sessionId) || signal.aborted) return;
            releaseSessionCacheKeys(sessionId);
            // 不清持久化会话：用户点“继续”要从当前句接着播，不能从头再来。
            // 先落到 paused 再 finishSynthesis，避免对外广播一次假的 loading。
            this.status = "paused";
            this.pauseRequested = true;
            this.error = toUserMessage(
              new AppError("OFFSCREEN_UNAVAILABLE", "后台播放器未能启动，请点击“继续”重试。"),
            );
            logger.error("创建 Offscreen 文档失败", error);
            this.finishSynthesis(ordinal, false, sessionId);
            return;
          }
          if (!this.isCurrentSegment(sessionId, ordinal, signal)) return;
          const playSequence = ++this.playRequestSequence;
          const playResult = await requestOffscreenPlay(
            {
              cacheKey: result.cacheKey,
              sessionId,
              ordinal,
              playbackRate: settings.playbackRate,
              volume: settings.volume,
              autoPlay: !this.isPaused(),
            },
            signal,
          );
          if (!playResult?.applied) {
            if (!this.isCurrentSegment(sessionId, ordinal, signal)) return;
            throw new AppError(
              "PLAYBACK_NOT_APPLIED",
              "后台播放器未能加载当前句，请重试或清空音频缓存。",
            );
          }
          if (
            playResult.sessionId !== sessionId ||
            playResult.ordinal !== ordinal ||
            !this.isCurrentSegment(sessionId, ordinal, signal) ||
            playSequence !== this.playRequestSequence
          ) {
            // 若播放消息已排队而此后收到停止，撤销本条；新播放自带更新序号，不受影响。
            if (playSequence === this.playRequestSequence && !this.sessionId) {
              void requestOffscreenControl({ action: "stop" });
            }
            return;
          }
          this.status = this.isPaused() ? "paused" : "playing";
          this.pauseRequested = false;
          this.publish();
          // Offscreen 已确认当前句仍在播放；停止后冷启动恢复的同名会话不能套用此响应。
          if (
            !this.isCurrentSegment(sessionId, ordinal, signal) ||
            this.sessions.wasInvalidatedSince(sessionRevision)
          ) {
            return;
          }
          if (this.sessions.isCurrent(sessionId)) {
            await updatePlaybackState(articleId, {
              currentOrdinal: ordinal,
              currentSegmentId: segment.id,
              status: this.status,
            });
          }
          this.updateHighlight(segment, settings);
          void this.effects.prefetch(
            sessionId,
            signal,
            ordinal,
            settings.prefetchCount,
            this.effectsState(),
            (id) => this.sessions.isCurrent(id),
            this,
          );
          return; // ended 事件推进到下一句，避免 ended 前启动两个音频。
        } catch (error) {
          this.finishSynthesis(ordinal, false, sessionId);
          if (!this.sessions.isCurrent(sessionId) || signal.aborted) return;
          releaseSessionCacheKeys(sessionId);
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
      if (this.runningSessionId === sessionId) {
        this.runningSessionId = undefined;
        const nextOrdinal = this.pendingOrdinal;
        this.pendingOrdinal = undefined;
        if (nextOrdinal !== undefined && this.sessions.isCurrent(sessionId)) {
          void this.run(sessionId, signal);
        }
      }
    }
  }

  /** @internal 仅供 PlaybackEffects 在预取排队与完成时上报，不是外部消息入口。 */
  beginSynthesis(ordinal: number, notify = true): void {
    if (this.synthesisReady.has(ordinal) || this.synthesisPending.has(ordinal)) return;
    this.synthesisPending.add(ordinal);
    if (notify) this.publish();
  }

  /** @internal 供预取在强制续跑时跳过已就绪的句。 */
  isSynthesisReady(ordinal: number): boolean {
    return this.synthesisReady.has(ordinal);
  }

  /** @internal 旧会话回调在此被拦截，不能污染新会话的统计。 */
  finishSynthesis(ordinal: number, ready: boolean, sessionId: string): void {
    if (!this.sessions.isCurrent(sessionId)) return;
    this.synthesisPending.delete(ordinal);
    if (ready) this.synthesisReady.add(ordinal);
    this.publish();
  }

  /**
   * 会话开始/恢复时按全篇缓存键预置已就绪句：重新朗读时音频仍在缓存里，
   * 不能只统计本次新合成/预取的句，否则进度填充永远不满。失败只影响进度显示。
   */
  private async restoreCachedReady(sessionId: string): Promise<void> {
    try {
      const { provider, preset } = await getActiveConfiguration();
      if (!this.sessions.isCurrent(sessionId)) return;
      const ordinals = await scanCachedSegments(this.segments, provider, preset, () =>
        this.sessions.isCurrent(sessionId),
      );
      if (!this.sessions.isCurrent(sessionId)) return;
      for (const ordinal of ordinals) this.synthesisReady.add(ordinal);
      // 合成进度是瞬时内存态。run/finishSynthesis 的状态发布会带出新计数；
      // 仅在 paused/停止推进时补一次广播，让暂停界面及时看到填充，且不卷入 start/stop 写竞态。
      if (this.status === "paused" || this.status === "completed") this.publish();
    } catch (error) {
      logger.error("扫描已缓存分段失败", error);
    }
  }

  private async prefetchFollowing(sessionId: string, signal: AbortSignal): Promise<void> {
    if (!this.sessions.isCurrent(sessionId) || signal.aborted) return;
    try {
      const settings = await getSettings();
      if (!this.sessions.isCurrent(sessionId) || signal.aborted) return;
      await this.effects.prefetch(
        sessionId,
        signal,
        this.ordinal,
        settings.prefetchCount,
        this.effectsState(),
        (id) => this.sessions.isCurrent(id),
        this,
        // 暂停续跑：同一句的 prefetchKey 可能已被播放成功路径占用，这里必须强制再跑，
        // 否则后文合成不启动、进度条不再更新。
        { force: true },
      );
    } catch (error) {
      // 预取失败不影响暂停状态；播放至该句时仍会通过主合成路径显示错误。
      if (!signal.aborted) logger.error("暂停后的预取失败", error);
    }
  }

  private async markCompleted(): Promise<void> {
    this.synthesisPending.clear();
    releaseSessionCacheKeys(this.sessionId);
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

  private effectsState(): PlaybackEffectsState {
    return {
      articleId: this.articleId,
      articleTitle: this.articleTitle,
      segments: this.segments,
      activeVoicePresetId: this.activeVoicePresetId,
      ...(this.activeVoiceId ? { activeVoiceId: this.activeVoiceId } : {}),
      activeSpeedFactor: this.activeSpeedFactor,
    };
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
      // Offscreen 可能比持久化快照更靠前：追赶序号，但绝不能沿用上一句音频。
      if (request.ordinal < this.ordinal) return;
      if (request.ordinal > this.ordinal) {
        this.ordinal = request.ordinal;
        this.activeCacheKey = undefined;
        this.activeOrdinal = -1;
      }
      this.segmentOffsetMs = request.offsetMs ?? 0;
      if (request.ordinal === this.activeOrdinal && this.activeCacheKey) {
        this.effects.record(request.ordinal, this.activeCacheKey, this.effectsState());
      }
      if (this.articleId && Date.now() - this.lastPersistedOffsetAt >= OFFSET_PERSIST_INTERVAL_MS) {
        this.lastPersistedOffsetAt = Date.now();
        // Offscreen 每秒发一次 timeupdate；每次都写 storage.session 会让 SW 反复落盘。
        // 快照与阅读进度共用同一个节流窗口，状态变化仍由 publish() 立即持久化。
        this.persistActive();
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
      releaseSessionCacheKeys(request.sessionId);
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

    if (this.status === "paused") return;

    const lastOrdinal = this.segments.length - 1;
    if (request.ordinal >= lastOrdinal) {
      await this.markCompleted();
      return;
    }

    const next = this.sessions.continue(request.sessionId);
    if (!next) return;
    this.ordinal = request.ordinal + 1;
    this.segmentOffsetMs = 0;
    this.activeCacheKey = undefined;
    this.activeOrdinal = -1;
    this.status = "loading";
    this.publish();
    void this.run(request.sessionId, next.signal);
  }

  async control(
    action: "pause" | "resume" | "stop" | "next" | "previous" | "seek" | "jump",
    ordinal?: number,
  ): Promise<void> {
    if (action === "stop") this.startSequence++;
    await this.ensureRestored();

    if (action === "pause") {
      if (this.status !== "playing" && this.status !== "loading") return;
      this.status = "paused";
      this.pauseRequested = true;
      const sessionId = this.sessionId;
      const session = this.sessions.continue(sessionId ?? "");
      this.publish();
      await requestOffscreenControl({ action: "pause" });
      if (sessionId && session) void this.prefetchFollowing(sessionId, session.signal);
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
    } else if (action === "jump") {
      if (
        this.status !== "paused" ||
        ordinal === undefined ||
        !this.articleId ||
        ordinal < 0 ||
        ordinal >= this.segments.length
      ) {
        return;
      }
      this.ordinal = ordinal;
      this.segmentOffsetMs = 0;
      this.activeCacheKey = undefined;
      this.activeOrdinal = -1;
      if (this.runningSessionId === this.sessionId) this.pendingOrdinal = ordinal;
      const segment = this.segments[ordinal];
      await updatePlaybackState(this.articleId, {
        currentOrdinal: ordinal,
        ...(segment ? { currentSegmentId: segment.id } : {}),
        segmentOffsetMs: 0,
        status: "paused",
      });
      this.publish();
      return;
    } else if (action === "stop") {
      this.playRequestSequence++;
      releaseSessionCacheKeys(this.sessionId);
      this.sessions.stop();
      this.synthesisPending.clear();
      this.status = "stopped";
      this.pauseRequested = false;
      this.sessionId = undefined;
      this.segmentOffsetMs = 0;
      this.clearPersisted();
      this.clearHighlight();
      await requestOffscreenControl({ action: "stop" });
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
    // 合成尚未完成时，run() 还在进行；这里只恢复意图，播放由原 run 完成。
    if (this.runningSessionId === sessionId) {
      // 必须同时清掉暂停意图：在途 run 与接续 run 都按它决定是否自动播放。
      // 合成尚未完成时仍处于 loading，不能提前显示“播放中”；真正的 playing
      // 由 run() 在 Offscreen 确认播放后写入。
      this.pauseRequested = false;
      this.status = "loading";
      this.publish();
      return;
    }
    const offsetMs = this.segmentOffsetMs;
    const settings = await getSettings();
    // 用户点击继续：清除暂停意图；后续播放是否成功由 Offscreen 应答决定。
    this.pauseRequested = false;
    if (!this.isCurrentSegment(sessionId, ordinal, session.signal)) return;

    const current = await requestOffscreenControl({
      action: "resume",
      sessionId,
      ordinal,
    });
    if (
      current?.loaded &&
      !wasCacheGenerationCleared(this.activeCacheGeneration) &&
      !(this.activeCacheKey && wasCacheDeleted(this.activeCacheKey)) &&
      current.sessionId === sessionId &&
      current.ordinal === ordinal &&
      this.sessions.isCurrent(sessionId)
    ) {
      this.segmentOffsetMs = current.offsetMs;
      this.status = "playing";
      // 持久化必须写 Offscreen 的真实偏移；写回旧值会让暂停恢复进度回退。
      await updatePlaybackState(this.articleId, {
        status: "playing",
        segmentOffsetMs: current.offsetMs,
      });
      this.publish();
      return;
    }

    // 直接 resume 可能仍在等待浏览器音频，必须先使其失效，再重建当前句。
    this.playRequestSequence++;
    await requestOffscreenControl({ action: "stop" }, session.signal);
    if (!this.isCurrentSegment(sessionId, ordinal, session.signal)) return;
    // Offscreen 已被回收或音频不是当前会话：重新创建文档并恢复当前句。
    await ensureOffscreen(session.signal);
    if (!this.isCurrentSegment(sessionId, ordinal, session.signal)) return;
    const hasActiveAudio =
      this.activeCacheKey &&
      this.activeOrdinal === ordinal &&
      !wasCacheDeleted(this.activeCacheKey) &&
      !wasCacheGenerationCleared(this.activeCacheGeneration) &&
      (await hasCachedAudio(this.activeCacheKey));
    if (!this.isCurrentSegment(sessionId, ordinal, session.signal)) return;
    if (hasActiveAudio && this.activeCacheKey) {
      const playSequence = ++this.playRequestSequence;
      const result = await requestOffscreenPlay(
        {
          cacheKey: this.activeCacheKey,
          sessionId,
          ordinal,
          playbackRate: settings.playbackRate,
          volume: settings.volume,
          autoPlay: true,
          offsetMs,
        },
        session.signal,
      );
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
        void this.effects.prefetch(
          sessionId,
          session.signal,
          ordinal,
          settings.prefetchCount,
          this.effectsState(),
          (id) => this.sessions.isCurrent(id),
          this,
        );
        return;
      }
      // 缓存记录存在但播放未应用（被清理、格式错误或浏览器拒绝），
      // 不能把会话留在 paused；继续走正常合成回退。
      if (this.isCurrentSegment(sessionId, ordinal, session.signal)) {
        this.activeCacheKey = undefined;
        this.activeOrdinal = -1;
        this.segmentOffsetMs = offsetMs;
        await this.run(sessionId, session.signal);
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
    const payload = buildHighlightPayload(this.segments, segment, settings);
    if (payload) pushReaderHighlight(this.tabId, payload);
  }

  private clearHighlight(tabId = this.tabId): void {
    if (tabId === undefined) return;
    clearReaderHighlight(tabId);
  }

  private publish(): PlaybackProgress {
    const snapshot = this.snapshot;
    this.persistActive();
    this.rememberLast();
    announcePlayback(snapshot, this.tabId);
    return snapshot;
  }
}

export const playbackController = new PlaybackController();

export async function clearCache(): Promise<void> {
  await clearAudioCache();
}
