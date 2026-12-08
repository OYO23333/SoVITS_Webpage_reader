import { canonicalizeBaseUrl } from "@/core/settings/base-url";

/**
 * @deprecated 使用 {@link canonicalizeBaseUrl}。保留该导出兼容既有调用点与测试。
 */
export function parseBaseUrl(value: string): string {
  return canonicalizeBaseUrl(value);
}
