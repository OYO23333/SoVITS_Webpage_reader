import {
  db,
  type AudioCacheMeta,
  type PlaybackState,
  type ReferenceAsset,
  type SegmentHistoryEntry,
  type SynthesisJob,
} from "./db";

export type { AudioCacheMeta, PlaybackState, ReferenceAsset, SegmentHistoryEntry, SynthesisJob };
export const schemaVersion = 3;
export { db };
