import { getActiveConfiguration, getConfiguration } from "@/storage/repositories/preset-repository";
import { markJob, saveJob } from "@/storage/repositories/audio-repository";
import { getProvider } from "@/providers/registry";
import { getCachedAudio, putCachedAudio } from "@/core/cache/audio-cache";
import { createCacheKey } from "@/core/cache/cache-key";
import { evictLeastRecentlyUsed } from "@/core/cache/eviction-policy";
import { withRetry } from "@/core/queue/retry-policy";
import { sha256 } from "@/core/segmentation/fingerprint";
import { getSettings } from "@/services/settings-service";
import { AppError, toErrorSummary } from "@/utils/errors";
import { logger } from "@/utils/logger";

const EVICTION_CHECK_INTERVAL_MS = 15_000;
let lastEvictionCheck = 0;

/** 同一 SW 内按会话保存已合成键，停止/换文章时释放整组，避免 LRU 误删当前会话。 */
const sessionCacheKeys = new Map<string, Set<string>>();

export function retainSessionCacheKeys(
  playbackSessionId: string | undefined,
  cacheKeys: string[],
): void {
  if (!playbackSessionId) return;
  let keys = sessionCacheKeys.get(playbackSessionId);
  if (!keys) {
    keys = new Set<string>();
    sessionCacheKeys.set(playbackSessionId, keys);
  }
  for (const key of cacheKeys) keys.add(key);
}

export function releaseSessionCacheKeys(playbackSessionId: string | undefined): void {
  if (playbackSessionId) sessionCacheKeys.delete(playbackSessionId);
}

function evictInBackground(): void {
  const now = Date.now();
  if (now - lastEvictionCheck < EVICTION_CHECK_INTERVAL_MS) return;
  lastEvictionCheck = now;
  void (async () => {
    const settings = await getSettings();
    const protectedKeys = new Set<string>();
    for (const keys of sessionCacheKeys.values()) {
      for (const key of keys) protectedKeys.add(key);
    }
    await evictLeastRecentlyUsed(settings.cacheLimitBytes, protectedKeys);
  })().catch((error) => logger.error("音频缓存清理失败", error));
}

export interface SynthesisContext {
  articleId?: string;
  segmentId?: string;
  playbackSessionId?: string;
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
  if (cached) {
    retainSessionCacheKeys(context?.playbackSessionId, [cacheKey]);
    return { cacheKey, cached: true };
  }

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
      (attempts) => {
        if (job) void markJob(job.id, { attempts }).catch(() => undefined);
      },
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
    retainSessionCacheKeys(context?.playbackSessionId, [cacheKey]);
    evictInBackground();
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
