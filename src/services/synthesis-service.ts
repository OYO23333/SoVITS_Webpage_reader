import { getActiveConfiguration, getConfiguration } from "@/storage/repositories/preset-repository";
import { markJob, saveJob } from "@/storage/repositories/audio-repository";
import { getProvider } from "@/providers/registry";
import { getCachedAudio, getCacheUsage, putCachedAudio } from "@/core/cache/audio-cache";
import { createCacheKey } from "@/core/cache/cache-key";
import { evictLeastRecentlyUsed } from "@/core/cache/eviction-policy";
import { withRetry } from "@/core/queue/retry-policy";
import { sha256 } from "@/core/segmentation/fingerprint";
import { getSettings } from "@/services/settings-service";
import { AppError, toErrorSummary } from "@/utils/errors";
import { logger } from "@/utils/logger";

const EVICTION_CHECK_INTERVAL_MS = 15_000;
let lastEvictionCheck = 0;

export interface SynthesisContext {
  articleId?: string;
  segmentId?: string;
  playbackSessionId?: string;
}

async function maybeEvictCache(protectedKey: string): Promise<void> {
  const now = Date.now();
  if (now - lastEvictionCheck < EVICTION_CHECK_INTERVAL_MS) return;
  lastEvictionCheck = now;
  try {
    const [settings, usage] = await Promise.all([getSettings(), getCacheUsage()]);
    if (usage <= settings.cacheLimitBytes) return;
    await evictLeastRecentlyUsed(settings.cacheLimitBytes, new Set([protectedKey]));
  } catch (error) {
    logger.error("音频缓存清理失败", error);
  }
}

export async function synthesizeSegment(
  text: string,
  signal: AbortSignal,
  ids?: { providerId: string; voicePresetId: string },
  context?: SynthesisContext,
) {
  const { provider, preset } = ids
    ? await getConfiguration(ids.providerId, ids.voicePresetId)
    : await getActiveConfiguration();
  const { cacheKey, requestFingerprint } = await createCacheKey(provider, preset, text);
  const cached = await getCachedAudio(cacheKey);
  if (cached) return { cacheKey, cached: true };

  const startedAt = Date.now();
  const job =
    context?.articleId && context.segmentId
      ? await saveJob({
          articleId: context.articleId,
          segmentId: context.segmentId,
          ...(context.playbackSessionId ? { playbackSessionId: context.playbackSessionId } : {}),
          providerId: provider.id,
          voicePresetId: preset.id,
          cacheKey,
          status: "running",
          priority: 0,
          startedAt,
        }).catch(() => undefined)
      : undefined;

  try {
    const audio = await withRetry(
      () => getProvider(provider.type).synthesize({ provider, preset, text, signal }),
      signal,
    );
    signal.throwIfAborted();
    await putCachedAudio({
      cacheKey,
      providerId: provider.id,
      voicePresetId: preset.id,
      voicePresetRevision: preset.revision,
      textHash: await sha256(text),
      requestFingerprint,
      ...audio,
      createdAt: Date.now(),
      lastUsedAt: Date.now(),
      useCount: 0,
    });
    if (job) {
      await markJob(job.id, {
        status: "succeeded",
        finishedAt: Date.now(),
        latencyMs: Date.now() - startedAt,
      }).catch(() => undefined);
    }
    void maybeEvictCache(cacheKey);
    return { cacheKey, cached: false };
  } catch (error) {
    if (job) {
      await markJob(job.id, {
        status: signal.aborted ? "cancelled" : "failed",
        finishedAt: Date.now(),
        latencyMs: Date.now() - startedAt,
        ...(error instanceof AppError ? { errorCode: error.code } : {}),
        errorMessage: toErrorSummary(error),
      }).catch(() => undefined);
    }
    throw error;
  }
}
