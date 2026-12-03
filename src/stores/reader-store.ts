import { create } from "zustand";

export type ReaderTab = "reader" | "history" | "settings";

/** UI 偏好只存在当前文档；核心播放状态仍由 player-store 统一管理。 */
export const useReaderStore = create<{
  tab: ReaderTab;
  setTab: (tab: ReaderTab) => void;
}>((set) => ({
  tab: "reader",
  setTab: (tab) => set({ tab }),
}));
