import type { ArticleSegment } from "@/types/article";
import type { PlaybackStatus } from "@/types/playback";

/** 只有这些状态值得从 chrome.storage.session 接管。 */
export const RESUMABLE_PLAYBACK_STATUSES: readonly PlaybackStatus[] = [
  "loading",
  "playing",
  "paused",
];

/** 冷启动恢复所需的最小持久化结构；旧记录缺字段时按默认值兼容。 */
export interface PersistedPlayback {
  sessionId: string;
  articleId: string;
  currentOrdinal: number;
  status: PlaybackStatus;
  tabId?: number;
  segmentOffsetMs?: number;
  cacheKey?: string;
  voicePresetId?: string;
  voiceId?: string;
  speedFactor?: number;
}

export interface RestoredPlayback {
  sessionId: string;
  articleId: string;
  articleTitle: string;
  segments: ArticleSegment[];
  ordinal: number;
  status: PlaybackStatus;
  tabId?: number;
  segmentOffsetMs: number;
  activeCacheKey?: string;
  activeOrdinal: number;
  activeVoicePresetId: string;
  activeVoiceId?: string;
  activeSpeedFactor: number;
}

export interface PlaybackSnapshotSource {
  sessionId: string;
  articleId: string;
  ordinal: number;
  status: PlaybackStatus;
  segmentOffsetMs: number;
  tabId?: number;
  activeCacheKey?: string;
  activeVoicePresetId: string;
  activeVoiceId?: string;
  activeSpeedFactor: number;
}

export function isResumablePlayback(value: unknown): value is PersistedPlayback {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<PersistedPlayback>;
  return (
    typeof item.sessionId === "string" &&
    item.sessionId.length > 0 &&
    typeof item.articleId === "string" &&
    item.articleId.length > 0 &&
    typeof item.currentOrdinal === "number" &&
    Number.isFinite(item.currentOrdinal) &&
    typeof item.status === "string" &&
    RESUMABLE_PLAYBACK_STATUSES.includes(item.status as PlaybackStatus)
  );
}

/** 把持久化记录映射为内存字段，并夹取越界序号与非法偏移。 */
export function buildRestoredPlayback(
  active: PersistedPlayback,
  segments: ArticleSegment[],
  articleTitle: string,
): RestoredPlayback {
  const ordinal = Math.max(0, Math.min(Math.trunc(active.currentOrdinal), segments.length - 1));
  const offsetMs =
    typeof active.segmentOffsetMs === "number" && Number.isFinite(active.segmentOffsetMs)
      ? Math.max(0, active.segmentOffsetMs)
      : 0;
  return {
    sessionId: active.sessionId,
    articleId: active.articleId,
    articleTitle,
    segments,
    ordinal,
    status: active.status,
    ...(active.tabId !== undefined ? { tabId: active.tabId } : {}),
    segmentOffsetMs: offsetMs,
    ...(active.cacheKey ? { activeCacheKey: active.cacheKey } : {}),
    activeOrdinal: active.cacheKey ? ordinal : -1,
    activeVoicePresetId: active.voicePresetId ?? "",
    ...(active.voiceId ? { activeVoiceId: active.voiceId } : {}),
    activeSpeedFactor: active.speedFactor ?? 1,
  };
}

/** 生成写入 chrome.storage.session 的结构；不可恢复状态不写入。 */
export function buildPersistedPlayback(
  source: PlaybackSnapshotSource,
): PersistedPlayback | undefined {
  if (!RESUMABLE_PLAYBACK_STATUSES.includes(source.status)) return undefined;
  return {
    sessionId: source.sessionId,
    articleId: source.articleId,
    currentOrdinal: source.ordinal,
    status: source.status,
    segmentOffsetMs: source.segmentOffsetMs,
    ...(source.tabId !== undefined ? { tabId: source.tabId } : {}),
    ...(source.activeCacheKey ? { cacheKey: source.activeCacheKey } : {}),
    ...(source.activeVoicePresetId ? { voicePresetId: source.activeVoicePresetId } : {}),
    ...(source.activeVoiceId ? { voiceId: source.activeVoiceId } : {}),
    speedFactor: source.activeSpeedFactor,
  };
}
