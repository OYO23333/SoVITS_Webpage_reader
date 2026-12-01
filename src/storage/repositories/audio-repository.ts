import { db } from "@/storage/db";
import type { AudioCacheRecord } from "@/types/audio";
import type { SynthesisJob } from "@/storage/schema";
import { createCacheKey } from "@/core/cache/cache-key";
import { getActiveConfiguration } from "./preset-repository";
import { createId } from "@/utils/id";

export async function markJob(id: string, patch: Partial<SynthesisJob>): Promise<void> {
  await db.synthesisJobs.update(id, patch);
}

export async function saveJob(
  input: Omit<SynthesisJob, "id" | "createdAt" | "attempts">,
): Promise<SynthesisJob> {
  const job: SynthesisJob = { ...input, id: createId("job"), attempts: 0, createdAt: Date.now() };
  await db.synthesisJobs.put(job);
  return job;
}

/**
 * 按当前 provider/preset 重新计算缓存键，不能只用 textHash 查询，
 * 否则同一句在不同音色下会命中错误音频。
 */
export async function findAudioBySegment(segmentId: string): Promise<AudioCacheRecord | undefined> {
  const segment = await db.articleSegments.get(segmentId);
  if (!segment) return undefined;
  const { provider, preset } = await getActiveConfiguration();
  const { cacheKey } = await createCacheKey(provider, preset, segment.normalizedText);
  return db.audioCache.get(cacheKey);
}
