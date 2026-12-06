/**
 * 试听缓存键前缀。
 * Offscreen 只允许读取和删除该前缀的键，避免任意 cacheKey 命中文章音频缓存
 * 或在播放结束时把文章音频删掉。
 */
export const VOICE_TEST_CACHE_PREFIX = "voice-test:";

export function createVoiceTestCacheKey(randomId: string): string {
  return `${VOICE_TEST_CACHE_PREFIX}${randomId}`;
}

export function isVoiceTestCacheKey(cacheKey: unknown): cacheKey is string {
  return typeof cacheKey === "string" && cacheKey.startsWith(VOICE_TEST_CACHE_PREFIX);
}
