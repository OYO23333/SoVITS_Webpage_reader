import type { ArticleInput } from "@/types/article";
import type { InferenceParams, ProviderConfig, VoicePreset } from "@/types/provider";
import type { AppSettings } from "@/types/settings";
import type { MessageMap } from "./protocol";

/**
 * 消息发送方的身份分类。
 * extension-page：扩展自己的 HTML 页面（popup / workbench / options / offscreen）；
 * extension-context：扩展内部上下文（Service Worker / Offscreen 等非内容脚本来源）；
 * content-script：本扩展注入网页的内容脚本（sender.tab 存在且 URL 不是扩展页面）。
 */
export type SenderKind = "extension-page" | "extension-context" | "content-script";

const SOURCE_TYPES = ["page", "selection", "manual", "pdf"] as const;
const API_PROFILES = ["gpt-sovits-fabric-v1", "gpt-sovits-api-v2"] as const;
const REFERENCE_MODES = ["server-path", "asset"] as const;
const WORKBENCH_TABS = ["reader", "history", "settings"] as const;
const PLAYBACK_ACTIONS = ["pause", "resume", "stop", "next", "previous", "seek", "jump"] as const;
const OFFSCREEN_ACTIONS = ["pause", "resume", "stop"] as const;
const OFFSCREEN_EVENTS = ["ended", "error", "timeupdate"] as const;
const THEMES = ["light", "dark", "system"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value);
}

function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === "string";
}

function isOptionalNumber(value: unknown): value is number | undefined {
  return value === undefined || isFiniteNumber(value);
}

function isOptionalBoolean(value: unknown): value is boolean | undefined {
  return value === undefined || typeof value === "boolean";
}

function isOptionalRecord(value: unknown): value is Record<string, unknown> | undefined {
  return value === undefined || isRecord(value);
}

function isOptionalStringArray(value: unknown): value is string[] | undefined {
  return (
    value === undefined || (Array.isArray(value) && value.every((item) => typeof item === "string"))
  );
}

function isUndefined(value: unknown): value is undefined {
  return value === undefined;
}

function isOptionalPageOffsets(
  value: unknown,
): value is Array<{ pageNumber: number; startChar: number; endChar: number }> | undefined {
  return (
    value === undefined ||
    (Array.isArray(value) &&
      value.every(
        (item) =>
          isRecord(item) &&
          Number.isInteger(item.pageNumber) &&
          (item.pageNumber as number) >= 1 &&
          Number.isInteger(item.startChar) &&
          (item.startChar as number) >= 0 &&
          Number.isInteger(item.endChar) &&
          (item.endChar as number) >= (item.startChar as number),
      ))
  );
}

function isArticleInput(value: unknown): value is ArticleInput {
  if (!isRecord(value)) return false;
  return (
    isOneOf(value.sourceType, SOURCE_TYPES) &&
    isString(value.title) &&
    isString(value.text) &&
    isOptionalString(value.sourceUrl) &&
    isOptionalString(value.author) &&
    isOptionalString(value.language) &&
    isOptionalPageOffsets(value.pageOffsets) &&
    isOptionalRecord(value.extractionMeta)
  );
}

function isArticleGet(value: unknown): value is MessageMap["article/get"]["request"] {
  return isRecord(value) && isString(value.articleId);
}

function isWorkbenchOpen(value: unknown): value is MessageMap["workbench/open"]["request"] {
  if (!isRecord(value)) return false;
  return (
    isOptionalString(value.articleId) &&
    isOptionalNumber(value.tabId) &&
    (value.tab === undefined || isOneOf(value.tab, WORKBENCH_TABS))
  );
}

function isPlaybackStart(value: unknown): value is MessageMap["playback/start"]["request"] {
  if (!isRecord(value)) return false;
  return (
    isString(value.articleId) &&
    isOptionalNumber(value.startOrdinal) &&
    isOptionalNumber(value.tabId)
  );
}

function isPlaybackControl(value: unknown): value is MessageMap["playback/control"]["request"] {
  if (!isRecord(value)) return false;
  return isOneOf(value.action, PLAYBACK_ACTIONS) && isOptionalNumber(value.ordinal);
}

function isProviderConfig(value: unknown): value is ProviderConfig {
  if (!isRecord(value)) return false;
  return (
    isString(value.id) &&
    value.type === "gpt-sovits" &&
    isString(value.name) &&
    isString(value.baseUrl) &&
    isOneOf(value.apiProfile, API_PROFILES) &&
    isFiniteNumber(value.timeoutMs)
  );
}

function isInferenceParams(value: unknown): value is InferenceParams {
  if (!isRecord(value)) return false;
  return (
    isOptionalString(value.textSplitMethod) &&
    isOptionalNumber(value.topK) &&
    isOptionalNumber(value.topP) &&
    isOptionalNumber(value.temperature) &&
    isOptionalNumber(value.repetitionPenalty) &&
    isOptionalNumber(value.sampleSteps) &&
    isOptionalNumber(value.seed) &&
    isOptionalNumber(value.fragmentInterval) &&
    isOptionalBoolean(value.superSampling) &&
    isOptionalNumber(value.speedFactor)
  );
}

function isVoicePreset(value: unknown): value is VoicePreset {
  if (!isRecord(value)) return false;
  return (
    isString(value.id) &&
    isString(value.providerId) &&
    isString(value.name) &&
    isString(value.textLanguage) &&
    isString(value.promptText) &&
    isString(value.promptLanguage) &&
    isOneOf(value.referenceMode, REFERENCE_MODES) &&
    isOptionalString(value.referenceAssetId) &&
    isOptionalString(value.promptAudioPath) &&
    isOptionalStringArray(value.auxReferencePaths) &&
    isOptionalString(value.gptWeight) &&
    isOptionalString(value.sovitsWeight) &&
    isOptionalString(value.voiceId) &&
    isOptionalString(value.voiceName) &&
    isInferenceParams(value.inferenceParams) &&
    isFiniteNumber(value.revision)
  );
}

function isConfigPayload(
  value: unknown,
): value is { provider: ProviderConfig; preset: VoicePreset } {
  return isRecord(value) && isProviderConfig(value.provider) && isVoicePreset(value.preset);
}

function isConfigVoices(value: unknown): value is MessageMap["config/voices"]["request"] {
  return isRecord(value) && isProviderConfig(value.provider);
}

function isSettingsPatch(value: unknown): value is Partial<AppSettings> {
  if (!isRecord(value)) return false;
  return (
    isOptionalString(value.activeProviderId) &&
    isOptionalString(value.activeVoicePresetId) &&
    isOptionalNumber(value.playbackRate) &&
    isOptionalNumber(value.volume) &&
    isOptionalNumber(value.prefetchCount) &&
    isOptionalBoolean(value.autoScroll) &&
    isOptionalBoolean(value.autoPlay) &&
    isOptionalBoolean(value.highlightEnabled) &&
    isOptionalNumber(value.cacheLimitBytes) &&
    isOptionalNumber(value.historyLimit) &&
    (value.theme === undefined || isOneOf(value.theme, THEMES))
  );
}

function isHistoryQuery(value: unknown): value is MessageMap["history/articles"]["request"] {
  return isRecord(value) && isFiniteNumber(value.limit);
}

function isOffscreenPlay(value: unknown): value is MessageMap["offscreen/play"]["request"] {
  if (!isRecord(value)) return false;
  return (
    isString(value.cacheKey) &&
    isString(value.sessionId) &&
    isFiniteNumber(value.ordinal) &&
    isFiniteNumber(value.playbackRate) &&
    isFiniteNumber(value.volume) &&
    isBoolean(value.autoPlay) &&
    isOptionalNumber(value.offsetMs)
  );
}

function isOffscreenControl(value: unknown): value is MessageMap["offscreen/control"]["request"] {
  if (!isRecord(value)) return false;
  return (
    isOneOf(value.action, OFFSCREEN_ACTIONS) &&
    isOptionalNumber(value.playbackRate) &&
    isOptionalNumber(value.volume) &&
    isOptionalString(value.sessionId) &&
    isOptionalNumber(value.ordinal)
  );
}

function isOffscreenVoiceTest(
  value: unknown,
): value is MessageMap["offscreen/voice-test"]["request"] {
  return isRecord(value) && isString(value.cacheKey);
}

function isOffscreenEvent(value: unknown): value is MessageMap["offscreen/event"]["request"] {
  if (!isRecord(value)) return false;
  return (
    isOneOf(value.event, OFFSCREEN_EVENTS) &&
    isString(value.sessionId) &&
    isFiniteNumber(value.ordinal) &&
    isOptionalNumber(value.offsetMs) &&
    isOptionalString(value.error)
  );
}

type PayloadValidator<K extends keyof MessageMap> = (
  payload: unknown,
) => payload is MessageMap[K]["request"];

const VALIDATORS: { [K in keyof MessageMap]: PayloadValidator<K> } = {
  "article/create": isArticleInput,
  "article/get": isArticleGet,
  "article/last": isUndefined,
  "workbench/open": isWorkbenchOpen,
  "playback/start": isPlaybackStart,
  "playback/control": isPlaybackControl,
  "playback/get": isUndefined,
  "config/save": isConfigPayload,
  "config/get": isUndefined,
  "config/test": isConfigPayload,
  "config/voices": isConfigVoices,
  "cache/clear": isUndefined,
  "cache/usage": isUndefined,
  "settings/get": isUndefined,
  "settings/update": isSettingsPatch,
  "history/articles": isHistoryQuery,
  "history/segments": isHistoryQuery,
  "offscreen/play": isOffscreenPlay,
  "offscreen/control": isOffscreenControl,
  "offscreen/voice-test": isOffscreenVoiceTest,
  "offscreen/event": isOffscreenEvent,
};

/**
 * 按消息类型做字段级运行时校验。
 * 只校验协议形状（字段是否存在、类型与枚举是否匹配），业务约束仍由各 handler 负责。
 */
export function validatePayload<K extends keyof MessageMap>(
  type: K,
  payload: unknown,
): payload is MessageMap[K]["request"] {
  return VALIDATORS[type](payload);
}
