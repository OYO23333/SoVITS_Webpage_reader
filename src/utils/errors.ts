export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly retryable = false,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

const SECRET_PATTERN =
  /\b(bearer\s+)[^\s,;]+|((?:token|api[_-]?key|password|secret)\s*[:=]\s*)["']?[^\s,;'"]+/gi;

/** 日志只保留单行、截断且脱敏的摘要；完整正文和凭据不进入控制台。 */
export function toErrorSummary(error: unknown): string {
  return errorMessage(error)
    .replace(SECRET_PATTERN, (_match, bearer: string | undefined, key: string | undefined) =>
      bearer ? `${bearer}[REDACTED]` : `${key}[REDACTED]`,
    )
    .replace(/[\r\n]+/g, " ")
    .slice(0, 300);
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
