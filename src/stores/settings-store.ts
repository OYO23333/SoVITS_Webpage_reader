import { create } from "zustand";
import { DEFAULT_SETTINGS, type AppSettings } from "@/types/settings";

export const useSettingsStore = create<{
  settings: AppSettings;
  setSettings: (settings: AppSettings) => void;
}>((set) => ({
  settings: DEFAULT_SETTINGS,
  setSettings: (settings) => set({ settings }),
}));
