import type { ProviderType, TTSProvider } from "@/types/provider";
import { GptSovitsProvider } from "./gpt-sovits/adapter";

const providers: Record<ProviderType, TTSProvider> = { "gpt-sovits": new GptSovitsProvider() };
export function getProvider(type: ProviderType): TTSProvider {
  return providers[type];
}
