import type { VoicePreset } from "@/types/provider";
import { AppError } from "@/utils/errors";

/** Fabric OpenAI 兼容接口的模型 id 固定为 gpt-sovits（/v1/models 实测）。 */
export const FABRIC_MODEL_ID = "gpt-sovits";
/** 文档规定 input 最多 4096 个字符。 */
export const FABRIC_MAX_INPUT_CHARS = 4096;

function clampSpeed(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  return Math.min(2, Math.max(0.5, value));
}

/**
 * Fabric 的 POST /v1/audio/speech 只接受这些字段。
 * 参考音频与参考文本由 Fabric 按角色管理：使用合成页为该角色选中的主参考，
 * 未选择时用角色列表第一条。接口本身不接受 ref_audio_path/prompt_text。
 */
export function mapFabricSpeechRequest(text: string, preset: VoicePreset): Record<string, unknown> {
  const voice = preset.voiceId?.trim();
  if (!voice) {
    throw new AppError("VOICE_NOT_SELECTED", "尚未选择 Fabric 角色");
  }
  if (text.length > FABRIC_MAX_INPUT_CHARS) {
    throw new AppError(
      "TEXT_TOO_LONG",
      `单句文本 ${text.length} 字符，超过 Fabric 上限 ${FABRIC_MAX_INPUT_CHARS}`,
    );
  }

  const speed = clampSpeed(preset.inferenceParams.speedFactor);
  return {
    model: FABRIC_MODEL_ID,
    voice,
    input: text,
    // 浏览器端只接受 WAV 基线，因此显式覆盖 Fabric 的 mp3 默认值。
    response_format: "wav",
    ...(speed !== undefined ? { speed } : {}),
  };
}

/**
 * api_v2 示例映射。实际部署若不是该 Profile，请在此新增映射，不要扩散到队列/UI。
 * mediaType 使用已验证基线 wav；参考上传和权重接口需另行验证。
 */
export function mapSynthesizeRequest(text: string, preset: VoicePreset): Record<string, unknown> {
  if (preset.referenceMode !== "server-path" || !preset.promptAudioPath) {
    throw new Error("当前 Profile 需要 GPT-SoVITS 服务端可访问的参考音频路径。");
  }
  return {
    text,
    text_lang: preset.textLanguage,
    ref_audio_path: preset.promptAudioPath,
    prompt_text: preset.promptText,
    prompt_lang: preset.promptLanguage,
    text_split_method: preset.inferenceParams.textSplitMethod ?? "cut5",
    top_k: preset.inferenceParams.topK ?? 15,
    top_p: preset.inferenceParams.topP ?? 1,
    temperature: preset.inferenceParams.temperature ?? 1,
    aux_ref_audio_paths: preset.auxReferencePaths ?? [],
    repetition_penalty: preset.inferenceParams.repetitionPenalty ?? 1.35,
    sample_steps: preset.inferenceParams.sampleSteps ?? 32,
    seed: preset.inferenceParams.seed ?? -1,
    fragment_interval: preset.inferenceParams.fragmentInterval ?? 0.3,
    super_sampling: preset.inferenceParams.superSampling ?? false,
    speed_factor: preset.inferenceParams.speedFactor ?? 1,
    media_type: "wav",
    streaming_mode: false,
  };
}
