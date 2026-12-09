/**
 * 错误码的唯一登记处：用户提示、连接测试的分类判断都从这里读。
 * 新增错误码时只改这一个文件，不要再往 if 链里加分支。
 */
export const ERROR_MESSAGES: Record<string, string> = {
  TIMEOUT: "请求超时，GPT-SoVITS 可能仍在推理。请稍后重试，或检查服务是否过载。",
  NETWORK_ERROR: "无法连接 GPT-SoVITS。请确认服务已启动、地址正确，并已授权该主机访问。",
  INVALID_URL: "服务地址无效。Fabric 的 OpenAI 兼容地址形如 http://127.0.0.1:9881/v1。",
  UNSUPPORTED_PROFILE: "当前接口类型不受支持，请在设置页重新选择接口类型。",
  VOICE_NOT_SELECTED: "还没有选择角色。请到设置页点击“读取角色”，选择一个 Fabric 角色后再试。",
  VOICE_NOT_FOUND: "设置里的角色在 Fabric 中不存在。请重新读取角色列表后选择，或确认角色包仍在。",
  TEXT_TOO_LONG: "这一句超过 4096 个字符，Fabric 无法一次合成。请缩短文本后重试。",
  INVALID_VOICES: "读取角色列表失败。请确认 Fabric 已开启“OpenAI 兼容接口”，且地址以 /v1 结尾。",
  NO_VOICES: "读取角色列表失败。请确认 Fabric 已开启“OpenAI 兼容接口”，且地址以 /v1 结尾。",
  UPSTREAM_runtime_missing: "Fabric 尚未安装运行环境。请先在 Fabric 首页下载并安装运行环境。",
  UPSTREAM_no_reference:
    "该角色没有参考音频。请在 Fabric「合成」页为该角色选择一条 3–10 秒的参考音频。",
  UPSTREAM_reference_length:
    "该角色的参考音频不在 3–10 秒之间。请在 Fabric「合成」页换一条参考音频。",
  UPSTREAM_busy: "Fabric 正忙，排队等待超过 120 秒。请等当前合成结束后重试。",
  UPSTREAM_audio_tools_missing:
    "Fabric 缺少音频转换工具。本扩展固定请求 WAV，请安装完整运行环境后重试。",
  UPSTREAM_invalid_json: "Fabric 判定请求体不是有效 JSON。请确认服务地址以 /v1 结尾，并重试。",
  UPSTREAM_not_found: "接口路径不存在。Fabric 的服务地址应为 http://127.0.0.1:9881/v1。",
  INVALID_AUDIO: "服务返回的内容不是有效音频。请检查 API Profile 和接口路径是否匹配。",
  UNVERIFIED_AUDIO_FORMAT: "当前只支持 WAV 音频。请在 GPT-SoVITS 中启用 WAV 输出后重试。",
  AUDIO_TOO_LARGE: "音频响应超过 64 MB，已停止读取。请检查服务是否返回了错误内容。",
  AUDIO_CACHE_MISS: "音频缓存已失效，请重新播放当前句。",
  OFFSCREEN_UNAVAILABLE: "后台播放器未能启动，请点击“继续”重试。",
  OFFSCREEN_TIMEOUT: "后台播放器未能加载当前句。请点击“终止”，再点击“开始朗读”重试。",
  OFFSCREEN_UNSUPPORTED: "当前浏览器版本过低，无法创建后台播放器。请升级到 Chrome 119 或更高版本。",
  PLAYBACK_NOT_APPLIED: "后台播放器未能加载当前句。请点击“终止”，再点击“开始朗读”重试。",
  INVALID_CACHE_KEY: "试听缓存键无效，请重新点击试听。",
  UPSTREAM_REDIRECT: "GPT-SoVITS 返回了重定向，已拒绝跟随；请检查服务地址是否正确。",
  HTTP_401: "GPT-SoVITS 拒绝访问。请检查服务是否开启了 Token 或访问控制。",
  HTTP_403: "GPT-SoVITS 拒绝访问。请检查服务是否开启了 Token 或访问控制。",
  HTTP_404: "接口路径不存在。Fabric 需要开启 OpenAI 兼容接口，地址填写到 /v1 为止。",
  HTTP_429: "请求过于频繁，GPT-SoVITS 已限流。请稍后重试或降低预取数量。",
  PDF_EMPTY_INPUT: "这个 PDF 是空文件，没有可提取的内容。",
  PDF_INVALID_INPUT: "无法读取这个文件，请重新选择 PDF。",
  PDF_INVALID_PDF: "无法解析这个 PDF：文件可能已损坏，或并不是 PDF。",
  PDF_PASSWORD_PROTECTED: "这个 PDF 有密码保护，暂不支持导入。请先解除密码后重试。",
  PDF_WORKER_UNAVAILABLE: "PDF 解析组件没有加载成功。请重新加载扩展后再试。",
  PDF_EXTRACTION_FAILED: "PDF 解析失败，请确认文件完整后重试。",
  PDF_TOO_LARGE: "PDF 超过 50 MB，暂不支持导入。请压缩或拆分后再试。",
  PDF_NOT_PDF: "选择的文件不是 PDF，请选择 .pdf 文件。",
};

/** 前缀级兜底：具体错误码优先，命中前缀时再用模板生成提示。 */
export const ERROR_PREFIX_MESSAGES: Array<{ prefix: string; message: (code: string) => string }> = [
  {
    prefix: "UPSTREAM_",
    message: (code) =>
      `Fabric 拒绝了本次合成（${code.slice("UPSTREAM_".length)}）。请检查角色、参考音频和文本。`,
  },
  { prefix: "HTTP_5", message: () => "GPT-SoVITS 服务内部错误。请查看服务端日志后重试。" },
  {
    prefix: "HTTP_4",
    message: (code) => `请求被服务拒绝（${code}）。请检查参考音频、语言和推理参数。`,
  },
];

/**
 * 走到这些错误说明路由与鉴权已通过，问题出在请求内容或运行环境，
 * 连接测试据此判断「接口类型选对了」。
 */
const PROFILE_MATCHED_PREFIXES = ["UPSTREAM_"];
const PROFILE_MATCHED_CODES = new Set(["VOICE_NOT_SELECTED", "VOICE_NOT_FOUND", "TIMEOUT"]);
const PROFILE_MISMATCHED_CODES = new Set([
  "INVALID_AUDIO",
  "UNVERIFIED_AUDIO_FORMAT",
  "AUDIO_TOO_LARGE",
  "INVALID_VOICES",
  "NO_VOICES",
  "HTTP_404",
  "HTTP_405",
]);
const PROFILE_MISMATCHED_PREFIXES = ["HTTP_4"];

export function isProfileMatched(code: string | undefined): boolean {
  if (!code) return false;
  if (PROFILE_MISMATCHED_CODES.has(code)) return false;
  if (PROFILE_MISMATCHED_PREFIXES.some((prefix) => code.startsWith(prefix))) return false;
  if (PROFILE_MATCHED_CODES.has(code)) return true;
  if (PROFILE_MATCHED_PREFIXES.some((prefix) => code.startsWith(prefix))) return true;
  // 其余未登记的码（例如 HTTP_5xx、UNSUPPORTED_PROFILE）说明请求已经到达服务端，
  // 与接口类型是否匹配无关，保持原有「已匹配」的默认判断。
  return true;
}
