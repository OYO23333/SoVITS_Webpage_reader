import type { VoicePreset } from "@/types/provider";
import { normalizePresetForSave } from "@/core/settings/inference-params";

/**
 * 参与缓存键的合成字段；显示名与 revision 自身不参与比较。
 * 字段顺序固定，便于直接用 JSON 比较两次保存的差异。
 */
function synthesisFields(preset: VoicePreset) {
  const normalized = normalizePresetForSave(preset);
  return {
    id: normalized.id,
    providerId: normalized.providerId,
    textLanguage: normalized.textLanguage,
    promptLanguage: normalized.promptLanguage,
    promptText: normalized.promptText,
    referenceMode: normalized.referenceMode,
    referenceAssetId: normalized.referenceAssetId ?? "",
    promptAudioPath: normalized.promptAudioPath ?? "",
    auxReferencePaths: normalized.auxReferencePaths ?? [],
    gptWeight: normalized.gptWeight ?? "",
    sovitsWeight: normalized.sovitsWeight ?? "",
    voiceId: normalized.voiceId ?? "",
    voiceName: normalized.voiceName ?? "",
    inferenceParams: normalized.inferenceParams,
  };
}

export function isSameSynthesisPreset(a: VoicePreset, b: VoicePreset): boolean {
  return JSON.stringify(synthesisFields(a)) === JSON.stringify(synthesisFields(b));
}

/**
 * revision 参与缓存键：只有合成字段真的变了才递增。
 * 无条件递增会让每次点“保存配置”都作废整篇文章的音频缓存。
 */
export function nextPresetRevision(saved: VoicePreset | undefined, next: VoicePreset): number {
  if (!saved) return next.revision;
  if (isSameSynthesisPreset(saved, next)) return saved.revision;
  return Math.max(saved.revision, next.revision) + 1;
}
