import type { ProviderConfig, VoicePreset } from "@/types/provider";
import { fingerprint } from "@/core/segmentation/fingerprint";
import { SEGMENTER_VERSION } from "@/core/segmentation/constants";
import { normalizeText } from "@/core/segmentation/normalize";

export async function createCacheKey(provider: ProviderConfig, preset: VoicePreset, text: string) {
  const request = {
    providerType: provider.type,
    apiProfile: provider.apiProfile,
    normalizedText: normalizeText(text),
    voicePresetId: preset.id,
    voicePresetRevision: preset.revision,
    textLanguage: preset.textLanguage,
    promptLanguage: preset.promptLanguage,
    promptText: preset.promptText,
    voiceId: preset.voiceId,
    voiceName: preset.voiceName,
    referenceAudioHash:
      preset.referenceMode === "server-path" ? preset.promptAudioPath : preset.referenceAssetId,
    gptWeight: preset.gptWeight,
    sovitsWeight: preset.sovitsWeight,
    inferenceParams: preset.inferenceParams,
    segmenterVersion: SEGMENTER_VERSION,
  };
  const requestFingerprint = await fingerprint(request);
  return {
    cacheKey: await fingerprint({ cacheVersion: 1, requestFingerprint }),
    requestFingerprint,
  };
}
