import type { SynthesizeResult } from "@/types/audio";
import { AppError } from "@/utils/errors";
import { readBodyBytes } from "./read-body";

const MAX_AUDIO_BYTES = 64 * 1024 * 1024;

export async function parseAudioResponse(response: Response): Promise<SynthesizeResult> {
  const rawType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_AUDIO_BYTES) {
    throw new AppError("AUDIO_TOO_LARGE", "音频响应超过 64 MB，已拒绝读取。");
  }
  const body = await readBodyBytes(
    response,
    MAX_AUDIO_BYTES,
    () => new AppError("AUDIO_TOO_LARGE", "音频响应超过 64 MB，已拒绝读取。"),
  );
  const bytes = new Uint8Array(body, 0, Math.min(body.byteLength, 16));
  const isWav =
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WAVE";
  const isOgg = String.fromCharCode(...bytes.slice(0, 4)) === "OggS";
  const isMp3 =
    (bytes[0] === 0xff && (bytes[1] ?? 0) >= 0xe0) ||
    String.fromCharCode(...bytes.slice(0, 3)) === "ID3";
  if (!isWav && !isOgg && !isMp3) {
    throw new AppError("INVALID_AUDIO", `服务未返回有效音频（Content-Type: ${rawType ?? "缺失"}）`);
  }
  // 首版只承诺 WAV 基线。其他格式必须在目标 Chrome 实测后启用。
  if (!isWav) {
    throw new AppError(
      "UNVERIFIED_AUDIO_FORMAT",
      "首版仅接受 WAV；请在 API Profile 中启用 WAV 输出。",
    );
  }
  return {
    blob: new Blob([body], { type: "audio/wav" }),
    mimeType: "audio/wav",
    byteSize: body.byteLength,
  };
}
