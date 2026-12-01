import { toErrorSummary } from "./errors";

export const logger = {
  info(message: string, detail?: unknown): void {
    console.info(`[Reader] ${message}`, detail ?? "");
  },
  error(message: string, error: unknown): void {
    console.error(`[Reader] ${message}`, toErrorSummary(error));
  },
};
