# 技术边界勘察（R1）

> 范围：v0.1.1 代码现状。只记录代码里能读到的事实，所有结论附 `文件:行号`。
> 方法：静态阅读 + `grep`，未运行测试、未改业务代码。

## 0 结论摘要

1. Chrome 下限可以从 150 降到 119：运行时代码里只有 `src/services/offscreen-service.ts` 的三处 `chrome.offscreen.hasDocument()` 需要 150，替换为 `chrome.runtime.getContexts()`（116+）即可，播放与试听调用方无需改动。**最终目标版本为 119，不是 116**——116 本身足以运行现有代码，但 PDF.js `6.5.438` 依赖 `Promise.withResolvers`（Chrome 119+），v0.2 引入 PDF 后运行时最低由它决定；详见 §1.4。
2. `hasDocument` 在本项目里只承担「文档是否已存在」的探测；并发去重由模块级 `creating` Promise 完成，替换探测不触碰并发语义。
3. Provider 接口方法层面可扩展（3 个方法），但数据契约 `VoicePreset` 与 `ProviderConfig.apiProfile` 把 GPT-SoVITS 的参数模型写进了通用类型，第二家 Provider 只能空置或复用这些字段。
4. 三项极客功能：多角色切换「没有」、自动权重切换「半成品（占位即拒绝）」、参考音频上传「没有（只有表结构）」；后两项都被上游接口卡住，不是纯前端工作量。
5. 512 MiB 缓存上限是「软执行」：只在合成成功后触发、15 秒节流、失败只记日志，且剩余候选全是保护键时直接放弃本轮淘汰，长文播放期间可以持续超限。

## 1 Chrome 150 → 119 降级

### 1.1 项目实际用到的 API 与最低版本

| API                                                              | 最低 Chrome       | 使用点                                                                                      |
| ---------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------- |
| `chrome.offscreen`（`createDocument` / `Reason.AUDIO_PLAYBACK`） | 109               | `src/services/offscreen-service.ts:12-16`                                                   |
| `chrome.offscreen.hasDocument`                                   | 150               | `src/services/offscreen-service.ts:9,10,23`                                                 |
| `chrome.runtime.getContexts`                                     | 116（当前未使用） | —                                                                                           |
| `chrome.storage.session`                                         | 102               | `src/core/playback/playback-persistence.ts:22,27,31`                                        |
| `chrome.storage.local`                                           | 88                | `src/core/playback/playback-persistence.ts:41,47`、`src/services/settings-service.ts:63,79` |
| `chrome.scripting.executeScript`                                 | 88                | `src/services/tab-reading-service.ts:23`                                                    |
| `chrome.tabs.query/sendMessage/create`                           | 88                | `src/services/tab-reading-service.ts:20,24`、`src/entrypoints/background/index.ts:33`       |
| `chrome.permissions.contains/request`                            | 88                | `src/components/provider/OptionsPanel.tsx:84,154`                                           |
| `chrome.commands.onCommand`                                      | 88                | `src/entrypoints/background/index.ts:82`                                                    |
| `chrome.runtime.onMessage/sendMessage/getURL`                    | 88                | `src/messaging/client.ts:25`、`src/messaging/handlers/register.ts:23`                       |
| `AbortSignal.timeout`                                            | 103               | `src/providers/gpt-sovits/adapter.ts:88`                                                    |
| `Array.prototype.at`                                             | 92                | `src/core/segmentation/segment-text.ts:88`                                                  |
| `Object.hasOwn`                                                  | 93                | `src/messaging/handlers/register.ts:31`                                                     |
| `crypto.randomUUID`                                              | 92                | `src/core/queue/session-registry.ts:9`、`src/utils/id.ts:2`                                 |
| CSS Custom Highlight API（页面上下文）                           | 105               | `src/entrypoints/content/highlighter.ts:181`                                                |

表中 `88` 是 MV3 的基线；`storage`、`tabs`、`permissions`、`commands`、`runtime` 等 API 实际早于 88，这里按项目可安装的最低版本记。其余代码只用 ES2022 标准库（`tsconfig.json:3` 的 `target: "ES2022"`），没有 `Promise.withResolvers`、`Object.groupBy`、`toSorted` 之类更高版本依赖（全仓 grep 无命中）。因此 0.1.1 现有代码的真实下限是 116，瓶颈只有 `hasDocument`；**v0.2 的 119 下限来自新增的 PDF.js，不是现有代码**，见 §1.4。

版本依据：`wxt.config.ts:22-24` 的注释与 `scripts/verify-package.mjs:22` 的注释都写明「`hasDocument` 自 Chrome 150 提供（offscreen 109+，`runtime.getContexts()` 116+）」；Chrome 官方 API 页对 `hasDocument` 标注 Chrome 150+，对 `runtime.getContexts` 标注「added in Chrome 116」。

### 1.2 三处 `hasDocument()` 各自承担什么

`src/services/offscreen-service.ts` 全文 61 行：

- `:9` — `createOffscreen()` 入口的提前返回：创建事务真正开始前，若文档已存在则不再创建。
- `:10` — 共享创建事务内的第二次探测：`createOffscreen` 是模块私有函数，当前只由 `ensureOffscreen()` 在 `creating` 为空时调用（`:30-33`），正常路径不会并发进入；这一次是进入 `createDocument` 前的防御性确认，防止未来新增直接调用或异常路径对已存在文档重复创建。
- `:23` — `ensureOffscreen()` 的快速路径：绝大多数调用（每次播放、每次试听）命中这里直接返回，不进入创建流程。

三处语义相同，都是「文档是否已存在」。并发去重由 `:3` 的模块级 `creating` Promise、`:4` 的 `creatingController`、`:5` 的 `creatingWaiters` 完成（`:26-33` 共享创建、`:38-44` 幂等 release、`:46-59` finally 等待），**不是** `hasDocument` 完成的。因此替换探测实现不会改变并发行为。

### 1.3 116+ 的替代探测（可直接替换）

```ts
// src/services/offscreen-service.ts
const OFFSCREEN_PATH = "offscreen.html";

/** Chrome 116+：按 contextType + documentUrl 精确匹配；SW 重启后依然有效。 */
async function offscreenExists(): Promise<boolean> {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)],
  });
  return contexts.length > 0;
}

/** 创建失败时不要按错误文案硬判：失败后再探测一次，确实存在才吞掉。 */
async function createOffscreenDocument(signal?: AbortSignal): Promise<void> {
  try {
    await raceWithAbort(
      chrome.offscreen.createDocument({
        url: OFFSCREEN_PATH,
        reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK],
        justification: "在后台播放 GPT-SoVITS 合成的分句音频",
      }),
      signal,
    );
  } catch (error) {
    if (!(await raceWithAbort(offscreenExists(), signal))) throw error;
  }
}
```

把 `:9`、`:10`、`:23` 的 `raceWithAbort(chrome.offscreen.hasDocument(), signal)` 换成 `raceWithAbort(offscreenExists(), signal)`，`:12` 的 `createDocument` 换成 `createOffscreenDocument(signal)` 即可。`contextTypes` 若因 `@types/chrome` 版本较旧报类型错，给数组加 `as chrome.runtime.ContextType[]`。

官方对 116 以下还给了 `clients.matchAll()` 回退，但下限已是 119，不需要引入这条分支。

### 1.4 决策结果：放弃 Chrome 116，目标 119，由 PDF.js 6.5.438 决定

上面 §1.1–§1.3 是 R1 的历史勘察，结论仍然成立：**现有 0.1.1 代码在 116 上可跑**，`getContexts()` 自 116 提供。但产品决策已改变最终目标：

- **Chromium 116 不再作为兼容目标，也不进入任何验收矩阵。** 不为它保留 `clients.matchAll()` 回退，不安排 116 真机回归。
- **v0.2 最低版本定为 Chrome 119。** 决定因素不是扩展自身代码，而是 2026-12 起锁定的 PDF.js `6.5.438`：该版本 `build/pdf.mjs` 与 `build/pdf.worker.min.mjs` 直接调用 `Promise.withResolvers`（Chrome 119 起提供），`legacy/` 构建同样没有 polyfill。在 Chrome 116–118 上加载即 `TypeError`，PDF 导入功能不可用。
- **精确锁版 `6.5.438`，不使用 `^` 或 latest。** 后续升级需重跑 §1.4 的基线核对与体积 gate。
- **尚未实现。** 本轮只改文档：`wxt.config.ts:25` 的 `minimum_chrome_version` 仍是 `"150"`，`scripts/verify-package.mjs:26` 的 `REQUIRED_MIN_CHROME_VERSION` 仍是 `"150"`，`.github/workflows/ci.yml:67` 仍断言 150，`src/services/offscreen-service.ts:9,10,23` 仍调用 `hasDocument()`。0.1.1 的运行时最低版本在代码落地前一直是 150。

因此 v0.2 的版本链条是：**运行时探测改造（150→116 能力）→ PDF.js 6.5.438（把下限抬到 119）→ manifest / 打包校验 / CI / 商店文案四处统一为 119**。

### 1.5 `created` 标志为什么不够用

不要用「模块级 `created = true`」代替探测，两条失效路径：

1. **SW 回收**：模块变量随 Service Worker 终止丢失。冷启动后 `created` 为 `false`，但 Offscreen 文档可能仍在播放，于是走 `createDocument` 抛「Only a single offscreen document may be created」。
2. **文档自动关闭**：`AUDIO_PLAYBACK` 原因的 Offscreen 文档在停止播放约 30 秒后会被 Chrome 自动关闭（官方文档对该 reason 的说明）。此时 `created` 仍为 `true`，`ensureOffscreen()` 直接返回，后续 `offscreen/play` 消息无人接收，表现为「显示播放中但无声」。

`runtime.getContexts()` 是无状态探测，这两条都不存在。已有的会话接管逻辑只解决「SW 回收后接管正在播放的会话」（`src/core/playback/playback-controller.ts:73-131`，`SessionRegistry.adopt()` 在 `src/core/queue/session-registry.ts:29-35`），它不会重建 Offscreen；重建仍依赖 `ensureOffscreen()`，所以探测必须准确。

另一个现有缺口：`restoreFromStorage()` 在 SW 冷启动后直接 `run()`（`src/core/playback/playback-controller.ts:111-123`），而 `run()` 只在 `startExclusive()` 里调用过 `ensureOffscreen()`（`:206`）。如果 Offscreen 在 SW 停机期间因 30 秒无音频被关闭，恢复后的首句会直接发 `offscreen/play`（`:308`）而无人接收。建议在 `run()` 的 `requestOffscreenPlay` 前补一次 `ensureOffscreen(signal)`，或在发送失败时复探并重试一次。

补充：`hasDocument` 抛错（例如旧版 Chrome 上 API 不存在）时，`ensureOffscreen()` 会把异常直接抛给播放链路；`getContexts` 在 116 以下同样不存在，因此 `minimum_chrome_version` 必须与代码同步下调——v0.2 的目标值是 119，且必须四处（`wxt.config.ts`、`scripts/verify-package.mjs`、CI 断言、`tests/real-tts/release-zip.spec.ts`）一起改，不能只改代码不改 manifest。

### 1.6 改动是否只在一个文件

运行时只改一个文件：`hasDocument` 在运行时代码中只出现在 `src/services/offscreen-service.ts:9,10,23`（grep 结果）。但单测 `tests/unit/services/offscreen-service.test.ts:8,15` mock 了 `hasDocument`，替换后必须改成 mock `chrome.runtime.getContexts`，否则测试会走真实 API 或直接失败。

- `src/core/playback/playback-controller.ts:11` 与 `src/services/voice-test-service.ts:4` 只是 `import { ensureOffscreen }`，签名不变，无需修改。
- 版本号事实源：`wxt.config.ts:25`（`minimum_chrome_version`）、`scripts/verify-package.mjs:26`（`REQUIRED_MIN_CHROME_VERSION`；注释在 `:22-25`，明确要求与 `wxt.config.ts` 和调用点三处一致）、`.github/workflows/ci.yml:66-67`（生产 manifest 断言）、`tests/real-tts/release-zip.spec.ts:66`（断言 `"150"`，不改会直接失败）、`tests/unit/services/offscreen-service.test.ts:8-15`（mock `hasDocument`），以及 `README.md:11,90`、`docs/overview.md:12,97,153,231-233,298,334`、`docs/release-notes.md:15`、`docs/development.md:367`、`docs/testing-and-release.md:117` 的文案。

最小改动文件清单见第 5 节。

## 2 第二个 TTS Provider 的真实工作量

### 2.1 接口要求（原文）

`src/types/provider.ts:76-82`：

```ts
export interface TTSProvider {
  readonly type: ProviderType;
  testConnection(provider: ProviderConfig, preset: VoicePreset): Promise<HealthResult>;
  synthesize(request: SynthesizeRequest): Promise<SynthesizeResult>;
  /** 支持角色目录的 Profile 才实现；旧 /tts Profile 没有可选角色概念。 */
  listVoices?(provider: ProviderConfig): Promise<VoiceInfo[]>;
}
```

配套类型：

- `ProviderType`：`src/types/provider.ts:3`，当前只有 `"gpt-sovits"`。
- `ProviderConfig`（`:29-36`）：`id`、`type`、`name`、`baseUrl`、`apiProfile`、`timeoutMs`。
- `VoicePreset`（`:38-58`）：`id`、`providerId`、`name`、`textLanguage`、`promptText`、`promptLanguage`、`referenceMode`、`referenceAssetId?`、`promptAudioPath?`、`auxReferencePaths?`、`gptWeight?`、`sovitsWeight?`、`voiceId?`、`voiceName?`、`inferenceParams`、`revision`。
- `SynthesizeRequest`（`:60-65`）：`provider`、`preset`、`text`、`signal`。
- 注册表：`src/providers/registry.ts:4`，`Record<ProviderType, TTSProvider>` 穷举，`getProvider()` 在 `:5` 直接索引。

### 2.2 接 Edge-TTS

**方案 A：本地 HTTP 服务暴露 OpenAI 兼容 `/v1/audio/speech`（推荐）**

- 新增：`src/providers/edge-tts/adapter.ts`（约 100–150 行，`synthesize` + `testConnection`；`listVoices` 视服务是否提供 `/audio/voices` 决定）。
- 复用：`src/providers/gpt-sovits/api-client.ts` 的 `apiFetch`（超时、abort、错误体解析、`credentials: omit`）无需改动。
- 音频格式：`response-parser.ts` 只接受 WAV；非 WAV 会抛 `UNVERIFIED_AUDIO_FORMAT`（`src/providers/gpt-sovits/response-parser.ts:29-35`）。Edge-TTS 本地服务必须输出 riff/WAV，否则要先放开 parser 或加转码。
- 改现有：`src/types/provider.ts:3`（加 `"edge-tts"`）、`:8`（决定是否新增 Profile 还是复用 `gpt-sovits-fabric-v1` 语义）、`src/providers/registry.ts:4`、`src/messaging/validate.ts:15,108`、`src/types/settings.ts:33-41`（默认 provider 不变，但类型要允许）、`src/components/provider/OptionsPanel.tsx:14-17,44,70-78,117-129`。
- 工作量：**2–3 人日**。主要成本在设置页分支和配置校验，不在请求本身。

**方案 B：扩展直接连 Edge 的 wss**

- 新增：`src/providers/edge-tts/ws-client.ts`（SSML 组装、二进制音频帧解析、`Sec-MS-GEC` 令牌、连接重试），`adapter.ts` 包装成 `TTSProvider`。
- 改现有：同方案 A，另需确认 `optional_host_permissions` 覆盖目标域（`wxt.config.ts:35` 已是 `https://*/*`，但仍要用户逐域授权）。`AudioMimeType` 类型上已含 `audio/mpeg`（`src/types/audio.ts:1`），但 `src/providers/gpt-sovits/response-parser.ts:29-35` 仍拒绝非 WAV；走 wss 必须同时放开 parser，或在适配器内把 mp3 转成 WAV。
- 风险：MV3 SW 生命周期与长连接、上游 403/变更、无官方 SLA。
- 工作量：**5–8 人日**，且不建议作为首个第二 Provider。

### 2.3 接 OpenAI 兼容 `/v1/audio/speech`

Fabric 分支本身已经是这个形状：`src/providers/gpt-sovits/request-mapper.ts:19-40` 只发 `{model, voice, input, response_format: "wav", speed?}`。

- 新增：`src/providers/openai-tts/adapter.ts`（约 60–100 行；`synthesize` 几乎照抄 `src/providers/gpt-sovits/adapter.ts:24-38`，`testConnection` 去掉角色目录校验）。
- 改现有：与 2.2 方案 A 同一组文件（类型联合、registry、validate、settings 类型、设置页 Profile 分支）。
- 工作量：**1–2 人日**。真正的工作量是「让 UI 不再假设必须有 Fabric 角色」。

### 2.4 GPT-SoVITS 耦合点

| 耦合                                 | 证据                                                                                                                   | 影响                                                                                                                     |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `ProviderType` 是单值联合            | `src/types/provider.ts:3`；`src/providers/registry.ts:4` 穷举；`src/messaging/validate.ts:108` 白名单                  | 每加一家都要改类型、注册表、消息校验三处，漏一处就是运行时 `undefined`                                                   |
| `apiProfile` 是 GPT-SoVITS 专属枚举  | `src/types/provider.ts:8,34`；`src/messaging/validate.ts:15,111`                                                       | OpenAI/Edge 没有「Profile」概念，只能伪填或新增枚举值                                                                    |
| `synthesize` 必须带 `VoicePreset`    | `src/types/provider.ts:60-65`                                                                                          | 每家 Provider 都被迫接受一整套 GPT-SoVITS 参数                                                                           |
| `VoicePreset` 字段是 GPT-SoVITS 语义 | `src/types/provider.ts:42-56`；api_v2 映射见 `src/providers/gpt-sovits/request-mapper.ts:50-69`                        | `promptAudioPath`/`promptText`/`auxReferencePaths`/`gptWeight`/`sovitsWeight`/`textSplitMethod`/`topK`… 对 OpenAI 无意义 |
| Fabric 只接受角色 + 语速             | `src/providers/gpt-sovits/request-mapper.ts:14-40`（注释明确不接受 `ref_audio_path`/`prompt_text`）                    | 「参考音频」不是通用能力，而是 Fabric 角色管理的副作用                                                                   |
| 缓存键把预设字段全部纳入             | `src/core/cache/cache-key.ts:14-34`                                                                                    | 新 Provider 也要提供 `voicePresetId`/`revision`，否则保存与失效流程对不上                                                |
| UI 按 `apiProfile` 分支              | `src/components/provider/OptionsPanel.tsx:44`（`isFabric`）、`:331-350`（角色单选）、`:360-378`（api_v2 参考音频输入） | 第三家要么复用某分支，要么新增分支                                                                                       |
| 错误码按 GPT-SoVITS 命名             | `src/utils/error-catalog.ts:9-11` 的 `VOICE_NOT_SELECTED`/`VOICE_NOT_FOUND`/`UNSUPPORTED_PROFILE`                      | 新 Provider 要决定复用还是新增                                                                                           |

结论：**方法层是通用的，数据模型层不是。** 接第二家不会「名存实亡」到不能用，但会让 `VoicePreset` 变成「GPT-SoVITS 参数袋 + 一个 `voiceId` 字段」，OpenAI/Edge 适配器只能挑其中两三个字段用。这是当前接口的真实边界，不是实现瑕疵。

### 2.5 capabilities 接口层最小改造（只给接口，不写实现）

```ts
export interface ProviderCapabilities {
  /** 能否列出角色/声音。 */
  readonly voices: boolean;
  /** 服务端是否接受参考音频/参考文本。 */
  readonly referenceAudio: boolean;
  /** 是否支持权重切换。 */
  readonly weights: boolean;
  /** 是否支持语速。 */
  readonly speed: boolean;
  /** 是否支持文本切分方式。 */
  readonly textSplit: boolean;
  /** 是否支持 topK/topP/temperature/seed 等采样参数。 */
  readonly sampling: boolean;
  /** 单次请求的字符上限。 */
  readonly maxInputChars: number;
}

export interface TTSProvider {
  readonly type: ProviderType;
  readonly capabilities: ProviderCapabilities;
  testConnection(provider: ProviderConfig, preset: VoicePreset): Promise<HealthResult>;
  synthesize(request: SynthesizeRequest): Promise<SynthesizeResult>;
  listVoices?(provider: ProviderConfig): Promise<VoiceInfo[]>;
}
```

消费点不止两处：`src/components/provider/OptionsPanel.tsx` 内 `isFabric` 还出现在 `:78`、`:126`、`:184`、`:292`、`:330`、`:360`，`AdvancedParamsPanel` 通过 `isFabric` prop（`:34-35`）控制置灰；`src/services/settings-service.ts:53-60` 的 `listConfigurationVoices` 也用 `adapter.listVoices` 存在性判断。切 `capabilities` 时这些点要一起改，第三家 Provider 的 UI 才不需要再写 `apiProfile` 分支。

## 3 极客功能缺口

### 3.1 多角色切换：没有

证据：

- 设置结构只有单个激活预设：`src/types/settings.ts:1-14`（`activeProviderId?`、`activeVoicePresetId?`），没有角色数组或段落→角色映射。
- 读取配置只返回一组：`src/storage/repositories/preset-repository.ts:18-37`（`getActiveConfiguration`）。
- 播放时每句重新读同一组配置：`src/core/playback/playback-controller.ts:286-299`（`getActiveConfiguration()` 后直接合成），没有按 `ordinal` 选择角色的入口。
- 分句结构没有角色字段：`src/types/article.ts:35-47`（`ArticleSegment` 无 `voicePresetId`/`voiceId`）。
- UI 是单选下拉：`src/components/provider/OptionsPanel.tsx:331-350`，`selectVoice()` 在 `:144-147` 只写一个 `voiceId`。

缺口：没有「文章/段落级角色映射」的数据结构与选择 UI；播放控制器没有按句切换配置的路径。

工作量：**4–6 人日**。依据：数据结构 1 处（`ArticleSegment` 或新表）、仓储 1 处、控制器 1 处（`src/core/playback/playback-controller.ts:287`）、工作台 UI 1 处、消息协议 1 处（`src/messaging/protocol.ts`），共 5 个触点 + 1 个迁移；缓存键已含 `voicePresetId`/`voicePresetRevision`/`voiceId`（`src/core/cache/cache-key.ts:20-21,26`），不需要改缓存。

### 3.2 模型权重自动切换：半成品（占位）

已有：

- 字段：`src/types/provider.ts:50-51`（`gptWeight?`、`sovitsWeight?`）。
- 参与缓存指纹：`src/core/cache/cache-key.ts:30-31`。
- 参与预设 revision 比较：`src/core/settings/preset-revision.ts:20-21`。
- 消息校验允许：`src/messaging/validate.ts:145-146`。

缺什么：

- 实际被拒绝：`src/providers/gpt-sovits/weight-controller.ts:4-8`，`assertWeightsSupported` 只要字段非空就抛「自动权重切换尚未接入实际部署」。
- Fabric 请求体不带权重：`src/providers/gpt-sovits/request-mapper.ts:31-39` 只发 `model/voice/input/response_format/speed`。
- 没有权重列表、没有切换接口调用、没有切换失败回滚。
- UI 没有权重输入：`src/components/provider/AdvancedParamsPanel.tsx` 全文无 `gptWeight`/`sovitsWeight`。

工作量：**5–8 人日，且被上游阻塞**。依据：需要上游先提供可用的权重切换接口（Fabric 的 WebSocket JSON-RPC 尚未接入，`CLAUDE.md:149`），再实现 `weight-controller`、与合成串行化（`src/core/playback/playback-controller.ts:285` 注释已预留「权重切换与合成未来也在同一 SerialScheduler 事务内」）、失败回滚、UI 4 个触点。当前状态不能独立交付。

### 3.3 参考音频上传：没有（只有表结构）

已有：

- 表定义：`src/storage/db.ts:7-17`（`ReferenceAsset` 含 `blob`、`sha256`、`byteSize`、`lastUsedAt`），`:78` 与 `:92` 注册表与索引。
- 缓存键预留哈希槽：`src/core/cache/cache-key.ts:28-29`（`referenceMode === "server-path" ? promptAudioPath : referenceAssetId`）。

缺什么：

- 没有仓储：`src/storage/repositories/` 下只有 article/audio/history/preset/progress/segment，没有 reference-asset 仓库。
- 没有上传入口：`src/components/provider/OptionsPanel.tsx:360-378` 只让填服务端路径；`src/components/provider/AdvancedParamsPanel.tsx:61-74` 只是辅助参考音频路径 textarea，且 Fabric 下 disabled。
- 传输协议不存在：Fabric 明确不接受 `ref_audio_path`（`src/providers/gpt-sovits/request-mapper.ts:14-18`），api_v2 只接受服务端路径（`src/providers/gpt-sovits/request-mapper.ts:47-49`）。

工作量：**3–5 人日，且被上游阻塞**。依据：新增 1 个仓储 + 1 个上传组件 + 1 个哈希/去重流程 + 1 个传输字段（base64 或 multipart，取决于服务端），共 4 个触点；当前两个 Profile 都不收文件，前端做完也无法端到端验证。

## 4 缓存与首句延迟

### 4.1 512 MiB 上限是怎么执行的

- 上限值：`src/types/settings.ts:23`（`cacheLimitBytes: 512 * 1024 * 1024`）。设置页只展示用量，没有修改入口：`src/components/provider/OptionsPanel.tsx:36-39` 初始化、`:394` 渲染「已用 / 上限」。
- 触发：合成成功写入缓存后调用 `evictInBackground()`（`src/services/synthesis-service.ts:114`）。
- 节流：15 秒（`src/services/synthesis-service.ts:12-13,36-38`），同一 SW 内最多每 15 秒算一次。
- 保护键：当前所有播放会话已合成的 `cacheKey`（`src/services/synthesis-service.ts:16-33,41-44`）。
- 算法：`db.transaction` 内按 `lastUsedAt` 升序读 `audioCacheMeta`，累计 `byteSize`，从最旧开始删到 `<= limit`，跳过保护键（`src/core/cache/eviction-policy.ts:10-27`）。注释声称「单条超限也删」（`:23-24`），但保护键在 `:17` 已 `continue`，所以保护键自身超限时不会被删。
- 统计不读 Blob：`getCacheUsage()` 只扫 `audioCacheMeta`（`src/core/cache/audio-cache.ts:78-80`）。

失败路径：

1. 只有「新合成成功」才触发；纯缓存命中直接返回（`src/services/synthesis-service.ts:65-69`），不会顺带清理。
2. 清理异常只进日志（`src/services/synthesis-service.ts:46`），不重试、不提示用户，超限可以长期存在。
3. 若剩余候选全是保护键（例如当前会话已合成的句子本身超过上限），循环全部 `continue`，`victims` 为空直接 `return 0`（`src/core/cache/eviction-policy.ts:17-21`），本轮放弃淘汰；长文会话期间缓存可持续增长。
4. 事务失败（例如 IndexedDB 配额错误）同样只进日志，没有降级到 `clearAudioCache()`（`src/core/cache/audio-cache.ts:67-76` 提供全清，但没有被这里调用）。
5. `audioCacheMeta` 与实际 Blob 若不同步（历史数据、事务中断），容量统计会漂移；`src/storage/db.ts:100-115` 的 v2 回填只在升级时执行一次。
6. 没有启动时预检，也没有把 512 MiB 与浏览器实际配额关联。

### 4.2 首句延迟链路上的串行点

1. 提取：`tabs.query` → `executeScript(reader.js)` → `tabs.sendMessage`（`src/services/tab-reading-service.ts:19-29`）。
2. 入库：`article/create` → `createArticle`：`normalizeText` + 全文 `sha256`（`src/services/article-service.ts:10-12`）→ `createSegments` 全文分句与批量哈希（`:18`；`src/core/segmentation/segment-text.ts:106-137`，并发 8 在 `:23`）→ `saveArticle` 单事务写三张表（`src/storage/repositories/article-repository.ts:6-35`）。
3. 启动：`playback/start` → `ensureRestored()`（`src/core/playback/playback-controller.ts:200`）→ `getArticle`+`getSegments`（`:202`）→ `ensureOffscreen()`（`:206`）→ `requestOffscreenControl({action:"stop"})`（`:214`）→ 建会话 → 写 `loading` 进度（`:241-248`）→ `run()`（`:253-254`）。
4. 首句：单通道调度器（`src/core/queue/synthesis-scheduler.ts:7-17`）→ 读配置（`src/core/playback/playback-controller.ts:287`）→ `synthesizeSegment`（`src/services/synthesis-service.ts:61-115`：再读配置、算 cacheKey、查缓存、HTTP、写缓存）→ 读 settings（`src/core/playback/playback-controller.ts:305`）→ `offscreen/play`（`:308`）→ Offscreen 从 IndexedDB 取 Blob 并 `play()`（`src/entrypoints/offscreen/audio-player.ts:169-173`）。
5. 预取在首句确认播放后才开始（`src/core/playback/playback-controller.ts:356-364`），并且与首句共用同一个 `SerialScheduler`。

可落地的 3 个优化点：

1. **预热与提取并行**：在 background 的 `article/create` handler（`src/entrypoints/background/index.ts:24`）里，收到正文后立即并行发起 `ensureOffscreen()` 与 `getActiveConfiguration()`，不要等 `playback/start`。现状 Offscreen 创建要到 `src/core/playback/playback-controller.ts:206` 才开始，配置读取到 `:287`，都串在首句合成之前。触点：`src/entrypoints/background/index.ts:24`、`src/services/offscreen-service.ts:21`、`src/storage/repositories/preset-repository.ts:18`。
2. **首段先落库、剩余分句后台补**：`createArticle` 目前同步等全文 `createSegments`（`src/services/article-service.ts:18`）并一次性 `bulkPut`（`src/storage/repositories/article-repository.ts:11`）。改为先写首段并返回 `articleId`，让 `playback/start` 与其余分句写库并行。注意这会改变 `article/create` 的 `segmentCount` 语义（`src/messaging/protocol.ts:10`），需要同步调整返回值或改成后台补齐后再更新。触点：`src/services/article-service.ts:9-33`、`src/storage/repositories/article-repository.ts:6-35`。
3. **预取提前 + 延后全篇扫描**：预取现在要等首句 `offscreen/play` 返回 `applied` 之后才触发（`src/core/playback/playback-controller.ts:356-364`）；把触发点移到首句合成成功之后（`:300`），让 Offscreen 加载 Blob/`audio.play()` 与下一句合成重叠。同时把 `restoreCachedReady` 的全篇缓存键扫描（`:239`，`src/core/playback/cached-segments.ts:21-33`）延后到首句进入 `playing` 之后，避免与首句合成抢 WebCrypto/IndexedDB。触点：`src/core/playback/playback-controller.ts:239,300,356`、`src/core/playback/cached-segments.ts:21-33`。

不建议直接把 `SerialScheduler`（`src/core/queue/synthesis-scheduler.ts:7-17`）改成并发：它服务的是单个本机 GPT-SoVITS 实例，并发请求只会把排队压力转给服务端，首句不会更快。

附带项：每句都 `getActiveConfiguration()`（`src/core/playback/playback-controller.ts:287`）与 `scanCachedSegments` 全篇算缓存键（`src/core/playback/cached-segments.ts:14-35`，并发 8）在长文下成本明显，可在会话内缓存配置、限制扫描范围。

## 5 最小改动文件清单

| 文件                                                                                                                                                      | 改什么                                                                                    | 风险                                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `src/services/offscreen-service.ts`                                                                                                                       | 三处 `hasDocument()` 换成 `getContexts()` 探测；`createDocument` 失败后复探再决定是否吞错 | 低。并发语义不变；需保证探测与创建之间仍由 `creating` 串行 |
| `wxt.config.ts:25`                                                                                                                                        | `minimum_chrome_version` 150 → 119（v0.2 目标）                                           | 低。Chrome <119 会被安装阶段拒绝，符合预期                 |
| `scripts/verify-package.mjs:26`                                                                                                                           | `REQUIRED_MIN_CHROME_VERSION` 150 → 119                                                   | 低。注释已要求与 manifest、调用点三处一致                  |
| `.github/workflows/ci.yml:66-67`                                                                                                                          | 生产 manifest 断言 150 → 119                                                              | 低。漏改会让 CI 直接失败                                   |
| `tests/real-tts/release-zip.spec.ts:66`                                                                                                                   | 断言从 `"150"` 改为 `"119"`                                                               | 低。漏改会直接测试失败                                     |
| `tests/unit/services/offscreen-service.test.ts:8-15`                                                                                                      | mock `hasDocument` 改为 mock `chrome.runtime.getContexts`                                 | 中。不改则单测失败或走真实 API                             |
| `README.md:11,90`、`docs/release-notes.md:15`、`docs/development.md:367`、`docs/testing-and-release.md:117`、`docs/overview.md:12,97,153,231-233,298,334` | 版本说明从 150 改为 119                                                                   | 低。纯文案，需与代码同步提交                               |
| `src/providers/gpt-sovits/response-parser.ts:29-35`                                                                                                       | 若第二 Provider 返回 mp3，需放开非 WAV 拒绝或加转码                                       | 中。会改变首版「只承诺 WAV」的边界，需真实 Chrome 实测     |
| `src/types/provider.ts`                                                                                                                                   | 加 `ProviderCapabilities` 与 `readonly capabilities`                                      | 中。类型扩散到 registry、UI、settings-service，需一次改完  |
| `src/providers/registry.ts:4`                                                                                                                             | 新 Provider 注册项                                                                        | 低。`Record<ProviderType,…>` 会强制补全                    |
| `src/messaging/validate.ts:15,108-111`                                                                                                                    | 新 Provider 类型与 Profile 白名单                                                         | 中。漏改会在消息入口被拒，表现为「保存配置失败」           |
| `src/components/provider/OptionsPanel.tsx:44,331-350`                                                                                                     | 用 capabilities 替代 `isFabric` 分支                                                      | 中。涉及角色下拉、参考音频输入、高级参数三块 UI            |
| `src/core/playback/playback-controller.ts:287`                                                                                                            | 会话内缓存配置（可选优化）                                                                | 中。配置热更新语义会变，需要明确的失效时机                 |
| `src/services/synthesis-service.ts:114`                                                                                                                   | 缓存超限失败时上报/降级                                                                   | 低到中。影响后台清理策略，需补回归测试                     |
