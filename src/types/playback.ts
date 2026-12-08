import type { SourceType } from "./article";

export type PlaybackStatus =
  | "idle"
  | "extracting"
  | "ready"
  | "loading"
  | "playing"
  | "paused"
  | "stopped"
  | "completed"
  | "error";

export interface PlaybackProgress {
  articleId?: string;
  articleTitle?: string;
  currentText?: string;
  sessionId?: string;
  tabId?: number;
  currentOrdinal: number;
  totalSegments: number;
  /** 当前会话已就绪的句数：缓存命中与新合成均计入。 */
  synthesisReadyCount: number;
  synthesisTotal: number;
  /** 当前是否仍有合成任务在途或等待执行。 */
  synthesisActive: boolean;
  segmentOffsetMs: number;
  status: PlaybackStatus;
  /** 全篇朗读完成时圆点走到 100%；播放中圆点停在当前句段中点。 */
  readingCompleted?: boolean;
  error?: string;
}

export interface PlaybackStartRequest {
  articleId: string;
  startOrdinal: number;
  voicePresetId: string;
  providerId: string;
}

export interface PlaybackSnapshot {
  /** 取消或尚无会话时为空字符串。 */
  sessionId: string;
  articleId: string;
  currentOrdinal: number;
  status: PlaybackStatus;
  updatedAt: number;
}

export interface HighlightRequest {
  segmentId: string;
  text: string;
  sourceUrl?: string;
}

export interface ExtractedSelection {
  sourceType: Extract<SourceType, "selection">;
  text: string;
}
