import type { AppError } from "@/utils/errors";

/**
 * 读取响应体并强制字节上限。
 *
 * 不能只信 Content-Length：chunked 响应、缺失或伪造的长度都会让
 * `response.text()` / `response.blob()` 先把整个响应读进内存，
 * 之后再检查大小已经来不及。这里按块累计，超限立即取消流。
 */
export async function readBodyBytes(
  response: Response,
  limit: number,
  tooLarge: () => AppError,
): Promise<ArrayBuffer> {
  if (!response.body) return new ArrayBuffer(0);

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.length;
      if (received > limit) throw tooLarge();
      chunks.push(value);
    }
  } finally {
    // 不等待 cancel：某些自定义流上 cancel() 可能永不 resolve。
    void reader.cancel().catch(() => undefined);
  }

  const buffer = new ArrayBuffer(received);
  const bytes = new Uint8Array(buffer);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return buffer;
}
