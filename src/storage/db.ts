import Dexie, { type EntityTable } from "dexie";
import type { Article, ArticleSegment } from "@/types/article";
import type { AudioCacheRecord } from "@/types/audio";
import type { ProviderConfig, VoicePreset } from "@/types/provider";
import type { PlaybackStatus } from "@/types/playback";

export interface ReferenceAsset {
  id: string;
  fileName: string;
  mimeType: string;
  blob: Blob;
  byteSize: number;
  sha256: string;
  durationMs?: number;
  createdAt: number;
  lastUsedAt: number;
}

export interface PlaybackState {
  articleId: string;
  sessionId?: string;
  currentSegmentId?: string;
  currentOrdinal: number;
  segmentOffsetMs: number;
  status: PlaybackStatus;
  playbackRate: number;
  voicePresetId?: string;
  completed: boolean;
  /** 文章历史的逻辑隐藏标记；不影响文章与断点续播记录。 */
  historyHidden?: boolean;
  updatedAt: number;
}

export interface AudioCacheMeta {
  cacheKey: string;
  byteSize: number;
  lastUsedAt: number;
}

export interface SegmentHistoryEntry {
  id: string;
  articleId: string;
  articleTitle: string;
  segmentId?: string;
  ordinal: number;
  text: string;
  cacheKey: string;
  voicePresetId: string;
  voiceId?: string;
  speedFactor?: number;
  playedAt: number;
}

export type JobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled" | "interrupted";

export interface SynthesisJob {
  id: string;
  articleId: string;
  segmentId: string;
  playbackSessionId?: string;
  providerId: string;
  voicePresetId: string;
  cacheKey: string;
  status: JobStatus;
  priority: number;
  attempts: number;
  errorCode?: string;
  errorMessage?: string;
  latencyMs?: number;
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
}

export class ReaderDatabase extends Dexie {
  providers!: EntityTable<ProviderConfig, "id">;
  voicePresets!: EntityTable<VoicePreset, "id">;
  referenceAssets!: EntityTable<ReferenceAsset, "id">;
  articles!: EntityTable<Article, "id">;
  articleSegments!: EntityTable<ArticleSegment, "id">;
  audioCache!: EntityTable<AudioCacheRecord, "cacheKey">;
  audioCacheMeta!: EntityTable<AudioCacheMeta, "cacheKey">;
  playbackStates!: EntityTable<PlaybackState, "articleId">;
  synthesisJobs!: EntityTable<SynthesisJob, "id">;
  segmentHistory!: EntityTable<SegmentHistoryEntry, "id">;

  constructor() {
    super("gpt-sovits-reader");
    this.version(1).stores({
      providers: "id, type, updatedAt",
      voicePresets: "id, providerId, updatedAt",
      referenceAssets: "id, sha256, lastUsedAt",
      articles: "id, sourceUrl, contentHash, lastOpenedAt, [sourceUrl+contentHash]",
      articleSegments: "id, articleId, [articleId+ordinal], textHash",
      audioCache: "cacheKey, textHash, lastUsedAt, byteSize, [voicePresetId+voicePresetRevision]",
      playbackStates: "articleId, status, updatedAt",
      synthesisJobs:
        "id, articleId, segmentId, playbackSessionId, status, cacheKey, [status+priority]",
    });
    this.version(2)
      .stores({
        audioCacheMeta: "cacheKey, lastUsedAt, byteSize",
      })
      .upgrade(async (transaction) => {
        // 回填轻量元数据，避免 LRU 统计时把全部音频 Blob 读入内存。
        const records = (await transaction.table("audioCache").toArray()) as AudioCacheRecord[];
        if (!records.length) return;
        await transaction.table("audioCacheMeta").bulkPut(
          records.map((record) => ({
            cacheKey: record.cacheKey,
            byteSize: record.byteSize,
            lastUsedAt: record.lastUsedAt,
          })),
        );
      });
    this.version(3).stores({
      segmentHistory: "id, playedAt, articleId, [articleId+ordinal]",
    });
    // historyHidden 不需要索引；复用已有索引，避免无意义的整表升级。
  }
}

export const db = new ReaderDatabase();
