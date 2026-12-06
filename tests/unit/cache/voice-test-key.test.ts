import { describe, expect, it } from "vitest";
import {
  createVoiceTestCacheKey,
  isVoiceTestCacheKey,
  VOICE_TEST_CACHE_PREFIX,
} from "@/core/cache/voice-test-key";

describe("试听缓存键", () => {
  it("生成的键带 voice-test 前缀", () => {
    const key = createVoiceTestCacheKey("abc");
    expect(key).toBe(`${VOICE_TEST_CACHE_PREFIX}abc`);
    expect(isVoiceTestCacheKey(key)).toBe(true);
  });

  it("拒绝文章音频缓存键和非法输入", () => {
    expect(isVoiceTestCacheKey("article:hash")).toBe(false);
    expect(isVoiceTestCacheKey(undefined)).toBe(false);
    expect(isVoiceTestCacheKey(123)).toBe(false);
    // 前缀必须完整匹配，不能只包含。
    expect(isVoiceTestCacheKey("xvoice-test:abc")).toBe(false);
  });
});
