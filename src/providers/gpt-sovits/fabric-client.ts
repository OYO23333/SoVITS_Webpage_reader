import type { ProviderConfig, VoiceInfo } from "@/types/provider";
import { AppError } from "@/utils/errors";
import { apiFetch } from "./api-client";
import { readBodyBytes } from "./read-body";

const MAX_VOICES_BODY_BYTES = 512 * 1024;

/**
 * Fabric 的 GET /v1/audio/voices 返回 {"voices":[{"id":"role","name":"三处理-コユキ"}]}。
 * 同时兼容 OpenAI 风格的 {"data":[...]} 和裸数组，避免版本差异直接打断设置页。
 */
export function parseVoicesPayload(value: unknown): VoiceInfo[] {
  const list = Array.isArray(value)
    ? value
    : value && typeof value === "object"
      ? ((value as { voices?: unknown; data?: unknown }).voices ??
        (value as { data?: unknown }).data)
      : undefined;
  if (!Array.isArray(list)) {
    throw new AppError("INVALID_VOICES", "Fabric 角色列表格式无法识别");
  }

  const seen = new Set<string>();
  const voices: VoiceInfo[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const record = item as { id?: unknown; name?: unknown };
    if (typeof record.id !== "string" || !record.id.trim()) continue;
    const id = record.id.trim();
    if (seen.has(id)) continue;
    seen.add(id);
    voices.push({
      id,
      name: typeof record.name === "string" && record.name.trim() ? record.name.trim() : id,
    });
  }

  if (voices.length === 0) {
    throw new AppError("NO_VOICES", "Fabric 没有返回任何角色，请先在 Fabric 中安装角色包");
  }
  return voices;
}

async function readJsonBody(response: Response): Promise<unknown> {
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_VOICES_BODY_BYTES) {
    throw new AppError("INVALID_VOICES", "角色列表响应超过 512 KB，已拒绝读取");
  }
  const bytes = await readBodyBytes(
    response,
    MAX_VOICES_BODY_BYTES,
    () => new AppError("INVALID_VOICES", "角色列表响应超过 512 KB，已拒绝读取"),
  );
  const text = new TextDecoder().decode(bytes);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AppError("INVALID_VOICES", "Fabric 角色列表不是有效 JSON");
  }
}

export async function listFabricVoices(
  provider: ProviderConfig,
  signal?: AbortSignal,
): Promise<VoiceInfo[]> {
  return apiFetch(
    "/audio/voices",
    provider.baseUrl,
    provider.timeoutMs,
    { method: "GET", headers: { Accept: "application/json" } },
    signal,
    async (response) => parseVoicesPayload(await readJsonBody(response)),
  );
}
