export type AudioMimeType = "audio/wav" | "audio/mpeg" | "audio/ogg";

export interface SynthesizeResult {
  blob: Blob;
  mimeType: AudioMimeType;
  byteSize: number;
  durationMs?: number;
  sampleRate?: number;
}

export interface AudioCacheRecord {
  cacheKey: string;
  providerId: string;
  voicePresetId: string;
  voicePresetRevision: number;
  textHash: string;
  requestFingerprint: string;
  mimeType: AudioMimeType;
  blob: Blob;
  byteSize: number;
  durationMs?: number;
  sampleRate?: number;
  createdAt: number;
  lastUsedAt: number;
  useCount: number;
}
