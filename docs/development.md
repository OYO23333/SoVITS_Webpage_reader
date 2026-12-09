# 开发文档 v2

> 文档版本：v2
>
> 更新日期：2026-12-09
>
> 适用版本：GPT-SoVITS Reader 0.1.0（WXT 0.19 / Chrome MV3）
>
> 读者：第一次接手本项目的开发者

本文是上手与排障手册；AI 助手的工作约束见仓库根目录 `CLAUDE.md`，协议与设计细节见 `docs/` 下其余文档。测试与打包见 `docs/testing-and-release.md`。

## v2 更新内容

- 补充 2026-12-02 本机 Fabric 连接成功记录（`127.0.0.1:9881/v1`、角色 `run_v1`）。
- 明确开发产物 `.output/chrome-mv3-dev` 与生产产物 `.output/chrome-mv3` 的区分（`outDirTemplate` 加 `{{modeSuffix}}`），并补充 `localhost:3000` CSP 排障。
- 修正 LRU 已接入合成写入路径的说明。
- 增加已知问题清单、排障表与下一阶段优先级。
- 2026-12-03：完成多模块代码审查；修正已经修复却仍标为待办的问题，新增播放回归测试，并补充当前功能边界与剩余风险。
- 2026-12-05：接入自动化测试与打包环境；完成结构优化（Offscreen 播放器归位、浮层组件独立、控制器拆分、死代码清理）。
- 2026-12-06：补齐人工验收项对应的自动回归；修复清缓存后恢复、历史关闭再开启、非法地址校验；补 16/48/128 图标与发布包校验；日志摘要增加敏感字段脱敏。
- 2026-12-09：同步当前测试规模，补充消息载荷运行时校验与发送方策略说明。

## 当前架构状态（2026-12-06）

- 分支：`feat/SpeechSynthesisOptimization-ParameterSettings`（与 `main` 同一 tree）。Side Panel 保持移除；阅读 UI 已由 Popup 一键提取朗读、`workbench.html` 工作台和页面内 Shadow DOM 浮层接管。
- 分层与依赖方向见 `docs/architecture.md`；本文只保留上手与排障信息。
- 结构优化：`PlaybackController` 拆出 `playback-runtime-state`、`playback-restore`、`playback-persistence`、`playback-effects`、`highlight-target`、`playback-gateway` 与 `serial-queue`；控制器仍约 710 行，持久化读写已移出（`chrome.storage.session`/`local` 的 key 与串行队列集中在 `playback-persistence.ts`）。
- Offscreen 播放器位于 `entrypoints/offscreen/audio-player.ts`，不再占用 `services/` 命名。
- 浮层 UI 位于 `components/floating/`，阅读编辑组件留在 `components/reader/`。
- 已删除无调用表单、重复定位器、设置 store、重复 fallback/selection 与转发空文件；`core/extraction/sanitize.ts`、`site-rules.ts` 因始终无调用方也已删除。
- 生产 manifest 仍不含 `sidePanel`、`host_permissions`、开发 CSP 或 `localhost:3000`。

## 1. 当前状态

| 项目                                            | 状态                                                                                           |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| GPT-SoVITS Fabric `GET /v1/audio/voices`        | 本机实测通过                                                                                   |
| GPT-SoVITS Fabric `POST /v1/audio/speech`       | 本机实测返回 WAV                                                                               |
| 扩展设置页「读取角色」                          | 本机实测通过，角色 `run_v1` 可选中                                                             |
| 扩展「连接测试与试听」                          | 2026-12-02 本机实测连接成功                                                                    |
| 网页提取、分句、保存、分句朗读                  | Popup 提取朗读、Workbench 编辑/点读、页面浮层播控已接入；真实 Chrome 交互待人工验收            |
| 高级合成参数（语言/切分/采样/语速）             | 已实现，按 Profile 条件显示                                                                    |
| 文章/句子历史协议与 `segmentHistory`（0–50 条） | 已实现，schema v3；修改上限立即裁剪/隐藏，Workbench 可查看                                     |
| 旧 `gpt-sovits-api-v2`（`POST /tts`）           | 已实现，未在真实部署验证                                                                       |
| Playwright E2E                                  | 已接入，当前 5 个 spec / 21 项用例（含 SW 冷启动恢复、Offscreen 重建、清缓存重合成、历史恢复） |

本轮实测配置：

```text
接口类型：GPT-SoVITS Fabric（OpenAI 兼容）
服务地址：http://127.0.0.1:9881/v1
请求超时：180 秒（存储 `timeoutMs=180000`）
声音预设：默认声音
角色：run_v1（run_v1）
语速：1
音频缓存：512 MB 上限
```

连接成功时，后台返回的提示形如：

```text
服务可达，角色「run_v1」返回了 NNN.N KB WAV。（NNN ms）
```

设置页同时会用 Offscreen 的独立 Audio 播放试听；试听不打断正在朗读的文章。

## 2. 环境要求

- Node.js >= 26（本机与 CI 均实测 Node 26；pdfjs-dist 6 在 Node 22/24 下缺少 `Promise.try` 与 `Uint8Array.prototype.toHex`，PDF 单元测试会超时）
- pnpm 10
- Chrome / Chromium（支持 MV3、Offscreen Document、Popup 与扩展设置页）
- 本机 GPT-SoVITS Fabric，已启动并开启 OpenAI 兼容接口
- 默认 Fabric 地址：`http://127.0.0.1:9881/v1`

首次安装：

```bash
pnpm install
```

## 3. 开发模式与生产模式不要混用

这是本项目最容易踩的坑。WXT 的开发产物和生产产物必须是两个目录。WXT 0.19 的默认输出模板是 `{{browser}}-mv{{manifestVersion}}`，**不含 `{{modeSuffix}}`**，所以不做配置时 `pnpm dev` 和 `pnpm build` 都会写进 `.output/chrome-mv3`——这正是「开发服务器 + 生产目录」混用的根源。`wxt.config.ts` 已显式设置：

```ts
outDirTemplate: "{{browser}}-mv{{manifestVersion}}{{modeSuffix}}",
dev: { server: { port: 3000 } }
```

| 模式       | 命令         | 输出目录                 | 是否注入 `localhost` 脚本 | 端口 |
| ---------- | ------------ | ------------------------ | ------------------------- | ---- |
| 开发 / HMR | `pnpm dev`   | `.output/chrome-mv3-dev` | 是                        | 3000 |
| 生产       | `pnpm build` | `.output/chrome-mv3`     | 否                        | —    |

### 3.1 开发模式

```bash
pnpm dev
```

要求：

1. 终端保持运行，不要关闭。
2. 在 `chrome://extensions` 加载 WXT 打印的开发目录：
   `.output/chrome-mv3-dev`
3. 开发版 manifest 会自动加入类似下面的 CSP 与 host 权限，不需要手改 `wxt.config.ts`：

```json
{
  "content_security_policy": {
    "extension_pages": "script-src 'self' 'wasm-unsafe-eval' http://localhost:3000; object-src 'self';"
  }
}
```

4. 确认开发服务器在监听：

```bash
curl -I http://localhost:3000
```

成功应返回 `HTTP/1.1 200` 或 Vite 响应头。

端口已在 `wxt.config.ts` 默认固定为 3000。注意这个端口会被**编译进** `background.js`（`ws://localhost:3000`）和开发版 CSP，所以：

- 端口被占用时 WXT 会直接启动失败，而不是悄悄换到 3001 —— 这是刻意的，避免扩展连旧端口。
- 想换端口只能改 `wxt.config.ts` 的 `dev.server.port` 后重新 `pnpm dev`，再在 `chrome://extensions` 重新加载开发版。
- 临时覆盖：`pnpm dev -p 3005`，同样必须重新加载扩展。

### 3.2 生产模式

```bash
pnpm build
```

然后在 `chrome://extensions` 加载：

```text
.output/chrome-mv3
```

生产包中**不应该**出现 `localhost:3000`、`@vite/client`、`virtual:wxt-*`。可以这样检查：

```bash
grep -R "localhost:3000\|@vite/client\|virtual:wxt" -n .output/chrome-mv3 \
  --include='*.html' --include='manifest.json'
```

还要确认 manifest 里没有开发版才有的 `tabs` 权限和 `host_permissions: ["http://localhost/*"]`：

```bash
node -e "const d=require('./.output/chrome-mv3/manifest.json');console.log(d.permissions,d.host_permissions,d.content_security_policy)"
```

生产包应输出 `host_permissions` 和 `content_security_policy` 都是 `undefined`。

没有输出即为干净。

### 3.3 出现 CSP 拦截 `localhost:3000` 时

典型报错：

```text
Loading the script 'http://localhost:3000/@vite/client' violates the following
Content Security Policy directive: "script-src 'self'".
WebSocket connection to 'ws://localhost:3000/' failed: ERR_CONNECTION_REFUSED
```

两种成因要分开看：

- **加载的是生产包**（`.output/chrome-mv3`）：它没有 `localhost:3000` 的 CSP，开发版脚本根本不该出现。说明 Chrome 里还留着旧开发版页面，或加载错了目录。
- **加载的是开发包但 server 没在跑**：`pnpm dev` 已退出、启动失败，或 Chrome 里那份开发版是上一次端口不同时构建的。

处理顺序：

1. 关闭扩展 popup、设置页和所有 `chrome-extension://...` 标签页。
2. 停止残留的 `pnpm dev`。
3. 在 `chrome://extensions` 移除旧扩展。
4. 二选一重新加载：
   - 开发：先 `pnpm dev`，再加载 `.output/chrome-mv3-dev`；
   - 生产：先 `pnpm build`，再加载 `.output/chrome-mv3`。
5. 如果错误面板仍显示旧记录，点「错误」→「清除全部」，或重启 Chrome。

错误面板是持久化日志，清掉旧记录不会影响扩展功能。

### 3.4 `NODE_ENV` 注意事项

WXT 用 `process.env.NODE_ENV ??= command === "serve" ? "development" : "production"` 决定 mode：**shell 里已有的 `NODE_ENV` 优先**。若固定为 `production`，`pnpm dev` 会按生产 mode 构建——产物落进 `.output/chrome-mv3`，没有 HMR，也没有 `localhost` CSP。开发前检查：

```bash
echo "$NODE_ENV"
```

如果输出 `production`：

```bash
unset NODE_ENV
pnpm dev
```

配置了 `outDirTemplate` 后，即使 `NODE_ENV` 没坑，也建议每次 `pnpm dev` 后确认终端打印的目录是 `.output/chrome-mv3-dev`。

## 4. 首次配置 Fabric

### 4.1 Fabric 侧

1. 启动 GPT-SoVITS Fabric。
2. 打开「其他 → API 与 MCP」。
3. 开启「OpenAI 兼容接口」。
4. 确认监听地址为 `127.0.0.1:9881`，接口根地址为 `http://127.0.0.1:9881/v1`。
5. 在「合成」页为要使用的角色选择主参考音频。参考音频建议 3–10 秒；未选择时 Fabric 会使用角色列表第一条。

### 4.2 扩展侧

1. 打开「阅读工作台 → 声音设置」。
2. 接口类型选择「GPT-SoVITS Fabric（OpenAI 兼容）」。
3. 服务地址必须以 `/v1` 结尾：
   `http://127.0.0.1:9881/v1`
4. 请求超时保持 `180` 秒（存储字段为 `timeoutMs=180000`）。Fabric 忙时最多排队 120 秒，超时还要覆盖推理时间。
5. 填写声音预设名称。
6. 点击「读取角色」。首次会弹出 host 权限请求，允许 `http://127.0.0.1:9881/*`。
7. 在角色下拉框选择角色，例如 `run_v1`。
8. 设置语速（0.5–2.0），点击「保存配置」。
9. 点击「连接测试与试听」，确认能听到测试语音。

扩展只保存 `voiceId` / `voiceName`。参考音频与参考文本由 Fabric 按角色管理，扩展不会上传，也不会伪造 `ref_audio_path` / `prompt_text`。

## 5. 架构与数据流

```text
网页
  │  chrome.scripting.executeScript + reader.js
  ▼
Content Script（提取正文 / 选区 / 高亮）
  │  chrome.tabs.sendMessage
  ▼
Popup / 后续阅读 UI（编辑、保存、开始朗读）
  │  chrome.runtime.sendMessage（类型化协议）
  ▼
Background Service Worker
  ├─ 文章、分段、进度、设置持久化
  ├─ 合成队列、重试、取消
  ├─ GPT-SoVITS Provider（Fabric / api_v2）
  └─ IndexedDB：audioCache + audioCacheMeta
  │  offscreen/play（只传 cacheKey，不传大 Blob）
  ▼
Offscreen Document
  ├─ 文章播放器 HTMLAudioElement
  └─ 试听播放器 HTMLAudioElement（独立，不打断文章）
  │  offscreen/event（sessionId、ordinal、ended/timeupdate/error）
  ▼
Background → Popup / 后续阅读 UI 的 reader:playback-changed 事件
```

关键约束：

- `offscreen/play`、`offscreen/control`、`offscreen/voice-test` 只能由 Offscreen 注册 handler；background 注册同名 handler 会抢消息，表现为“显示播放中但无声”。
- 消息入口按类型执行字段级运行时校验：`src/messaging/validate.ts` 的 `validatePayload` 校验字段是否存在、类型与枚举是否匹配，业务约束仍由各 handler 负责。
- `src/messaging/sender-policy.ts` 的 `SENDER_POLICY` / `isSenderAllowed` 按消息类型限制来源：`extension-page` 指扩展 HTML 页面；`extension-context` 指无 `sender.tab` 的扩展内部上下文（也包含扩展页面），Offscreen 消息只接受此类来源；`content-script` 指带 `sender.tab` 且 URL 不是扩展页面的本扩展内容脚本。配置写入等敏感操作仅允许 `extension-page`。所有类别都要求 `sender.id` 等于当前扩展 ID；被拒来源静默忽略，非法载荷返回 `{ ok: false, error }`，不会进入业务 handler。
- Service Worker 不是常驻播放器。当前会话写入 `chrome.storage.session` 的 `reader:activePlayback`，冷启动时由 `SessionRegistry.adopt()` 接管 Offscreen 中仍在播放的会话。
- 音频不通过 `chrome.runtime` 消息传递，只传 `cacheKey`，由 Offscreen 从 IndexedDB 读取 Blob。
- 试听缓存使用 `voice-test:` 前缀，播完即删。

## 6. 源码地图

```text
src/
├─ entrypoints/
│  ├─ background/index.ts     # 消息路由、合成调度、播放会话、快捷键
│  ├─ reader.ts               # 按需注入的内容脚本 + 浮层挂载
│  ├─ content/                # selection / highlighter
│  ├─ popup/                  # 提取朗读、快速播控、工作台入口
│  ├─ workbench/              # 正文编辑、分句点读、历史、服务与声音设置
│  └─ offscreen/              # main.ts + audio-player.ts（两个 Audio）
├─ core/
│  ├─ extraction/             # Readability 清洗与正文块提取
│  ├─ segmentation/           # 中英文分句、长句拆分、偏移
│  ├─ history/ settings/      # 历史策略、推理参数规范化
│  ├─ playback/               # controller / runtime-state / restore / effects / highlight-target
│  ├─ queue/                  # serial-queue / scheduler / retry / prefetch / session-registry
│  └─ cache/                  # cacheKey、LRU、音频读写
├─ providers/gpt-sovits/      # api-client / fabric-client / mapper / parser
├─ services/                  # article / synthesis / playback-gateway / offscreen / settings / voice-test / tab-reading
├─ storage/                   # Dexie schema、repositories、migrations
├─ messaging/                 # protocol.ts、handlers/register.ts、validate.ts、sender-policy.ts
├─ stores/                    # Zustand（player / reader / use-playback-progress）
├─ components/                # player / floating / reader / history / provider
└─ types/ utils/
```

## 7. 核心流程

### 7.1 提取与保存

1. 后续阅读 UI 调用 `chrome.scripting.executeScript` 注入 `reader.js`。
2. 内容脚本优先取选区，否则在 `document.cloneNode(true)` 副本上跑 Readability，不改原页面。
3. 清洗后返回标题、正文、来源 URL、作者、语言。
4. `article/create` 规范化文本、分句、计算 `contentHash`，写入 `articles` 与 `articleSegments`。
5. 每个分段保留 `charStart` / `charEnd` 与文本引文，供高亮和续播定位。

### 7.2 合成与缓存

1. 根据 provider、apiProfile、preset revision、角色 id/名称、推理参数、文本计算 `cacheKey`。
2. 先查 `audioCache`；命中则更新 `lastUsedAt` 与 `useCount`。
3. 未命中时创建 `synthesisJobs` 记录，调用 Provider，失败按策略重试。
4. 成功后在一个 Dexie 事务里写 `audioCache` + `audioCacheMeta`。
5. 合成写入后异步触发 LRU；每 15 秒最多检查一次，保护当前 `cacheKey`。

Fabric 请求体：

```json
{
  "model": "gpt-sovits",
  "voice": "run_v1",
  "input": "要朗读的文本",
  "response_format": "wav",
  "speed": 1
}
```

只接受 WAV 基线；音频响应上限 64 MB；错误体最多读取 16 KiB 解析结构化 `code`，用户可见摘要只保留前 300 字节。

### 7.3 播放

1. 后续阅读 UI 调用 `playback/start`；Popup 只发送暂停、继续、终止（协议 `stop`）和上下句控制。
2. Background 创建会话，确保 Offscreen Document 存在。
3. 按当前句优先、后续句预取调度合成。
4. 通过 `offscreen/play` 让 Offscreen 加载并播放对应 `cacheKey`。
5. Offscreen 上报 `timeupdate` / `ended`，Background 用 `sessionId` 与序号过滤过期事件。
6. Background 广播 `reader:playback-changed`，UI 更新进度。

## 8. 常用命令

```bash
pnpm install        # 安装依赖
pnpm dev            # 开发模式，默认输出 .output/chrome-mv3-dev
pnpm compile        # wxt prepare + tsc --noEmit
pnpm test           # Vitest 单元测试
pnpm test:coverage  # 单元测试 + 覆盖率报告
pnpm test:e2e       # 扩展 E2E（自动 build + prepare，mock TTS）
pnpm lint           # ESLint
pnpm format         # Prettier 写回
pnpm format:check   # Prettier 校验
pnpm build          # 生产构建，输出 .output/chrome-mv3
pnpm zip            # 打包分发
pnpm release:package  # 打包 + 校验发布物（ZIP + SHA256SUMS）
```

提交前按顺序执行：

```bash
pnpm compile && pnpm test:coverage && pnpm lint && pnpm format:check
```

E2E 测试需要 Chromium：`pnpm exec playwright install chromium`（首次）。

当前基线（2026-12-09 本地核对）：

- `pnpm compile`：通过（2026-12-08 基线）
- `pnpm test`：30 个测试文件 / 176 项用例通过（2026-12-09 实测；v0.2 W1 合入 T-01/T-02/T-04 后由 29/156 增至 30/176）
- `pnpm test:coverage`：与 `pnpm test` 同一套件，2026-12-09 实测 80.81% statements/lines、76.69% branches、88.05% functions（统计范围 `src/core`、`src/providers`、`src/storage`）
- `pnpm test:e2e`：当前 5 个 spec / 21 项用例（工作台、播放控制、缓存、SW 冷启动、Offscreen 重建、网页提取、挂起停止恢复、清缓存重合成、历史恢复）；本轮以 `playwright test --list` 核对，未重跑
- `pnpm lint`：通过（2026-12-08 基线）
- `pnpm build`：通过（2026-12-08 基线）
- `pnpm format:check`：通过（2026-12-08 基线）
- `pnpm release:package`：2026-12-08 打包校验通过（当时 manifest 为 `minimum_chrome_version: "150"`）；W1 后产物 manifest 已改为 `"119"`（依据见 `wxt.config.ts:22-25`、`scripts/verify-package.mjs:23-27`），该脚本在 Windows 上会因内部 `tar` 调用失败（`tar: Cannot connect to C: resolve failed`），本轮未重跑打包校验，只直接读取 `.output/chrome-mv3/manifest.json` 核对。包内含 16/48/128 图标、许可文件、ZIP 级 `.sha256` 与包内逐文件 `SHA256SUMS`

详见 `docs/testing-and-release.md`；需要人工验收的清单见 `docs/manual-acceptance.md`。

## 9. 排障

| 现象                                                         | 原因                                                                    | 处理                                                                         |
| ------------------------------------------------------------ | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| CSP 拦截 `http://localhost:3000/...`                         | 加载了生产包却残留开发版页面；或开发包加载但 server 没跑                | 换回 `.output/chrome-mv3`，或 `pnpm dev` 后重新加载 `.output/chrome-mv3-dev` |
| `ERR_CONNECTION_REFUSED` / `Failed to connect to dev server` | WXT dev server 已退出、启动失败，或 Chrome 里加载的是旧端口构建的开发包 | 保持 `pnpm dev` 运行；`curl -I http://localhost:3000`；改端口后重新加载扩展  |
| `pnpm dev` 报端口被占用                                      | 端口固定 3000，WXT 不再自动漂移到 3001                                  | 结束占用进程，或 `pnpm dev -p 3005` 后重新加载开发版扩展                     |
| `pnpm build` 后 Chrome 里扩展报错 / 清单无效                 | 之前开发版被写进了 `.output/chrome-mv3`，现在被生产包覆盖               | 生产验收加载 `.output/chrome-mv3`；开发改用 `.output/chrome-mv3-dev`         |
| Fabric 返回 `not_found` / HTTP 404                           | 服务地址少了 `/v1`                                                      | 改为 `http://127.0.0.1:9881/v1`                                              |
| 读取角色失败                                                 | Fabric 未开启 OpenAI 兼容接口，或未安装角色包                           | 在 Fabric「其他 → API 与 MCP」开启接口；确认 `GET /v1/audio/voices` 有返回   |
| `no_reference`                                               | 角色没有参考音频                                                        | 在 Fabric「合成」页为该角色选择主参考                                        |
| `reference_length`                                           | 参考音频不在 3–10 秒                                                    | 换一段 3–10 秒的干净音频                                                     |
| `busy`                                                       | Fabric 排队超过 120 秒                                                  | 降低并发/预取，或等待当前任务结束                                            |
| 连接测试成功但文章无声                                       | Offscreen、音量、缓存或播放会话异常                                     | 看 Service Worker 控制台与 Offscreen 控制台；清空音频缓存后重试              |
| 角色列表报 512 KB 超限                                       | 角色过多                                                                | 精简角色包；当前实现会拒绝超大响应                                           |
| 修改设置后仍请求旧地址                                       | 未保存，或旧配置被自动迁移                                              | 重新保存并做连接测试；检查服务地址是否以 `/v1` 结尾                          |
| 高亮落在重复文本的第一次出现处                               | 高亮协议只传文本，没有 ordinal 或 sourceLocator                         | 见第 10 节；保留段落原文偏移用于定位，不能只用 `indexOf`                     |

## 10. 已解决与剩余风险（2026-12-06）

### 已修复并有回归覆盖

| 原问题                        | 处理方式                                                                     | 验证                                                 |
| ----------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------- |
| 停止后等待中的旧启动仍播放    | 启动意图序号 + 会话/句序号二次校验 + Offscreen `applied` 应答                | `playback-controller.test.ts`                        |
| 冷启动 paused 无法继续        | 持久化句内偏移；优先 resume 同一音频，缺失时从缓存重建，缓存失效再合成       | `playback-controller.test.ts`                        |
| 重复句高亮命中首处            | 协议携带 `textQuote` / `occurrenceIndex` / `charRatio`，内容脚本多候选评分   | `highlighter.test.ts`、`highlight-target.test.ts`    |
| 改地址后仍保存旧角色          | 地址/Profile 变化清空角色；保存前校验角色来自当前服务                        | `options.spec.ts`                                    |
| 历史上限不立即裁剪            | 设置更新时裁剪 `segmentHistory`；文章历史用 `historyHidden` 逻辑隐藏         | `lifecycle.test.ts`                                  |
| LRU 并发误删/命中计数丢失     | 命中读改写放入事务；LRU 候选与删除同事务；按播放会话保护缓存键               | `lifecycle.test.ts`                                  |
| 旧 api_v2 配置被误判          | 增加空参考路径 + revision 1 条件                                             | `options.spec.ts` 与代码审查                         |
| 合成 `attempts` 恒为 0        | 重试回调上报实际请求次数                                                     | `gpt-sovits.test.ts`                                 |
| 零调用组件/重复工具           | 删除无调用表单、定位器、设置 store、重复 fallback/selection 等               | `compile` + `lint`                                   |
| 挂起播放卡“正在合成”          | 启动前先撤销旧会话与在途播放，Offscreen 控制/播放等待加超时和 `applied` 校验 | `playback.spec.ts` 挂起停止恢复用例                  |
| 清空音频后已有正文卡合成      | 保留正文与分句，只删历史/音频记录；重读时按完整缓存键重新合成                | `lifecycle.test.ts`、`playback.spec.ts` 清缓存用例   |
| 播放中清缓存后恢复无声        | 缓存删除标记 + 代次校验，暂停恢复命中失效缓存时重建并重新合成                | `playback.spec.ts` 清缓存恢复用例                    |
| Offscreen 关闭后显示播放中    | 控制/播放等待有超时；身份或 `loaded` 不符时重建 Offscreen 并从原句播放       | `playback.spec.ts` Offscreen 重建用例                |
| 历史 0 再开启全部隐藏         | 恢复时按 `updatedAt` 取最近 N 篇可见，已删除句子不复活                       | `options.spec.ts` 历史恢复用例                       |
| 非法地址先报角色错误          | 保存/试听前先 `parseBaseUrl`，ftp/带账号密码地址直接拒绝                     | `options.spec.ts` 非法地址用例                       |
| 日志可能带敏感串              | `toErrorSummary` 折叠换行、截断 300 字符并脱敏 Bearer/token/api_key/密码     | `error-summary.test.ts`                              |
| 商店图标缺失                  | 生成 16/48/128 PNG，manifest 与 `action.default_icon` 接入，打包校验尺寸     | `release:package`                                    |
| 响应体上限可被绕过            | 改为流式累计字节，超限即 `reader.cancel()`，不再依赖 Content-Length          | `gpt-sovits.test.ts` 无 Content-Length 用例          |
| 服务端 30x 被静默跟随         | `redirect: "manual"` 并拒绝 3xx/`opaqueredirect`，报 `UPSTREAM_REDIRECT`     | `gpt-sovits.test.ts` 重定向用例                      |
| 试听可读写任意缓存键          | 试听键统一 `voice-test:` 前缀，Offscreen 只接受该前缀的读取与删除            | `voice-test-key.test.ts`、`offscreen-service` 相关   |
| 浮层重复订阅播放快照          | 浮层只保留 `FloatingReadingPanel` 一处订阅，`overlay` 直接读 store           | `floating-panel.test.tsx`                            |
| 历史上限输入被初始值覆盖      | 用户编辑后置 dirty ref，晚到的 `settings/get` 不再回写输入框                 | `options.spec.ts` 历史上限用例（全量连跑两轮）       |
| E2E 用例间状态污染            | `mockReset` fixture 每例前 `POST /__reset`，含 `speechRequestsStarted` 复位  | `fixtures.ts` + 全量 E2E 连跑                        |
| 停止后旧会话被删 / 新会话丢失 | `playback-persistence.ts` 用同一串行队列执行 `session.set` 与 `remove`       | `playback-persistence.test.ts`（remove 故意慢 20ms） |
| 历史分页读满文章正文          | 先分页扫 `playbackStates`（轻量），命中后再 `articles.bulkGet`               | `history-repository.test.ts` 120 篇用例              |
| 错误提示散落在多处            | `error-catalog.ts` 集中错误码文案与接口类型判断，`toUserMessage` 只做兜底    | `error-catalog.test.ts`                              |
| 事件名裸字符串易漂移          | 内容脚本事件集中在 `content-events.ts`，播放事件在 `events.ts`               | `messaging/register.test.ts` + 全量 E2E              |

### 仍然保留的风险

1. **真实 Chrome 的人工验收**：SW 回收、Offscreen 重建、原生权限弹窗、工具栏 Popup 生命周期已在 E2E 中用 Chromium 覆盖主要路径，但目标 Windows Chrome 仍需按本文第 8 节复跑。
2. **E2E 稳定性**：当前共 5 个 spec / 21 项用例；`mockReset` fixture 已保证用例间隔离，`cold-start` 改为轮询真实偏移而非固定等待。仍需观察 CI/Windows 差异，失败时保留 trace。
3. **未接入能力**：清洗选项（跳过代码块/链接/括号）与站点规则尚未实现，当前只做 Readability + 正文块提取。
4. **消息协议集成测试**：Offscreen 专属路由、错误信封仍缺少 `tests/integration` 覆盖。
5. **真实 Fabric 与发布包**：本轮 E2E 使用 mock TTS；真实 Fabric 音质、长文本性能和 ZIP 解包加载仍需人工复验。

## 11. 下一阶段

1. 继续观察 `cold-start.spec.ts` 在 CI 与 Windows 的稳定性，失败时保留 trace。
2. 补消息协议集成测试：Offscreen 专属路由、错误信封、过期事件。
3. 真实 Fabric 与 Windows Chrome 人工验收，记录与 CI Chromium 的差异。
4. 需要时新增清洗选项与站点规则（不要先放空壳模块）；再评估自动权重切换、上传参考音频、PDF/EPUB、右键菜单。
5. 上架前准备商店截图、权限说明和发布文案；图标已补齐。

## 12. 文档维护

- 行为、接口、目录、命令变化时同步更新本文与 `CLAUDE.md`。
- 新增 API Profile 时更新 `docs/gpt-sovits-api.md` 的表格、请求映射与错误码。
- 新增 Dexie 表或索引时更新 `docs/storage-design.md`，并升 `version(n)`。
- 修改消息 type 时更新 `docs/message-protocol.md` 与 `src/messaging/protocol.ts`。
