import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PRESET, DEFAULT_PROVIDER, DEFAULT_SETTINGS } from "@/types/settings";

vi.mock("@/storage/db", () => ({
  db: {
    transaction: (_mode: string, _tables: unknown[], operation: () => Promise<void>) => operation(),
    providers: { put: vi.fn(() => Promise.resolve()) },
    voicePresets: { put: vi.fn(() => Promise.resolve()) },
  },
}));
vi.mock("@/storage/repositories/preset-repository", () => ({
  getActiveConfiguration: vi.fn(),
}));
vi.mock("@/providers/registry", () => ({ getProvider: vi.fn() }));
vi.mock("@/storage/repositories/history-repository", () => ({
  applyHistoryLimit: vi.fn(() => Promise.resolve()),
}));

import { saveConfiguration, updateSettings } from "@/services/settings-service";

describe("设置写入", () => {
  let stored: Record<string, unknown>;

  beforeEach(() => {
    stored = {};
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: () => Promise.resolve({ settings: { ...stored } }),
          set: ({ settings }: { settings: Record<string, unknown> }) => {
            stored = { ...settings };
            return Promise.resolve();
          },
        },
      },
    });
  });

  it("配置保存不会覆盖先完成的历史条数更新", async () => {
    await updateSettings({ historyLimit: 7 });
    await saveConfiguration({ ...DEFAULT_PROVIDER }, { ...DEFAULT_PRESET });
    expect(stored).toMatchObject({
      ...DEFAULT_SETTINGS,
      activeProviderId: DEFAULT_PROVIDER.id,
      activeVoicePresetId: DEFAULT_PRESET.id,
      historyLimit: 7,
    });
  });

  it("历史条数更新不会覆盖先保存的当前服务与角色", async () => {
    await saveConfiguration({ ...DEFAULT_PROVIDER }, { ...DEFAULT_PRESET });
    await updateSettings({ historyLimit: 7 });
    expect(stored).toMatchObject({
      ...DEFAULT_SETTINGS,
      activeProviderId: DEFAULT_PROVIDER.id,
      activeVoicePresetId: DEFAULT_PRESET.id,
      historyLimit: 7,
    });
  });

  it("配置保存与历史条数更新同时到达时保留两项修改", async () => {
    const saving = saveConfiguration({ ...DEFAULT_PROVIDER }, { ...DEFAULT_PRESET });
    const updating = updateSettings({ historyLimit: 7 });
    await Promise.all([saving, updating]);
    expect(stored).toMatchObject({
      ...DEFAULT_SETTINGS,
      activeProviderId: DEFAULT_PROVIDER.id,
      activeVoicePresetId: DEFAULT_PRESET.id,
      historyLimit: 7,
    });
  });
});
