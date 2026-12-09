import type { ArticleSegment } from "@/types/article";
import type { ProviderConfig, VoicePreset } from "@/types/provider";
import { createCacheKey } from "@/core/cache/cache-key";
import { hasCachedAudio } from "@/core/cache/audio-cache";

/** 与分段哈希保持一致，避免一次打开全篇造成大量并发 IndexedDB 查询。 */
const SCAN_CONCURRENCY = 8;

/**
 * 全篇按缓存键检查「已就绪」的句：重新朗读时前几遍合成的音频仍在缓存里，
 * 不能只统计本次会话新合成/预取成功的句，否则进度填充永远不满。
 * 只查 audioCacheMeta 轻量表，不把音频 Blob 读进 Service Worker。
 */
export async function scanCachedSegments(
  segments: ArticleSegment[],
  provider: ProviderConfig,
  preset: VoicePreset,
  isCurrent: () => boolean,
): Promise<number[]> {
  const ready: number[] = [];
  for (let start = 0; start < segments.length; start += SCAN_CONCURRENCY) {
    if (!isCurrent()) return ready;
    const batch = segments.slice(start, start + SCAN_CONCURRENCY);
    const hits = await Promise.all(
      batch.map(async (segment) => {
        const { cacheKey } = await createCacheKey(
          provider,
          preset,
          segment.normalizedText,
          segment.sourceLocator?.pageIndex,
        );
        return (await hasCachedAudio(cacheKey)) ? segment.ordinal : -1;
      }),
    );
    for (const ordinal of hits) {
      if (ordinal >= 0) ready.push(ordinal);
    }
  }
  return ready;
}
