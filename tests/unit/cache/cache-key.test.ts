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

describe("音频缓存键", () => {
  it("相同配置和文本得到稳定键", async () => {
    const first = await createCacheKey(provider, preset, "你好。");
    const second = await createCacheKey(provider, preset, "你好。");
    expect(second.cacheKey).toBe(first.cacheKey);
  });

  it("语速、角色或预设修订变化都会使键失效", async () => {
    const base = await createCacheKey(provider, preset, "你好。");
    const faster = await createCacheKey(
      provider,
      { ...preset, inferenceParams: { speedFactor: 1.5 } },
      "你好。",
    );
    const otherVoice = await createCacheKey(provider, { ...preset, voiceId: "other" }, "你好。");
    const revised = await createCacheKey(provider, { ...preset, revision: 2 }, "你好。");
    const auxiliary = await createCacheKey(
      provider,
      { ...preset, auxReferencePaths: ["D:\\aux.wav"] },
      "你好。",
    );
    const seeded = await createCacheKey(
      provider,
      { ...preset, inferenceParams: { seed: 42 } },
      "你好。",
    );
    expect(faster.cacheKey).not.toBe(base.cacheKey);
    expect(auxiliary.cacheKey).not.toBe(base.cacheKey);
    expect(seeded.cacheKey).not.toBe(base.cacheKey);
    expect(otherVoice.cacheKey).not.toBe(base.cacheKey);
    expect(revised.cacheKey).not.toBe(base.cacheKey);
  });

  it("服务地址变化会使键失效，尾斜杠差异不会", async () => {
    const base = await createCacheKey(provider, preset, "你好。");
    const otherHost = await createCacheKey(
      { ...provider, baseUrl: "http://127.0.0.1:9882/v1" },
      preset,
      "你好。",
    );
    const trailingSlash = await createCacheKey(
      { ...provider, baseUrl: "http://127.0.0.1:9881/v1/" },
      preset,
      "你好。",
    );
    expect(otherHost.cacheKey).not.toBe(base.cacheKey);
    expect(trailingSlash.cacheKey).toBe(base.cacheKey);
  });

  it("大小写、默认端口和多个尾斜杠的等价地址产生相同键", async () => {
    const equivalent = await createCacheKey(
      { ...provider, baseUrl: "HTTP://EXAMPLE.COM:80/v1///" },
      preset,
      "你好。",
    );
    const httpDefault = await createCacheKey(
      { ...provider, baseUrl: "http://example.com/v1" },
      preset,
      "你好。",
    );
    expect(equivalent.cacheKey).toBe(httpDefault.cacheKey);
  });
});
