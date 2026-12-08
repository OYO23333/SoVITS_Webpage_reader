import type { ArticleSegment } from "@/types/article";
import type { PlaybackProgress, PlaybackStatus } from "@/types/playback";

/**
 * PlaybackController 的可变运行时状态。
 * 只持有字段与快照读取，不执行 I/O；控制器负责状态转换。
 */
export class PlaybackRuntimeState {
  protected segments: ArticleSegment[] = [];
  protected articleId = "";
  protected articleTitle = "";
  protected ordinal = 0;
  protected status: PlaybackStatus = "idle";
  /** 仅记录内存会话；持久化恢复时不能假定此前预取仍完成。 */
  protected synthesisReady = new Set<number>();
  protected synthesisPending = new Set<number>();
  protected error: string | undefined;
  protected segmentOffsetMs = 0;
  protected sessionId: string | undefined;
  protected tabId: number | undefined;
  protected lastPersistedOffsetAt = 0;
  protected activeCacheKey: string | undefined;
  protected activeOrdinal = -1;
  protected activeCacheGeneration = 0;
  protected activeVoicePresetId = "";
  protected activeVoiceId: string | undefined;
  protected activeSpeedFactor = 1;
  protected runningSessionId: string | undefined;
  /** 合成期间用户明确暂停；与冷启动恢复的 loading 区分。 */
  protected pauseRequested = false;

  get snapshot(): PlaybackProgress {
    const currentText = this.segments[this.ordinal]?.text;
    return {
      ...(this.sessionId ? { sessionId: this.sessionId } : {}),
      ...(this.articleId ? { articleId: this.articleId } : {}),
      ...(this.tabId !== undefined ? { tabId: this.tabId } : {}),
      ...(this.articleTitle ? { articleTitle: this.articleTitle } : {}),
      ...(currentText ? { currentText } : {}),
      currentOrdinal: this.ordinal,
      totalSegments: this.segments.length,
      synthesisReadyCount: this.synthesisReady.size,
      synthesisTotal: this.segments.length,
      synthesisActive: this.synthesisPending.size > 0,
      segmentOffsetMs: this.segmentOffsetMs,
      status: this.status,
      ...(this.status === "completed" ? { readingCompleted: true } : {}),
      ...(this.error ? { error: this.error } : {}),
    };
  }

  protected isPaused(): boolean {
    return this.status === "paused";
  }
}
