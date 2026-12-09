import { describe, expect, it } from "vitest";
import { createCacheKey } from "@/core/cache/cache-key";
import type { ProviderConfig, VoicePreset } from "@/types/provider";

const provider: ProviderConfig = {
  id: "p",
  type: "gpt-sovits",
  name: "Fabric",
  baseUrl: "http://127.0.0.1:9881/v1",
  apiProfile: "gpt-sovits-fabric-v1",
  timeoutMs: 180_000,
};

const preset: VoicePreset = {
  id: "preset",
  providerId: "p",
  name: "默认",
  textLanguage: "zh",
  promptText: "",
  promptLanguage: "zh",
  referenceMode: "server-path",
  voiceId: "run_v1",
  voiceName: "run_v1",
  inferenceParams: { speedFactor: 1 },
  revision: 1,
};

describe("PDF 页码缓存键", () => {
  it("不传 pageIndex 时与 v4 基线逐字符一致", async () => {
    const result = await createCacheKey(provider, preset, "你好。");

    expect(result.cacheKey).toBe(
      "47f8860aaee652c1a8b0054183d92a89dfd92438b92728e34f83f4c467b9d93c",
    );
    expect(result.requestFingerprint).toBe(result.cacheKey);
  });

  it("不同页码产出不同键，页码不影响其他文本", async () => {
    const first = await createCacheKey(provider, preset, "同一句话。", 1);
    const second = await createCacheKey(provider, preset, "同一句话。", 2);

    expect(first.cacheKey).not.toBe(second.cacheKey);
    expect(first.cacheKey).not.toBe(
      (await createCacheKey(provider, preset, "同一句话。")).cacheKey,
    );
  });
});
