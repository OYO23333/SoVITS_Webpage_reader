import type { PlaybackStatus } from "./playback";

export interface ArticleHistoryItem {
  articleId: string;
  title: string;
  sourceUrl?: string;
  currentOrdinal: number;
  totalSegments: number;
  status: PlaybackStatus;
  lastReadAt: number;
}

export interface SegmentHistoryItem {
  id: string;
  articleId: string;
  articleTitle: string;
  ordinal: number;
  text: string;
  cacheKey: string;
  voicePresetId: string;
  voiceId?: string;
  speedFactor?: number;
  playedAt: number;
  /** 对应音频是否仍在缓存中；false 表示再次播放会重新合成。 */
  hasAudio: boolean;
}
