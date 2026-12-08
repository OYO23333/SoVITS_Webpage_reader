import type { AudioMimeType, SynthesizeResult } from "./audio";

export type ProviderType = "gpt-sovits";
/**
 * gpt-sovits-fabric-v1：GPT-SoVITS Fabric 的 OpenAI 兼容接口（默认 http://127.0.0.1:9881/v1）。
 * gpt-sovits-api-v2：上游 GPT-SoVITS api_v2 的 /tts 映射，保留给非 Fabric 部署。
 */
export type ApiProfile = "gpt-sovits-fabric-v1" | "gpt-sovits-api-v2";
export type ReferenceMode = "server-path" | "asset";

export interface VoiceInfo {
  id: string;
  name: string;
}

export interface InferenceParams {
  textSplitMethod?: string;
  topK?: number;
  topP?: number;
  temperature?: number;
  repetitionPenalty?: number;
  sampleSteps?: number;
  seed?: number;
  fragmentInterval?: number;
  superSampling?: boolean;
  speedFactor?: number;
}

export interface ProviderConfig {
  id: string;
  type: ProviderType;
  name: string;
  baseUrl: string;
  apiProfile: ApiProfile;
  timeoutMs: number;
}

export interface VoicePreset {
  id: string;
  providerId: string;
  name: string;
  textLanguage: string;
  promptText: string;
  promptLanguage: string;
  referenceMode: ReferenceMode;
  referenceAssetId?: string;
  promptAudioPath?: string;
  /** api_v2 服务端辅助参考音频路径；Fabric OpenAI 兼容接口不支持。 */
  auxReferencePaths?: string[];
  gptWeight?: string;
  sovitsWeight?: string;
  /** Fabric 角色 id 或名称，对应 OpenAI 兼容接口的 voice 字段。 */
  voiceId?: string;
  /** 角色显示名，仅用于界面与缓存指纹。 */
  voiceName?: string;
  inferenceParams: InferenceParams;
  revision: number;
}

export interface SynthesizeRequest {
  provider: ProviderConfig;
  preset: VoicePreset;
  text: string;
  signal: AbortSignal;
}

export interface HealthResult {
  ok: boolean;
  reachable: boolean;
  profileMatched: boolean;
  latencyMs: number;
  message: string;
  audio?: SynthesizeResult;
}

export interface TTSProvider {
  readonly type: ProviderType;
  testConnection(provider: ProviderConfig, preset: VoicePreset): Promise<HealthResult>;
  synthesize(request: SynthesizeRequest): Promise<SynthesizeResult>;
  /** 支持角色目录的 Profile 才实现；旧 /tts Profile 没有可选角色概念。 */
  listVoices?(provider: ProviderConfig): Promise<VoiceInfo[]>;
}

export const DEFAULT_AUDIO_MIME: AudioMimeType = "audio/wav";
