import { db } from "../db";
import type { ProviderConfig, VoicePreset } from "@/types/provider";

interface ActiveIds {
  activeProviderId?: string;
  activeVoicePresetId?: string;
}

async function getActiveIds(): Promise<ActiveIds> {
  const result = await chrome.storage.local.get("settings");
  return (result.settings ?? {}) as ActiveIds;
}

/**
 * 优先使用设置页保存的 activeProviderId / activeVoicePresetId，
 * 找不到时才回退到表内第一条，避免保存了新预设却仍用旧声音。
 */
export async function getActiveConfiguration(): Promise<{
  provider: ProviderConfig;
  preset: VoicePreset;
}> {
  const active = await getActiveIds();
  const provider =
    (active.activeProviderId ? await db.providers.get(active.activeProviderId) : undefined) ??
    (await db.providers.toCollection().first());
  if (!provider) throw new Error("请先在设置页填写 GPT-SoVITS 服务地址。");

  const configuredPreset = active.activeVoicePresetId
    ? await db.voicePresets.get(active.activeVoicePresetId)
    : undefined;
  const preset =
    configuredPreset && configuredPreset.providerId === provider.id
      ? configuredPreset
      : await db.voicePresets.where("providerId").equals(provider.id).first();
  if (!preset) throw new Error("请先在设置页填写参考音频并保存声音预设。");
  return { provider, preset };
}

export async function getConfiguration(providerId: string, presetId: string) {
  const [provider, preset] = await Promise.all([
    db.providers.get(providerId),
    db.voicePresets.get(presetId),
  ]);
  if (!provider || !preset) throw new Error("声音服务或预设不存在");
  return { provider, preset };
}
