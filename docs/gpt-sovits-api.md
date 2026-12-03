# GPT-SoVITS API 适配

扩展支持两个 API Profile，适配器按 `ProviderConfig.apiProfile` 分支，队列/UI 不直接拼请求。

| Profile                | 服务                              | 路径                                                        | 状态                         |
| ---------------------- | --------------------------------- | ----------------------------------------------------------- | ---------------------------- |
| `gpt-sovits-fabric-v1` | GPT-SoVITS Fabric OpenAI 兼容接口 | `baseUrl` 默认 `http://127.0.0.1:9881/v1` + `/audio/speech` | **本机接口与扩展端实测通过** |
| `gpt-sovits-api-v2`    | 上游 GPT-SoVITS api_v2            | `baseUrl` + `/tts`                                          | 未在真实部署验证             |

## gpt-sovits-fabric-v1

在 Fabric「其他 → API 与 MCP」开启「OpenAI 兼容接口」，复制地址填入设置页。默认端口 9881，只监听 `127.0.0.1`；API Key 任意（扩展不发 Authorization）。

### 接口

- `GET /v1/models`：返回 `gpt-sovits`。
- `GET /v1/audio/voices`：返回角色列表，实测形如
  `{"voices":[{"id":"role","name":"三处理-コユキ"},{"id":"run_v1","name":"run_v1"}]}`。
- `POST /v1/audio/speech`：直接返回音频。

### 合成请求

```json
{
  "model": "gpt-sovits",
  "voice": "role",
  "input": "要朗读的文本",
  "response_format": "wav",
  "speed": 1
}
```

- `input` 必填，最多 4096 个字符；扩展按句合成，映射层仍会在超限时抛 `TEXT_TOO_LONG`。
- `voice` 必填，角色 id 或名称（名称不区分大小写）。扩展优先使用 `voiceId`（id）。
- `response_format` 固定 `wav`。浏览器音频校验只接受 WAV 基线，覆盖 Fabric 的 `mp3` 默认值。
- `speed` 可选，0.5–2.0，映射层会夹紧。请求中的 speed 最后生效。
- 参考音频/参考文本由 Fabric 按角色管理：使用「合成」页为该角色选中的主参考，未选择时用角色列表第一条。**接口不接受** `ref_audio_path`/`prompt_text`，扩展不伪造这些字段。

### 错误码

Fabric 返回 OpenAI 风格 `{"error":{"code":"...","message":"..."}}`，`api-client` 会转成
`UPSTREAM_<code>`，`toUserMessage()` 逐项给出处理建议：

| code                  | 含义                                    |
| --------------------- | --------------------------------------- |
| `runtime_missing`     | 尚未安装运行环境                        |
| `no_reference`        | 该角色没有参考音频                      |
| `reference_length`    | 参考音频不在 3–10 秒                    |
| `busy`                | 排队等待超过 120 秒                     |
| `audio_tools_missing` | 缺少 mp3/opus/aac/pcm 转换工具          |
| `invalid_json`        | 请求体不是有效 JSON                     |
| `not_found`           | 路径不存在（通常是 baseUrl 少了 `/v1`） |

### 实测记录（2026-12-01 / 2026-12-02，本机 Fabric）

```bash
curl -sS http://127.0.0.1:9881/v1/audio/voices
# {"voices":[{"id":"...","name":"...露露-e15"},{"id":"run_v1","name":"run_v1"},{"id":"role","name":"三处理-コユキ"}]}

curl -X POST http://127.0.0.1:9881/v1/audio/speech \
  -H 'Content-Type: application/json' \
  --data-binary @speech.json -o out.wav
# HTTP 200, content-type: audio/wav, 291884 bytes, 文件头 RIFF....WAVE
```

2026-12-02 扩展端复测：设置页服务地址 `http://127.0.0.1:9881/v1`、角色 `run_v1`、超时 `180000 ms`、语速 `1`，点击“连接测试与试听”成功，Fabric 返回 WAV 并可试听。连接测试会先确认 `/audio/voices` 中存在该角色，再请求 `/audio/speech`。

Windows 下用 `curl -d '{...}'` 可能被 shell 吃掉引号，服务返回 `invalid_json`；用 `--data-binary @file` 验证。扩展用 `fetch` + `JSON.stringify`，不受影响。

## gpt-sovits-api-v2

`POST /tts`，字段见 `src/providers/gpt-sovits/request-mapper.ts` 的 `mapSynthesizeRequest()`：`text`、`text_lang`、`ref_audio_path`、`prompt_text`、`prompt_lang`、`text_split_method`、`top_k`、`top_p`、`temperature`、`speed_factor`、`media_type: "wav"`、`streaming_mode: false`。

该 Profile 需要服务端可读取的参考音频路径，且自动权重切换未锁定：填写 `gptWeight`/`sovitsWeight` 会被 `assertWeightsSupported()` 拒绝，避免假装切换成功。

## 通用约束

- 所有请求从扩展后台发出，内容脚本不直接访问 TTS。
- `apiFetch` 的超时/取消覆盖响应体读取；错误响应最多读取 16 KiB 以解析结构化 `code`，展示摘要仍截断为前 300 字节；音频上限 64 MB。
- 只接受 WAV 文件签名，非 WAV 明确报 `UNVERIFIED_AUDIO_FORMAT`。
