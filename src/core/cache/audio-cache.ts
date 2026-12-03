import { db } from "@/storage/db";
import type { AudioCacheRecord, SynthesizeResult } from "@/types/audio";
import { sha256 } from "@/core/segmentation/fingerprint";

export async function getCachedAudio(cacheKey: string): Promise<SynthesizeResult | undefined> {
  return db.transaction("rw", [db.audioCache, db.audioCacheMeta], async () => {
    const record = await db.audioCache.get(cacheKey);
    if (!record) return undefined;
    const now = Date.now();
    await db.audioCache.update(cacheKey, { lastUsedAt: now, useCount: record.useCount + 1 });
    await db.audioCacheMeta.put({ cacheKey, byteSize: record.byteSize, lastUsedAt: now });
    return {
      blob: record.blob,
      mimeType: record.mimeType,
      byteSize: record.byteSize,
      ...(record.durationMs !== undefined ? { durationMs: record.durationMs } : {}),
      ...(record.sampleRate !== undefined ? { sampleRate: record.sampleRate } : {}),
    };
  });
}

export async function putCachedAudio(record: AudioCacheRecord): Promise<void> {
  await db.transaction("rw", [db.audioCache, db.audioCacheMeta], async () => {
    await db.audioCache.put(record);
    await db.audioCacheMeta.put({
      cacheKey: record.cacheKey,
      byteSize: record.byteSize,
      lastUsedAt: record.lastUsedAt,
    });
  });
}

export async function deleteCachedAudio(cacheKey: string): Promise<void> {
  await db.transaction("rw", [db.audioCache, db.audioCacheMeta], async () => {
    await db.audioCache.delete(cacheKey);
    await db.audioCacheMeta.delete(cacheKey);
  });
}

export async function clearAudioCache(): Promise<void> {
  await db.transaction("rw", [db.audioCache, db.audioCacheMeta], async () => {
    await db.audioCache.clear();
    await db.audioCacheMeta.clear();
  });
}

export async function getCacheUsage(): Promise<number> {
  return (await db.audioCacheMeta.toArray()).reduce((sum, item) => sum + item.byteSize, 0);
}

/** 仅供恢复播放判断，不把音频 Blob 读入 Service Worker 内存。 */
export async function hasCachedAudio(cacheKey: string): Promise<boolean> {
  return (await db.audioCache.get(cacheKey)) !== undefined;
}

export { sha256 };
