export interface AppSettings {
  activeProviderId?: string;
  activeVoicePresetId?: string;
  playbackRate: number;
  volume: number;
  prefetchCount: number;
  autoScroll: boolean;
  autoPlay: boolean;
  highlightEnabled: boolean;
  cacheLimitBytes: number;
  /** 文章历史与句子音频历史的保留条数；0 表示关闭历史记录。 */
  historyLimit: number;
  theme: "light" | "dark" | "system";
}

export const DEFAULT_SETTINGS: AppSettings = {
  playbackRate: 1,
  volume: 1,
  prefetchCount: 2,
  autoScroll: true,
  autoPlay: false,
  highlightEnabled: true,
  cacheLimitBytes: 512 * 1024 * 1024,
  historyLimit: 20,
  theme: "system",
};

/**
 * 默认对接 GPT-SoVITS Fabric 的 OpenAI 兼容接口：
 * 在 Fabric「其他 → API 与 MCP」开启后，地址为 http://127.0.0.1:9881/v1。
 * 注意 baseUrl 必须包含 /v1，适配器会拼上 /audio/speech。
 */
export const DEFAULT_PROVIDER = {
  id: "local-gpt-sovits",
  type: "gpt-sovits",
  name: "本机 GPT-SoVITS Fabric",
  baseUrl: "http://127.0.0.1:9881/v1",
  apiProfile: "gpt-sovits-fabric-v1",
  // Fabric 忙时会排队等待最多 120 秒，超时需覆盖排队加推理。
  timeoutMs: 180_000,
} as const;

export const DEFAULT_PRESET = {
  id: "default-voice",
  providerId: DEFAULT_PROVIDER.id,
  name: "默认声音",
  textLanguage: "zh",
  promptText: "",
  promptLanguage: "zh",
  referenceMode: "server-path",
  promptAudioPath: "",
  voiceId: "",
  voiceName: "",
  inferenceParams: { speedFactor: 1 },
  revision: 1,
} as const;
