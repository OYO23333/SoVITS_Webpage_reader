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
  segmentOffsetMs: number;
  status: PlaybackStatus;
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
