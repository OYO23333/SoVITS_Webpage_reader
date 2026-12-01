import { db } from "@/storage/db";
import { ensureOffscreen } from "@/services/offscreen-service";
import { getProvider } from "@/providers/registry";
import type { ProviderConfig, VoicePreset } from "@/types/provider";

export async function testVoice(provider: ProviderConfig, preset: VoicePreset) {
  const result = await getProvider(provider.type).testConnection(provider, preset);
  if (!result.ok || !result.audio) return result;

  const cacheKey = `voice-test:${crypto.randomUUID()}`;
  await db.audioCache.put({
    cacheKey,
    providerId: provider.id,
    voicePresetId: preset.id,
    voicePresetRevision: preset.revision,
    textHash: "connection-test",
    requestFingerprint: cacheKey,
    ...result.audio,
    createdAt: Date.now(),
    lastUsedAt: Date.now(),
    useCount: 0,
  });
  await db.audioCacheMeta.put({
    cacheKey,
    byteSize: result.audio.byteSize,
    lastUsedAt: Date.now(),
  });

  try {
    await ensureOffscreen();
    // 试听由 Offscreen 的独立 Audio 播放，不占用文章播放器，也不打断当前朗读。
    await chrome.runtime.sendMessage({
      protocolVersion: 1,
      type: "offscreen/voice-test",
      requestId: crypto.randomUUID(),
      payload: { cacheKey },
    });
  } catch (error) {
    await db.audioCache.delete(cacheKey).catch(() => undefined);
    await db.audioCacheMeta.delete(cacheKey).catch(() => undefined);
    throw error;
  }
  return result;
}
