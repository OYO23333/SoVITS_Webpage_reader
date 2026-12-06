import { deleteCachedAudio, putCachedAudio } from "@/core/cache/audio-cache";
import { createVoiceTestCacheKey } from "@/core/cache/voice-test-key";
import { PROTOCOL_VERSION } from "@/messaging/protocol";
import { ensureOffscreen } from "@/services/offscreen-service";
import { getProvider } from "@/providers/registry";
import type { ProviderConfig, VoicePreset } from "@/types/provider";

export async function testVoice(provider: ProviderConfig, preset: VoicePreset) {
  const result = await getProvider(provider.type).testConnection(provider, preset);
  if (!result.ok || !result.audio) return result;

  const cacheKey = createVoiceTestCacheKey(crypto.randomUUID());
  const now = Date.now();
  await putCachedAudio({
    cacheKey,
    providerId: provider.id,
    voicePresetId: preset.id,
    voicePresetRevision: preset.revision,
    ...result.audio,
    createdAt: now,
    lastUsedAt: now,
    useCount: 0,
  });

  try {
    await ensureOffscreen();
    // 试听由 Offscreen 的独立 Audio 播放，不占用文章播放器，也不打断当前朗读。
    await chrome.runtime.sendMessage({
      protocolVersion: PROTOCOL_VERSION,
      type: "offscreen/voice-test",
      requestId: crypto.randomUUID(),
      payload: { cacheKey },
    });
  } catch (error) {
    await deleteCachedAudio(cacheKey).catch(() => undefined);
    throw error;
  }
  return result;
}
