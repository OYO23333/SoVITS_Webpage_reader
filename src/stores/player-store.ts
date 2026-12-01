import { create } from "zustand";
import type { PlaybackProgress } from "@/types/playback";

interface PlayerStore {
  progress: PlaybackProgress;
  setProgress: (progress: PlaybackProgress) => void;
}

export const usePlayerStore = create<PlayerStore>((set) => ({
  progress: { currentOrdinal: 0, totalSegments: 0, segmentOffsetMs: 0, status: "idle" },
  setProgress: (progress) => set({ progress }),
}));
