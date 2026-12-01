import type { VoicePreset } from "@/types/provider";

/** 权重接口依部署而异。当前明确拒绝未验证的隐式切换，避免用错音色。 */
export function assertWeightsSupported(preset: VoicePreset): void {
  if (preset.gptWeight || preset.sovitsWeight) {
    throw new Error("自动权重切换尚未接入实际部署；请先让服务加载目标权重，再留空这两个字段。");
  }
}
