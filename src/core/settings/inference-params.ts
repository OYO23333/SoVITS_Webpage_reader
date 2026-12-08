import type { InferenceParams, VoicePreset } from "@/types/provider";

export const TEXT_LANGUAGES = ["auto", "zh", "ja", "en", "ko", "yue"] as const;
export type TextLanguage = (typeof TEXT_LANGUAGES)[number];

export const TEXT_SPLIT_METHODS = ["cut0", "cut1", "cut2", "cut3", "cut4", "cut5"] as const;
export type TextSplitMethod = (typeof TEXT_SPLIT_METHODS)[number];

export const DEFAULT_TEXT_LANGUAGE: TextLanguage = "zh";
export const DEFAULT_INFERENCE_PARAMS = {
  textSplitMethod: "cut5",
  topK: 15,
  topP: 1,
  temperature: 1,
  repetitionPenalty: 1.35,
  sampleSteps: 32,
  seed: -1,
  fragmentInterval: 0.3,
  superSampling: false,
  speedFactor: 1,
} as const satisfies Required<InferenceParams>;

const SPEED_RANGE = { min: 0.5, max: 2, fallback: 1 } as const;
const TOP_K_RANGE = { min: 1, max: 100, fallback: 15 } as const;
const TOP_P_RANGE = { min: 0, max: 1, fallback: 1 } as const;
const TEMPERATURE_RANGE = { min: 0, max: 2, fallback: 1 } as const;
const REPETITION_PENALTY_RANGE = { min: 1, max: 2, fallback: 1.35 } as const;
const SAMPLE_STEPS_RANGE = { min: 4, max: 64, fallback: 32 } as const;
const SEED_RANGE = { min: -1, max: 2_147_483_647, fallback: -1 } as const;
const FRAGMENT_INTERVAL_RANGE = { min: 0, max: 1, fallback: 0.3 } as const;

function clampNumber(
  value: number | undefined,
  range: { min: number; max: number; fallback: number },
): number {
  if (value === undefined || !Number.isFinite(value)) return range.fallback;
  return Math.min(range.max, Math.max(range.min, value));
}

export function normalizeTextLanguage(value: string | undefined): TextLanguage {
  return TEXT_LANGUAGES.includes(value as TextLanguage)
    ? (value as TextLanguage)
    : DEFAULT_TEXT_LANGUAGE;
}

export function normalizeSplitMethod(value: string | undefined): TextSplitMethod {
  return TEXT_SPLIT_METHODS.includes(value as TextSplitMethod)
    ? (value as TextSplitMethod)
    : DEFAULT_INFERENCE_PARAMS.textSplitMethod;
}

/** 保存前统一夹取参数，避免设置页传入 NaN、0 或越界值污染缓存键。 */
export function normalizeInferenceParams(value: InferenceParams | undefined): InferenceParams {
  return {
    textSplitMethod: normalizeSplitMethod(value?.textSplitMethod),
    topK: Math.round(clampNumber(value?.topK, TOP_K_RANGE)),
    topP: clampNumber(value?.topP, TOP_P_RANGE),
    temperature: clampNumber(value?.temperature, TEMPERATURE_RANGE),
    repetitionPenalty: clampNumber(value?.repetitionPenalty, REPETITION_PENALTY_RANGE),
    sampleSteps: Math.round(clampNumber(value?.sampleSteps, SAMPLE_STEPS_RANGE)),
    seed: Math.round(clampNumber(value?.seed, SEED_RANGE)),
    fragmentInterval: clampNumber(value?.fragmentInterval, FRAGMENT_INTERVAL_RANGE),
    superSampling: value?.superSampling === true,
    speedFactor: clampNumber(value?.speedFactor, SPEED_RANGE),
  };
}

export function normalizePresetForSave(preset: VoicePreset): VoicePreset {
  return {
    ...preset,
    textLanguage: normalizeTextLanguage(preset.textLanguage),
    promptLanguage: normalizeTextLanguage(preset.promptLanguage),
    auxReferencePaths: [
      ...new Set((preset.auxReferencePaths ?? []).map((path) => path.trim()).filter(Boolean)),
    ],
    inferenceParams: normalizeInferenceParams(preset.inferenceParams),
  };
}
