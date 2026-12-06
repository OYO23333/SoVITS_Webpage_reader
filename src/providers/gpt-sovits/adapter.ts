import type {
  HealthResult,
  ProviderConfig,
  SynthesizeRequest,
  TTSProvider,
  VoiceInfo,
  VoicePreset,
} from "@/types/provider";
import { AppError } from "@/utils/errors";
import { toUserMessage } from "@/utils/error-messages";
import { isProfileMatched } from "@/utils/error-catalog";
import { formatBytes } from "@/utils/format";
import { apiFetch } from "./api-client";
import { listFabricVoices } from "./fabric-client";
import { mapFabricSpeechRequest, mapSynthesizeRequest } from "./request-mapper";
import { parseAudioResponse } from "./response-parser";
import { assertWeightsSupported } from "./weight-controller";

const CONNECTION_TEST_TEXT = "你好，这是连接测试。";

export class GptSovitsProvider implements TTSProvider {
  readonly type = "gpt-sovits" as const;

  async synthesize({ provider, preset, text, signal }: SynthesizeRequest) {
    if (provider.apiProfile === "gpt-sovits-fabric-v1") {
      return apiFetch(
        "/audio/speech",
        provider.baseUrl,
        provider.timeoutMs,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mapFabricSpeechRequest(text, preset)),
        },
        signal,
        parseAudioResponse,
      );
    }

    if (provider.apiProfile === "gpt-sovits-api-v2") {
      assertWeightsSupported(preset);
      return apiFetch(
        "/tts",
        provider.baseUrl,
        provider.timeoutMs,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mapSynthesizeRequest(text, preset)),
        },
        signal,
        parseAudioResponse,
      );
    }

    throw new AppError("UNSUPPORTED_PROFILE", `不支持的 API Profile: ${provider.apiProfile}`);
  }

  async listVoices(provider: ProviderConfig): Promise<VoiceInfo[]> {
    if (provider.apiProfile !== "gpt-sovits-fabric-v1") return [];
    return listFabricVoices(provider);
  }

  async testConnection(provider: ProviderConfig, preset: VoicePreset): Promise<HealthResult> {
    const startedAt = performance.now();
    const voiceLabel = preset.voiceName?.trim() || preset.voiceId?.trim() || "未选择";

    try {
      if (provider.apiProfile === "gpt-sovits-fabric-v1") {
        // 先确认 /audio/voices 可达，再验证所选角色确实存在于 Fabric。
        const voices = await listFabricVoices(provider);
        const selected = preset.voiceId?.trim();
        if (!selected) {
          throw new AppError("VOICE_NOT_SELECTED", "尚未选择 Fabric 角色");
        }
        const matched = voices.some(
          (voice) => voice.id === selected || voice.name.toLowerCase() === selected.toLowerCase(),
        );
        if (!matched) {
          throw new AppError("VOICE_NOT_FOUND", `Fabric 中不存在角色 ${selected}`);
        }
      }

      const audio = await this.synthesize({
        provider,
        preset,
        text: CONNECTION_TEST_TEXT,
        signal: AbortSignal.timeout(provider.timeoutMs),
      });
      const message =
        provider.apiProfile === "gpt-sovits-fabric-v1"
          ? `服务可达，角色「${voiceLabel}」返回了 ${formatBytes(audio.byteSize)} WAV。`
          : `服务可达，已收到 ${formatBytes(audio.byteSize)} WAV。`;
      return {
        ok: true,
        reachable: true,
        profileMatched: true,
        latencyMs: Math.round(performance.now() - startedAt),
        message,
        audio,
      };
    } catch (error) {
      const code = error instanceof AppError ? error.code : undefined;
      const reachable = code !== "NETWORK_ERROR" && code !== "INVALID_URL";
      return {
        ok: false,
        reachable,
        profileMatched: reachable && isProfileMatched(code),
        latencyMs: Math.round(performance.now() - startedAt),
        message: toUserMessage(error),
      };
    }
  }
}
