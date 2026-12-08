import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PRESET, DEFAULT_PROVIDER, DEFAULT_SETTINGS } from "@/types/settings";

vi.mock("@/storage/db", () => ({
  db: {
    transaction: vi.fn((_mode: string, _tables: unknown[], operation: () => Promise<void>) =>
      operation(),
    ),
    providers: { put: vi.fn(() => Promise.resolve()) },
    voicePresets: {
      get: vi.fn(() => Promise.resolve(undefined)),
      put: vi.fn(() => Promise.resolve()),
    },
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
import { db } from "@/storage/db";

describe("设置写入", () => {
  let stored: Record<string, unknown>;

  beforeEach(() => {
    stored = {};
    vi.clearAllMocks();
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

  it("保存时规范化越界与 NaN 合成参数", async () => {
    await saveConfiguration(
      { ...DEFAULT_PROVIDER },
      {
        ...DEFAULT_PRESET,
        inferenceParams: {
          topK: 999,
          topP: -1,
          temperature: Number.NaN,
          sampleSteps: 999,
          seed: Number.NaN,
          speedFactor: 0,
        },
      },
    );

    expect(db.voicePresets.put).toHaveBeenCalledWith(
      expect.objectContaining({
        inferenceParams: expect.objectContaining({
          topK: 100,
          topP: 0,
          temperature: 1,
          sampleSteps: 64,
          seed: -1,
          speedFactor: 0.5,
        }),
      }),
    );
  });

  it("保存时以服务 id 修正预设归属", async () => {
    const provider = { ...DEFAULT_PROVIDER, id: "provider-a" };
    await saveConfiguration(provider, { ...DEFAULT_PRESET, providerId: "wrong-provider" });

    expect(db.providers.put).toHaveBeenCalledWith(provider);
    expect(db.voicePresets.put).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: provider.id }),
    );
  });

  it("合成内容未变时保持已保存的 revision", async () => {
    const previous = { ...DEFAULT_PRESET, revision: 3 };
    vi.mocked(db.voicePresets.get).mockResolvedValueOnce(previous);

    await saveConfiguration({ ...DEFAULT_PROVIDER }, { ...DEFAULT_PRESET, revision: 1 });

    expect(db.voicePresets.put).toHaveBeenCalledWith(expect.objectContaining({ revision: 3 }));
  });

  it("合成内容变化时递增 revision", async () => {
    const previous = { ...DEFAULT_PRESET, revision: 3 };
    vi.mocked(db.voicePresets.get).mockResolvedValueOnce(previous);

    await saveConfiguration(
      { ...DEFAULT_PROVIDER },
      { ...DEFAULT_PRESET, revision: 1, voiceId: "new-voice", voiceName: "New voice" },
    );

    expect(db.voicePresets.put).toHaveBeenCalledWith(expect.objectContaining({ revision: 4 }));
  });
});
