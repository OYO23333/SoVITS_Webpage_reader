import type { ArticleInput } from "@/types/article";
import type { ProviderConfig, VoicePreset } from "@/types/provider";
import type { PlaybackSnapshot } from "@/types/playback";

export const PROTOCOL_VERSION = 1;

export type MessageMap = {
  "article/create": {
    request: ArticleInput;
    response: { articleId: string; segmentCount: number };
  };
  "article/list": { request: undefined; response: import("@/types/article").Article[] };
  "article/get": {
    request: { articleId: string };
    response: {
      article: import("@/types/article").Article;
      segments: import("@/types/article").ArticleSegment[];
    };
  };
  "article/last": { request: undefined; response: import("@/types/article").Article[] };
  "workbench/open": {
    request: { articleId?: string; tabId?: number };
    response: void;
  };
  "options/open": { request: undefined; response: void };
  "playback/start": {
    request: { articleId: string; startOrdinal?: number; tabId?: number };
    response: PlaybackSnapshot;
  };
  "playback/control": {
    request: {
      action: "pause" | "resume" | "stop" | "next" | "previous" | "seek";
      ordinal?: number;
    };
    response: void;
  };
  "playback/get": { request: undefined; response: import("@/types/playback").PlaybackProgress };
  "config/save": { request: { provider: ProviderConfig; preset: VoicePreset }; response: void };
  "config/get": {
    request: undefined;
    response: { provider: ProviderConfig; preset: VoicePreset } | undefined;
  };
  "config/test": {
    request: { provider: ProviderConfig; preset: VoicePreset };
    response: import("@/types/provider").HealthResult;
  };
  "config/voices": {
    request: { provider: ProviderConfig };
    response: import("@/types/provider").VoiceInfo[];
  };
  "cache/clear": { request: undefined; response: void };
  "cache/usage": { request: undefined; response: { bytes: number; limitBytes: number } };
  "settings/get": {
    request: undefined;
    response: import("@/types/settings").AppSettings;
  };
  "settings/update": {
    request: Partial<import("@/types/settings").AppSettings>;
    response: import("@/types/settings").AppSettings;
  };
  "history/articles": {
    request: { limit: number };
    response: import("@/types/history").ArticleHistoryItem[];
  };
  "history/segments": {
    request: { limit: number };
    response: import("@/types/history").SegmentHistoryItem[];
  };
  "history/segments/clear": { request: undefined; response: void };
  "offscreen/play": {
    request: {
      cacheKey: string;
      sessionId: string;
      ordinal: number;
      playbackRate: number;
      volume: number;
      autoPlay: boolean;
      offsetMs?: number;
    };
    response: { applied: boolean; sessionId: string; ordinal: number };
  };
  "offscreen/control": {
    request: {
      action: "pause" | "resume" | "stop";
      playbackRate?: number;
      volume?: number;
      sessionId?: string;
      ordinal?: number;
    };
    response: {
      loaded: boolean;
      sessionId: string;
      ordinal: number;
      offsetMs: number;
    };
  };
  "offscreen/voice-test": { request: { cacheKey: string }; response: void };
  "offscreen/event": {
    request: {
      event: "ended" | "error" | "timeupdate";
      sessionId: string;
      ordinal: number;
      offsetMs?: number;
      error?: string;
    };
    response: void;
  };
};

export interface ExtensionMessage<K extends keyof MessageMap = keyof MessageMap> {
  protocolVersion: typeof PROTOCOL_VERSION;
  type: K;
  requestId: string;
  payload: MessageMap[K]["request"];
}

export type MessageResponse<K extends keyof MessageMap> =
  { ok: true; data: MessageMap[K]["response"] } | { ok: false; error: string };
