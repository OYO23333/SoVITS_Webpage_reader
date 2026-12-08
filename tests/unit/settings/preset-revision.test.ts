import { describe, expect, it } from "vitest";
import { isSameSynthesisPreset, nextPresetRevision } from "@/core/settings/preset-revision";
import type { VoicePreset } from "@/types/provider";

const PRESET: VoicePreset = {
  id: "preset",
  providerId: "provider",
  name: "默认声音",
  textLanguage: "zh",
  promptText: "",
  promptLanguage: "zh",
  referenceMode: "server-path",
  promptAudioPath: "",
  voiceId: "run_v1",
  voiceName: "run",
  inferenceParams: { speedFactor: 1 },
  revision: 3,
};

describe("预设 revision", () => {
  it("没有已保存预设时保持原 revision", () => {
    expect(nextPresetRevision(undefined, PRESET)).toBe(3);
  });

  it("只改显示名或等价参数时不递增", () => {
    const saved = { ...PRESET };
    const renamed = { ...PRESET, name: "另一个名字" };
    expect(isSameSynthesisPreset(saved, renamed)).toBe(true);
    expect(nextPresetRevision(saved, renamed)).toBe(3);

    // speedFactor 1 与缺省值等价，规范化后不应算作变化。
    const equivalent = { ...PRESET, inferenceParams: {} };
    expect(nextPresetRevision(saved, equivalent)).toBe(3);
  });

  it("合成字段变化时递增", () => {
    const saved = { ...PRESET };
    expect(nextPresetRevision(saved, { ...PRESET, voiceId: "run_v2", voiceName: "run2" })).toBe(4);
    expect(nextPresetRevision(saved, { ...PRESET, inferenceParams: { speedFactor: 1.5 } })).toBe(4);
    expect(nextPresetRevision(saved, { ...PRESET, promptText: "参考文本" })).toBe(4);
    expect(nextPresetRevision(saved, { ...PRESET, referenceMode: "asset" })).toBe(4);
    expect(nextPresetRevision(saved, { ...PRESET, auxReferencePaths: ["D:\\aux.wav"] })).toBe(4);
    expect(nextPresetRevision(saved, { ...PRESET, inferenceParams: { seed: 42 } })).toBe(4);
  });

  it("递增结果不会低于已有 revision", () => {
    const saved = { ...PRESET, revision: 2 };
    const next = { ...PRESET, revision: 5, voiceId: "run_v2" };
    expect(nextPresetRevision(saved, next)).toBe(6);
  });
});
