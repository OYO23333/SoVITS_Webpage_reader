import {
  db,
  type AudioCacheMeta,
  type PlaybackState,
  type ReferenceAsset,
  type SynthesisJob,
} from "./db";

export type { AudioCacheMeta, PlaybackState, ReferenceAsset, SynthesisJob };
export const schemaVersion = 2;
export { db };
