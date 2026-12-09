import type { ProviderConfig, VoicePreset } from "@/types/provider";
import { fingerprint } from "@/core/segmentation/fingerprint";
import { SEGMENTER_VERSION } from "@/core/segmentation/constants";
import { normalizeText } from "@/core/segmentation/normalize";
import { canonicalizeBaseUrl } from "@/core/settings/base-url";

/** 缓存键算法版本。指纹字段或编码方式变化时必须递增，让旧键自然失效。 */
// v4：api_v2 新增辅助参考音频、采样与合成参数。
const CACHE_VERSION = 4;

export async function createCacheKey(
  provider: ProviderConfig,
  preset: VoicePreset,
  text: string,
  pageIndex?: number,
) {
  // 只做一次 SHA-256：cacheVersion 与全部指纹字段进同一个对象，
  // 之前「先指纹 request、再指纹 requestFingerprint」每句多算一次哈希。
  // pageIndex 是可选维度：只有 PDF 分句传入时才参与哈希，旧调用保持逐字符兼容。
  const request = {
    cacheVersion: CACHE_VERSION,
    providerType: provider.type,
    providerBaseUrl: canonicalizeBaseUrl(provider.baseUrl),
    apiProfile: provider.apiProfile,
    normalizedText: normalizeText(text),
    voicePresetId: preset.id,
    voicePresetRevision: preset.revision,
    textLanguage: preset.textLanguage,
    promptLanguage: preset.promptLanguage,
    promptText: preset.promptText,
    auxReferencePaths: preset.auxReferencePaths ?? [],
    voiceId: preset.voiceId,
    voiceName: preset.voiceName,
    referenceAudioHash:
      preset.referenceMode === "server-path" ? preset.promptAudioPath : preset.referenceAssetId,
    gptWeight: preset.gptWeight,
    sovitsWeight: preset.sovitsWeight,
    inferenceParams: preset.inferenceParams,
    segmenterVersion: SEGMENTER_VERSION,
    ...(pageIndex === undefined ? {} : { pageIndex }),
  };
  const cacheKey = await fingerprint(request);
  return { cacheKey, requestFingerprint: cacheKey };
}
