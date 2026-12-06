import { AppError } from "@/utils/errors";

const MAX_ERROR_BODY_BYTES = 300;
const MAX_STRUCTURED_ERROR_BODY_BYTES = 16 * 1024;

export function parseProviderUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new AppError("INVALID_URL", "服务地址格式无效");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new AppError("INVALID_URL", "服务地址只允许 HTTP 或 HTTPS");
  }
  if (url.username || url.password) {
    throw new AppError("INVALID_URL", "服务地址不能嵌入账号或密码");
  }
  url.pathname = url.pathname.replace(/\/$/, "");
  url.search = "";
  url.hash = "";
  return url;
}

async function readTextLimited(response: Response, limit: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let received = 0;
  try {
    while (received < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      const slice = value.subarray(0, Math.min(value.length, limit - received));
      text += decoder.decode(slice, { stream: true });
      received += slice.length;
    }
    text += decoder.decode();
  } finally {
    // 不等待 cancel：某些自定义流上 cancel() 可能永不 resolve，会拖住超时处理。
    void reader.cancel().catch(() => undefined);
  }
  return text.slice(0, limit);
}

interface UpstreamErrorDetail {
  code: string;
  message: string;
}

/**
 * Fabric 的错误体是 OpenAI 风格：{"error":{"code":"busy","message":"..."}}。
 * 提取 code 后抛成 UPSTREAM_<code>，这样 UI 能按 runtime_missing / no_reference /
 * reference_length / busy 给出具体处理建议，而不是笼统的 HTTP_400。
 */
export function parseUpstreamError(summary: string): UpstreamErrorDetail | undefined {
  const trimmed = summary.trim();
  if (!trimmed.startsWith("{")) return undefined;
  try {
    const parsed = JSON.parse(trimmed) as {
      error?: { code?: unknown; message?: unknown };
    };
    const code = parsed.error?.code;
    if (typeof code !== "string" || !code.trim()) return undefined;
    return {
      code: code.trim(),
      message: typeof parsed.error?.message === "string" ? parsed.error.message : "",
    };
  } catch {
    // 超长或不完整错误体按原始文本摘要处理。
    return undefined;
  }
}

function abortRejection(signal: AbortSignal): { promise: Promise<never>; dispose: () => void } {
  let dispose: () => void = () => undefined;
  const promise = new Promise<never>((_resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("操作已取消", "AbortError"));
      return;
    }
    const onAbort = () => reject(new DOMException("操作已取消", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    dispose = () => signal.removeEventListener("abort", onAbort);
  });
  return { promise, dispose };
}

/**
 * 即使某个 consume 实现没有正确响应 AbortSignal（例如自定义 stream 或 polyfill），
 * 也保证超时或停止能结束调用，避免 UI 永远停在 loading。
 */
async function consumeWithAbort<T>(consume: () => Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) throw new DOMException("操作已取消", "AbortError");
  const abort = abortRejection(signal);
  try {
    return await Promise.race([consume(), abort.promise]);
  } finally {
    abort.dispose();
  }
}

/**
 * 超时与取消必须覆盖响应体读取，而不只是 fetch() 返回响应头。
 * consume 在同一个 try/finally 内执行，因此 response.blob() 等读取也受 AbortSignal 控制。
 */
export async function apiFetch<T>(
  path: string,
  baseUrl: string,
  timeoutMs: number,
  init: RequestInit,
  parentSignal: AbortSignal | undefined,
  consume: (response: Response) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  let parentAborted = false;
  // 防御设置页传入 0、NaN 或负数，避免请求被立即中止。
  const effectiveTimeout = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 60_000;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, effectiveTimeout);
  const onAbort = () => {
    parentAborted = true;
    controller.abort();
  };
  parentSignal?.addEventListener("abort", onAbort, { once: true });
  if (parentSignal?.aborted) onAbort();

  try {
    const url = parseProviderUrl(baseUrl);
    // fetch 本身也纳入竞速：即使某个 fetch 实现不响应 AbortSignal，超时仍能结束。
    const response = await consumeWithAbort(
      () =>
        fetch(`${url.origin}${url.pathname}${path}`, {
          ...init,
          signal: controller.signal,
          credentials: "omit",
          // 不跟随重定向：POST 请求体不能被 3xx 带到另一个地址。
          redirect: "manual",
        }),
      controller.signal,
    );
    if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
      throw new AppError(
        "UPSTREAM_REDIRECT",
        "GPT-SoVITS 返回了重定向，已拒绝跟随；请检查服务地址是否正确。",
        false,
        response.status || undefined,
      );
    }
    if (!response.ok) {
      const body = await consumeWithAbort(
        () => readTextLimited(response, MAX_STRUCTURED_ERROR_BODY_BYTES),
        controller.signal,
      );
      const summary = body.slice(0, MAX_ERROR_BODY_BYTES);
      const retryable = response.status === 429 || response.status >= 500;
      const upstream = parseUpstreamError(body);
      throw new AppError(
        upstream ? `UPSTREAM_${upstream.code}` : `HTTP_${response.status}`,
        `GPT-SoVITS 返回 ${response.status}: ${upstream?.message.slice(0, MAX_ERROR_BODY_BYTES) || summary}`,
        retryable,
        response.status,
      );
    }
    return await consumeWithAbort(() => consume(response), controller.signal);
  } catch (error) {
    if (parentAborted) throw new DOMException("操作已取消", "AbortError");
    if (timedOut) {
      throw new AppError("TIMEOUT", "GPT-SoVITS 请求超时，服务端可能仍在推理。", true);
    }
    if (error instanceof TypeError) {
      throw new AppError(
        "NETWORK_ERROR",
        "无法连接 GPT-SoVITS，请检查服务地址、主机权限、CORS 或混合内容限制。",
        true,
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
    parentSignal?.removeEventListener("abort", onAbort);
  }
}
