import type { ArticleSegment } from "@/types/article";
import { getActiveConfiguration } from "@/storage/repositories/preset-repository";
import { synthesizeSegment } from "@/services/synthesis-service";
import { getSettings } from "@/services/settings-service";
import {
  isHistoryEnabled,
  makeSegmentHistoryId,
  summarizeHistoryText,
} from "@/core/history/history-policy";
import { recordSegmentHistory } from "@/storage/repositories/history-repository";
import type { SerialScheduler } from "@/core/queue/synthesis-scheduler";
import { getPrefetchOrdinals } from "@/core/queue/prefetch-policy";
import { logger } from "@/utils/logger";

export interface PlaybackSynthesisTracker {
  beginSynthesis(ordinal: number, notify?: boolean): void;
  finishSynthesis(ordinal: number, ready: boolean, sessionId: string): void;
  /** force 续跑时跳过已就绪的句，避免重复触发合成与重复进度回调。 */
  isSynthesisReady(ordinal: number): boolean;
}

export interface PlaybackEffectsState {
  articleId: string;
  articleTitle: string;
  segments: ArticleSegment[];
  activeVoicePresetId: string;
  activeVoiceId?: string;
  activeSpeedFactor: number;
}

/**
 * 播放过程的副作用：朗读历史与后续句预取。
 * 与播放状态转换解耦，控制器只负责在正确时机调用。
 */
export class PlaybackEffects {
  private prefetchKey: string | undefined;
  private lastRecorded: { ordinal: number; cacheKey: string } | undefined;

  constructor(private readonly scheduler: SerialScheduler) {}

  /** 换文章/重新开始时清空，避免把上一篇文章的预取或历史状态带过来。 */
  reset(): void {
    this.prefetchKey = undefined;
    this.lastRecorded = undefined;
  }

  /** timeupdate 才算真正开始朗读；预取和入队不写历史。 */
  record(ordinal: number, cacheKey: string, state: PlaybackEffectsState): void {
    if (this.lastRecorded?.ordinal === ordinal && this.lastRecorded.cacheKey === cacheKey) return;
    const segment = state.segments[ordinal];
    if (!segment || !state.articleId) return;
    this.lastRecorded = { ordinal, cacheKey };

    const articleTitle = state.articleTitle;
    const voicePresetId = state.activeVoicePresetId;
    const voiceId = state.activeVoiceId;
    const speedFactor = state.activeSpeedFactor;
    void (async () => {
      const settings = await getSettings();
      if (!isHistoryEnabled(settings.historyLimit)) return;
      await recordSegmentHistory(
        {
          id: makeSegmentHistoryId(state.articleId, ordinal, cacheKey),
          articleId: state.articleId,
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

  /** 预取失败不打断当前句；真正播放到该句时再显示错误。 */
  async prefetch(
    sessionId: string,
    signal: AbortSignal,
    currentOrdinal: number,
    count: number,
    state: PlaybackEffectsState,
    isCurrentSession: (sessionId: string) => boolean,
    tracker: PlaybackSynthesisTracker,
    options?: { force?: boolean },
  ): Promise<void> {
    const key = `${sessionId}:${currentOrdinal}`;
    // force：暂停时续跑同一句的预取。此前播放成功后已把 prefetchKey 设为同一句，
    // 不去重会导致暂停后后文合成根本不启动，进度条不再更新。
    if (!options?.force && this.prefetchKey === key) return;
    // 预取数量为 0 或读取配置失败时不能占用 key，否则之后打开预取或配置恢复后
    // 同一句永远不会再尝试。
    if (count <= 0) return;

    let configuration: Awaited<ReturnType<typeof getActiveConfiguration>>;
    try {
      configuration = await getActiveConfiguration();
    } catch (error) {
      logger.error("读取预取配置失败", error);
      return;
    }
    this.prefetchKey = key;
    const { provider, preset } = configuration;
    const ids = { providerId: provider.id, voicePresetId: preset.id };
    const ordinals = getPrefetchOrdinals(currentOrdinal, state.segments.length, count);
    // 预取只增加单句任务，队列保持串行；整批注册 pending，暂停时才能看到后文在合成。
    for (const index of ordinals) {
      if (state.segments[index] && isCurrentSession(sessionId)) tracker.beginSynthesis(index);
    }
    for (const index of ordinals) {
      const segment = state.segments[index];
      if (!segment || !isCurrentSession(sessionId)) {
        tracker.finishSynthesis(index, false, sessionId);
        continue;
      }
      // 已就绪的句（缓存命中或本会话已合成）不必再排队，否则强制续跑会重复合成。
      if (tracker.isSynthesisReady(index)) continue;
      try {
        await this.scheduler.enqueue(() =>
          synthesizeSegment(segment.normalizedText, signal, ids, {
            articleId: state.articleId,
            segmentId: segment.id,
            playbackSessionId: sessionId,
            ...(segment.sourceLocator?.pageIndex === undefined
              ? {}
              : { pageIndex: segment.sourceLocator.pageIndex }),
          }),
        );
        tracker.finishSynthesis(index, true, sessionId);
      } catch {
        tracker.finishSynthesis(index, false, sessionId);
        // 预取失败保留到用户播放到该句时显示；不能打断当前句。
      }
    }
  }
}
