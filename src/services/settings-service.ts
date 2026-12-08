import { db } from "@/storage/db";
import { DEFAULT_SETTINGS, type AppSettings } from "@/types/settings";
import type { ProviderConfig, VoicePreset } from "@/types/provider";
import { clampHistoryLimit } from "@/core/history/history-policy";
import { getProvider } from "@/providers/registry";
import { canonicalizeBaseUrl } from "@/core/settings/base-url";
import { normalizePresetForSave } from "@/core/settings/inference-params";
import { nextPresetRevision } from "@/core/settings/preset-revision";
import { getActiveConfiguration } from "@/storage/repositories/preset-repository";
import { applyHistoryLimit } from "@/storage/repositories/history-repository";
import { AppError } from "@/utils/errors";

let settingsWriteQueue: Promise<unknown> = Promise.resolve();

/** chrome.storage 没有读改写事务；所有完整设置写回都经同一队列，避免后写者恢复旧字段。 */
function enqueueSettingsWrite<T>(operation: () => Promise<T>): Promise<T> {
  const result = settingsWriteQueue.then(operation, operation);
  settingsWriteQueue = result.catch(() => undefined);
  return result;
}

export async function saveConfiguration(
  provider: ProviderConfig,
  preset: VoicePreset,
): Promise<void> {
  const canonicalProvider = { ...provider, baseUrl: canonicalizeBaseUrl(provider.baseUrl) };
  const normalized = normalizePresetForSave({ ...preset, providerId: canonicalProvider.id });
  const previous = await db.voicePresets.get(normalized.id);
  const saved = { ...normalized, revision: nextPresetRevision(previous, normalized) };
  await db.transaction("rw", [db.providers, db.voicePresets], async () => {
    await db.providers.put(canonicalProvider);
    await db.voicePresets.put(saved);
  });
  await updateSettings({
    activeProviderId: canonicalProvider.id,
    activeVoicePresetId: saved.id,
  });
}

export async function loadConfiguration() {
  try {
    return await getActiveConfiguration();
  } catch {
    // 尚未配置时由设置页显示默认值。
    return undefined;
  }
}

export async function testConfiguration(provider: ProviderConfig, preset: VoicePreset) {
  return getProvider(provider.type).testConnection(provider, preset);
}

/** 读取 Fabric 角色目录；旧的 /tts Profile 没有这个能力，会得到空列表。 */
export async function listConfigurationVoices(provider: ProviderConfig) {
  const adapter = getProvider(provider.type);
  if (!adapter.listVoices) {
    throw new AppError("UNSUPPORTED_PROFILE", "当前接口类型不支持读取角色列表");
  }
  return adapter.listVoices(provider);
}

export async function getSettings(): Promise<AppSettings> {
  const result = await chrome.storage.local.get("settings");
  const stored = (result.settings ?? {}) as Partial<AppSettings>;
  const defined = Object.fromEntries(
    Object.entries(stored).filter(([, value]) => value !== undefined),
  ) as Partial<AppSettings>;
  return { ...DEFAULT_SETTINGS, ...defined };
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  return enqueueSettingsWrite(async () => {
    const merged = { ...(await getSettings()), ...patch };
    const settings: AppSettings = {
      ...merged,
      historyLimit: clampHistoryLimit(merged.historyLimit),
    };
    await applyHistoryLimit(settings.historyLimit);
    await chrome.storage.local.set({ settings });
    return settings;
  });
}
