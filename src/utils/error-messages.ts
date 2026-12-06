import { AppError, isAbortError } from "./errors";
import { ERROR_MESSAGES, ERROR_PREFIX_MESSAGES } from "./error-catalog";

/**
 * 把内部错误码和浏览器异常转换成用户能理解、能采取动作的提示。
 * 错误码到文案的映射集中在 error-catalog.ts；这里只负责兜底与非 AppError 异常。
 * 技术细节仍由 toErrorSummary() 写入日志/任务记录，不直接展示给用户。
 */
export function toUserMessage(error: unknown): string {
  if (error instanceof AppError) {
    const exact = ERROR_MESSAGES[error.code];
    if (exact) return exact;
    for (const entry of ERROR_PREFIX_MESSAGES) {
      if (error.code.startsWith(entry.prefix)) return entry.message(error.code);
    }
    return error.message;
  }

  if (isAbortError(error)) return "操作已取消。";

  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("Cannot access contents") || message.includes("extensions gallery")) {
    return "当前页面不允许扩展注入脚本（如 chrome:// 页面或扩展商店）。";
  }

  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") {
      return "浏览器阻止了自动播放，请点击“继续”恢复朗读。";
    }
    if (error.name === "NotSupportedError") {
      return "当前音频格式不受浏览器支持，请确认服务返回的是完整 WAV。";
    }
    if (error.name === "SecurityError") {
      return "当前页面不允许扩展脚本访问，请换一个普通网页重试。";
    }
  }

  if (message.includes("Invalid URL")) {
    return "服务地址无效，请填写完整的 http:// 或 https:// 地址。";
  }
  if (message.includes("Receiving end does not exist")) {
    return "页面脚本尚未就绪，请重新点击“提取当前网页”。";
  }
  if (
    message.includes("message port closed") ||
    message.includes("Could not establish connection")
  ) {
    return "扩展后台或播放器没有响应，请关闭并重新打开扩展后重试。";
  }
  if (message.includes("No tab with id")) {
    return "目标标签页已关闭，请重新打开要朗读的网页。";
  }
  return message;
}
