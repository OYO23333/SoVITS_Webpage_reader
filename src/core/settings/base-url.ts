import { AppError } from "@/utils/errors";

/**
 * 把服务地址收敛成唯一形态：只保留 origin + pathname，去掉末尾斜杠、query 与 hash。
 * URL 解析本身负责协议/主机小写、默认端口省略与路径编码。
 *
 * 非法输入统一抛 AppError("INVALID_URL")，调用方不再各自实现校验。
 */
export function canonicalizeBaseUrl(value: string): string {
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
    throw new AppError("INVALID_URL", "服务地址不能嵌入账号密码");
  }
  // query/hash 不属于接口地址；apiFetch 一直只用 origin + pathname。
  url.search = "";
  url.hash = "";
  return url.href.replace(/\/+$/, "");
}
