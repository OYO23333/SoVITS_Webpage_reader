import { AppError, isAbortError } from "./errors";

/**
 * 把内部错误码和浏览器异常转换成用户能理解、能采取动作的提示。
 * 技术细节仍由 toErrorSummary() 写入日志/任务记录，不直接展示给用户。
 */
export function toUserMessage(error: unknown): string {
  if (error instanceof AppError) {
    const code = error.code;
    if (code === "TIMEOUT") {
      return "请求超时，GPT-SoVITS 可能仍在推理。请稍后重试，或检查服务是否过载。";
    }
    if (code === "NETWORK_ERROR") {
      return "无法连接 GPT-SoVITS。请确认服务已启动、地址正确，并已授权该主机访问。";
    }
    if (code === "INVALID_URL") {
      return "服务地址无效。Fabric 的 OpenAI 兼容地址形如 http://127.0.0.1:9881/v1。";
    }
    if (code === "UNSUPPORTED_PROFILE") {
      return "当前接口类型不受支持，请在设置页重新选择接口类型。";
    }
    if (code === "VOICE_NOT_SELECTED") {
      return "还没有选择角色。请到设置页点击“读取角色”，选择一个 Fabric 角色后再试。";
    }
    if (code === "VOICE_NOT_FOUND") {
      return "设置里的角色在 Fabric 中不存在。请重新读取角色列表后选择，或确认角色包仍在。";
    }
    if (code === "TEXT_TOO_LONG") {
      return "这一句超过 4096 个字符，Fabric 无法一次合成。请缩短文本后重试。";
    }
    if (code === "INVALID_VOICES" || code === "NO_VOICES") {
      return "读取角色列表失败。请确认 Fabric 已开启“OpenAI 兼容接口”，且地址以 /v1 结尾。";
    }
    if (code === "UPSTREAM_runtime_missing") {
      return "Fabric 尚未安装运行环境。请先在 Fabric 首页下载并安装运行环境。";
    }
    if (code === "UPSTREAM_no_reference") {
      return "该角色没有参考音频。请在 Fabric「合成」页为该角色选择一条 3–10 秒的参考音频。";
    }
    if (code === "UPSTREAM_reference_length") {
      return "该角色的参考音频不在 3–10 秒之间。请在 Fabric「合成」页换一条参考音频。";
    }
    if (code === "UPSTREAM_busy") {
      return "Fabric 正忙，排队等待超过 120 秒。请等当前合成结束后重试。";
    }
    if (code === "UPSTREAM_audio_tools_missing") {
      return "Fabric 缺少音频转换工具。本扩展固定请求 WAV，请安装完整运行环境后重试。";
    }
    if (code === "UPSTREAM_invalid_json") {
      return "Fabric 判定请求体不是有效 JSON。请确认服务地址以 /v1 结尾，并重试。";
    }
    if (code === "UPSTREAM_not_found") {
      return "接口路径不存在。Fabric 的服务地址应为 http://127.0.0.1:9881/v1。";
    }
    if (code.startsWith("UPSTREAM_")) {
      return `Fabric 拒绝了本次合成（${code.slice("UPSTREAM_".length)}）。请检查角色、参考音频和文本。`;
    }
    if (code === "INVALID_AUDIO") {
      return "服务返回的内容不是有效音频。请检查 API Profile 和接口路径是否匹配。";
    }
    if (code === "UNVERIFIED_AUDIO_FORMAT") {
      return "当前只支持 WAV 音频。请在 GPT-SoVITS 中启用 WAV 输出后重试。";
    }
    if (code === "AUDIO_TOO_LARGE") {
      return "音频响应超过 64 MB，已停止读取。请检查服务是否返回了错误内容。";
    }
    if (code === "AUDIO_CACHE_MISS") {
      return "音频缓存已失效，请重新播放当前句。";
    }
    if (code === "OFFSCREEN_TIMEOUT" || code === "PLAYBACK_NOT_APPLIED") {
      return "后台播放器未能加载当前句。请点击“停止”，再点击“开始朗读”重试。";
    }
    if (code === "HTTP_401" || code === "HTTP_403") {
      return "GPT-SoVITS 拒绝访问。请检查服务是否开启了 Token 或访问控制。";
    }
    if (code === "HTTP_404") {
      return "接口路径不存在。Fabric 需要开启 OpenAI 兼容接口，地址填写到 /v1 为止。";
    }
    if (code === "HTTP_429") {
      return "请求过于频繁，GPT-SoVITS 已限流。请稍后重试或降低预取数量。";
    }
    if (code.startsWith("HTTP_5")) {
      return "GPT-SoVITS 服务内部错误。请查看服务端日志后重试。";
    }
    if (code.startsWith("HTTP_4")) {
      return `请求被服务拒绝（${code}）。请检查参考音频、语言和推理参数。`;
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
