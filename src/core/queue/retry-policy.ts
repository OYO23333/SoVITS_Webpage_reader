import { AppError, isAbortError } from "@/utils/errors";
import { delay } from "@/utils/time";

export async function withRetry<T>(
  task: () => Promise<T>,
  signal: AbortSignal,
  onAttempt?: (attempts: number) => void,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    signal.throwIfAborted();
    onAttempt?.(attempt + 1);
    try {
      return await task();
    } catch (error) {
      if (isAbortError(error) || signal.aborted) throw error;
      lastError = error;
      if (!(error instanceof AppError) || !error.retryable || attempt === 2) throw error;
      await delay(300 * 2 ** attempt, signal);
    }
  }
  throw lastError;
}
