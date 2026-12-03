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
  let firstReadStarted: Promise<void>;
  let notifyFirstRead: () => void;
  let releaseFirstRead: () => void;
  let stored: Record<string, unknown>;

  beforeEach(() => {
    stored = {};
    releaseFirstRead = () => undefined;
    firstReadStarted = new Promise<void>((resolve) => {
      notifyFirstRead = resolve;
    });
    let reads = 0;
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: () => {
            reads++;
            const snapshot = { ...stored };
            if (reads === 1) {
              notifyFirstRead();
              return new Promise((resolve) => {
                releaseFirstRead = () => resolve({ settings: snapshot });
              });
            }
            return Promise.resolve({ settings: snapshot });
          },
          set: ({ settings }: { settings: Record<string, unknown> }) => {
            stored = { ...settings };
            return Promise.resolve();
          },
        },
      },
    });
  });

  it("配置保存不会覆盖等待期间写入的历史条数", async () => {
    const saving = saveConfiguration({ ...DEFAULT_PROVIDER }, { ...DEFAULT_PRESET });
    await firstReadStarted;
    const updating = updateSettings({ historyLimit: 7 });
    releaseFirstRead();
    await Promise.all([saving, updating]);
    expect(stored).toMatchObject({
      ...DEFAULT_SETTINGS,
      activeProviderId: DEFAULT_PROVIDER.id,
      activeVoicePresetId: DEFAULT_PRESET.id,
      historyLimit: 7,
    });
  });
});
