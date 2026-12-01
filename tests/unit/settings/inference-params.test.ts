import { describe, expect, it } from "vitest";
import {
  DEFAULT_INFERENCE_PARAMS,
  normalizeInferenceParams,
  normalizePresetForSave,
  normalizeSplitMethod,
  normalizeTextLanguage,
} from "@/core/settings/inference-params";
import type { VoicePreset } from "@/types/provider";

const PRESET: VoicePreset = {
  id: "preset",
  providerId: "provider",
  name: "测试",
  textLanguage: "zh",
  promptText: "",
  promptLanguage: "zh",
  referenceMode: "server-path",
  inferenceParams: {},
  revision: 1,
};

describe("合成参数规范化", () => {
  it("缺失参数回落到默认值", () => {
    expect(normalizeInferenceParams(undefined)).toEqual(DEFAULT_INFERENCE_PARAMS);
  });

  it("越界与 NaN 被夹取", () => {
    expect(
      normalizeInferenceParams({
        topK: 999,
        topP: -1,
        temperature: 9,
        speedFactor: 0.1,
      }),
    ).toMatchObject({ topK: 100, topP: 0, temperature: 2, speedFactor: 0.5 });

    expect(normalizeInferenceParams({ speedFactor: Number.NaN }).speedFactor).toBe(1);
    expect(normalizeInferenceParams({ topK: 0 }).topK).toBe(1);
  });

  it("未知语言与切分方式回落到默认", () => {
    expect(normalizeTextLanguage("xx")).toBe("zh");
    expect(normalizeTextLanguage("auto")).toBe("auto");
    expect(normalizeSplitMethod("cut9")).toBe("cut5");
    expect(normalizeSplitMethod("cut2")).toBe("cut2");
  });

  it("保存前同时规范化语言和推理参数", () => {
    const normalized = normalizePresetForSave({
      ...PRESET,
      textLanguage: "bad",
      promptLanguage: "ja",
      inferenceParams: { speedFactor: 3 },
    });
    expect(normalized.textLanguage).toBe("zh");
    expect(normalized.promptLanguage).toBe("ja");
    expect(normalized.inferenceParams.speedFactor).toBe(2);
  });
});
