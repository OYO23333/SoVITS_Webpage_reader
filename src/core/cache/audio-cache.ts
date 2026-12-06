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

const removedCacheKeys = new Set<string>();
let cacheGeneration = 0;

export function getCacheGeneration(): number {
  return cacheGeneration;
}

/** 空缓存时 activeCacheKey 尚可能未更新，清空代次仍可阻断所有旧播放实例。 */
export function wasCacheGenerationCleared(generation: number): boolean {
  return generation < cacheGeneration;
}

export function wasCacheDeleted(cacheKey: string): boolean {
  return removedCacheKeys.has(cacheKey);
}

/** 单测关闭并重建数据库时同步清除进程内删除标记。 */
export function resetCacheDeletionMarkers(): void {
  removedCacheKeys.clear();
  cacheGeneration = 0;
}

export async function putCachedAudio(record: AudioCacheRecord): Promise<void> {
  await db.transaction("rw", [db.audioCache, db.audioCacheMeta], async () => {
    await db.audioCache.put(record);
    await db.audioCacheMeta.put({
      cacheKey: record.cacheKey,
      byteSize: record.byteSize,
      lastUsedAt: record.lastUsedAt,
    });
    // 重新写入与清除标记原子完成，覆盖同一键的在途删除不会撤销新缓存。
    removedCacheKeys.delete(record.cacheKey);
  });
}

export async function deleteCachedAudio(cacheKey: string): Promise<void> {
  await db.transaction("rw", [db.audioCache, db.audioCacheMeta], async () => {
    // 只标记这一个键。递增全局代次会让正在播放的其它句子也被判定为失效，
    // 例如试听结束清理自己的临时音频时，文章恢复会走慢路径重新合成。
    removedCacheKeys.add(cacheKey);
    await db.audioCache.delete(cacheKey);
    await db.audioCacheMeta.delete(cacheKey);
  });
}

export async function clearAudioCache(): Promise<void> {
  await db.transaction("rw", [db.audioCache, db.audioCacheMeta], async () => {
    cacheGeneration += 1;
    for (const key of await db.audioCache.toCollection().primaryKeys()) {
      removedCacheKeys.add(key);
    }
    await db.audioCache.clear();
    await db.audioCacheMeta.clear();
  });
}

export async function getCacheUsage(): Promise<number> {
  return (await db.audioCacheMeta.toArray()).reduce((sum, item) => sum + item.byteSize, 0);
}

/** 只查轻量元数据表，不把音频 Blob 读入 Service Worker 内存。 */
export async function hasCachedAudio(cacheKey: string): Promise<boolean> {
  return (await db.audioCacheMeta.get(cacheKey)) !== undefined;
}

export { sha256 };
