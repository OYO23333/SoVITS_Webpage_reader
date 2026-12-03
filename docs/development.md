# 开发文档 v2

> 文档版本：v2  
> 更新日期：2026-12-03  
> 适用版本：GPT-SoVITS Reader 0.1.0（WXT 0.19 / Chrome MV3）  
> 读者：第一次接手本项目的开发者

本文是上手与排障手册；AI 助手的工作约束见仓库根目录 `CLAUDE.md`，协议与设计细节见 `docs/` 下其余文档。测试与打包见 `docs/testing-and-release.md`。

## v2 更新内容

- 补充 2026-12-02 本机 Fabric 连接成功记录（`127.0.0.1:9881/v1`、角色 `run_v1`）。
- 明确开发产物 `.output/chrome-mv3-dev` 与生产产物 `.output/chrome-mv3` 的区分（`outDirTemplate` 加 `{{modeSuffix}}`），并补充 `localhost:3000` CSP 排障。
- 修正 LRU 已接入合成写入路径的说明。
- 增加已知问题清单、排障表与下一阶段优先级。
- 2026-12-03：完成多模块代码审查；修正已经修复却仍标为待办的问题，新增播放回归测试，并补充当前功能边界与剩余风险。
- 2026-12-05：接入自动化测试与打包环境（详见 `docs/testing-and-release.md`）。

## 当前分支与审查结论（2026-12-03）

- 分支：`refactor/remove-sidepanel`，HEAD `b1a0616`。本分支在 `main` 上新增 `5ad3a57`（移除侧栏）和 `b1a0616`（分离开发/生产产物、固定默认开发端口）。
- Side Panel、历史面板和正文编辑入口已移除。Popup 现在只有声音设置入口、播放状态和播控；**没有 UI 可以提取新文章或调用 `playback/start`**。现有文章/历史消息和核心服务仍保留，等待新阅读 UI。
- `article/create`、`playback/start`、`history/*` 属于后台协议预留，不代表用户界面仍可操作。可以试听所选 Fabric 角色，不等于已验证完整网页朗读流程。
- 源码/内容脚本/样式中没有 Side Panel 残留；生产 manifest 不含 `sidePanel`、`host_permissions`、开发 CSP 或 `localhost:3000`。
- 原有 41 项测试通过。此次加入的 2 项回归测试目前失败：停止后旧启动仍播放、冷启动暂停会话无法继续。详见第 10 节。
- 审查未修改业务源码；修改了总结文档与 `tests/unit/playback/playback-controller.test.ts`。

### 已核实的旧问题状态

| 旧问题                               | 当前状态 | 证据                                                                   |
| ------------------------------------ | -------- | ---------------------------------------------------------------------- |
| 缺少高亮样式                         | 已修复   | `highlighter.ts:117-125` 注入 `::highlight(reader-current)`            |
| 启动和持久化串行化、`loading` 冷恢复 | 已修复   | `playback-controller.ts:117-120`、`:153-157`、`:195-202`；已有回归测试 |
| 长错误体丢失结构化错误码             | 已修复   | `api-client.ts:4`、`:145-155` 最多读取 16 KiB 解析，只截断展示摘要     |
| 试听缓存非事务写入                   | 已修复   | `voice-test-service.ts` 复用事务化的 `putCachedAudio`                  |
| 旧 9880/api_v2 配置可能误判为示例    | 仍存在   | `options/App.tsx:58-75`                                                |
| E2E 未接入                           | 仍存在   | `tests/e2e` 仅有 README                                                |

## 1. 当前状态

| 项目                                            | 状态                                                         |
| ----------------------------------------------- | ------------------------------------------------------------ |
| GPT-SoVITS Fabric `GET /v1/audio/voices`        | 本机实测通过                                                 |
| GPT-SoVITS Fabric `POST /v1/audio/speech`       | 本机实测返回 WAV                                             |
| 扩展设置页「读取角色」                          | 本机实测通过，角色 `run_v1` 可选中                           |
| 扩展「连接测试与试听」                          | 2026-12-02 本机实测连接成功                                  |
| 网页提取、分句、保存、分句朗读                  | 核心逻辑已实现；原侧栏已移除，当前没有从 UI 启动新文章的入口 |
| 高级合成参数（语言/切分/采样/语速）             | 已实现，按 Profile 条件显示                                  |
| 文章/句子历史协议与 `segmentHistory`（0–50 条） | 已实现，schema v3；历史 UI 已移除，裁剪仍有问题              |
| 旧 `gpt-sovits-api-v2`（`POST /tts`）           | 已实现，未在真实部署验证                                     |
| Playwright E2E                                  | 已接入，14 项通过                                            |

本轮实测配置：

```text
接口类型：GPT-SoVITS Fabric（OpenAI 兼容）
服务地址：http://127.0.0.1:9881/v1
请求超时：180000 ms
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

- Node.js >= 20（本机实测 Node 24）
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

1. 打开扩展「声音设置」。
2. 接口类型选择「GPT-SoVITS Fabric（OpenAI 兼容）」。
3. 服务地址必须以 `/v1` 结尾：
   `http://127.0.0.1:9881/v1`
4. 请求超时保持 `180000`。Fabric 忙时最多排队 120 秒，超时还要覆盖推理时间。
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
- Service Worker 不是常驻播放器。当前会话写入 `chrome.storage.session` 的 `reader:activePlayback`，冷启动时由 `SessionRegistry.adopt()` 接管 Offscreen 中仍在播放的会话。
- 音频不通过 `chrome.runtime` 消息传递，只传 `cacheKey`，由 Offscreen 从 IndexedDB 读取 Blob。
- 试听缓存使用 `voice-test:` 前缀，播完即删。

## 6. 源码地图

```text
src/
├─ entrypoints/
│  ├─ background/index.ts     # 消息路由、合成调度、播放会话、快捷键
│  ├─ reader.ts               # 按需注入的内容脚本
│  ├─ content/                # selection / locator / highlighter
│  ├─ popup/                  # 快速播控、声音设置入口
│  ├─ options/                # Fabric / api_v2 配置、角色、缓存
│  └─ offscreen/              # 两个 Audio：文章 + 试听
├─ core/
│  ├─ extraction/             # Readability + 清洗
│  ├─ segmentation/           # 中英文分句、长句拆分、偏移
│  ├─ queue/                  # 调度、重试、取消、预取
│  ├─ cache/                  # cacheKey、LRU、音频读写
│  └─ playback/               # 状态机、会话、进度
├─ providers/gpt-sovits/      # api-client / fabric-client / mapper / parser
├─ services/                  # article / synthesis / playback / settings / voice-test
├─ storage/                   # Dexie schema、repositories、migrations
├─ messaging/                 # protocol.ts、handlers/register.ts
├─ stores/                    # Zustand
├─ components/                # player / reader / provider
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

1. 后续阅读 UI 调用 `playback/start`；Popup 只发送暂停、继续、停止和上下句控制。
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

当前基线（2026-12-05，本次实际执行）：

- `pnpm compile`：通过
- `pnpm test:coverage`：51 项单测通过，覆盖率 62.11%
- `pnpm test:e2e`：14 项 E2E 通过（工作台、播放控制、缓存、SW 冷启动、网页提取）
- `pnpm lint`：通过
- `pnpm build`：通过
- `pnpm release:package`：ZIP 校验通过，无开发标记、无 host_permissions
- `pnpm format:check`：通过

详见 `docs/testing-and-release.md`。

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

## 10. 已知问题（2026-12-03 代码审查）

以下按影响排序，仅记录从当前代码与调用链确认的问题。审查中的旧问题误报已在上文单独更正，不再重复列出。

### 高优先级：先修播放控制

1. **停止后，仍在等待设置的旧启动会重新播放**（高）
   - 位置：`src/core/playback/playback-controller.ts:282-297`，相关停止逻辑在 `:502-509`。
   - 原因：合成后检查过会话，但 `await getSettings()` 与 `chrome.runtime.sendMessage()` 之间没有再次校验 `sessions.isCurrent(sessionId)`。
   - 复现：让 `getSettings()` 延迟；启动当前句，等合成完成后停止，再释放设置 Promise。旧 `run` 仍发送 `offscreen/play` 并把共享状态写为 `playing`。
   - 证据：`tests/unit/playback/playback-controller.test.ts` 的「停止后等待中的启动不会重新发送播放」失败：期望没有播放消息，实际存在。
   - 修复方向：发送播放和更新共享状态前重新校验当前会话；把会话失效与 Offscreen 已发出旧播放的撤销统一处理，并用本回归测试验证。

2. **冷启动恢复的 `paused` 会话不能继续播放**（高）
   - 位置：`src/core/playback/playback-controller.ts:83-120`、`:484-487`；`src/services/playback-service.ts:50-67`。
   - 原因：恢复只更新后台字段；Offscreen 已关闭时没有音频源。点击继续只发 `offscreen/control resume`，不会调用 `ensureOffscreen()` 或重新发送 `offscreen/play`，还会先把后台标成 `playing`。
   - 证据：回归测试「冷启动恢复 paused 会话后可以重新加载并继续播放」失败，恢复后没有播放消息，继续后仍没有。
   - 修复方向：明确区分 Offscreen 可继续与必须重新加载的恢复状态；恢复后若需从缓存加载，先确保 Offscreen 存在，用已持久化的当前句/音色参数重建播放。

### 中优先级：定位、配置和数据生命周期

3. **重复句高亮始终定位第一次出现的位置**（中）
   - 位置：`src/entrypoints/content/highlighter.ts:82-97`；调用方 `playback-controller.ts:560-571`。
   - 原因：`index.text.indexOf(text)` 总是选首个匹配，空白弹性正则也一样；消息只传 `text` 和 `scroll`。
   - 影响：文章有相同句子时，后句播放会高亮并滚动到首句。分段里保存的 `charStart` / `charEnd` / `sourceLocator` 没有传入高亮链路。
   - 修复方向：把 article/segment ordinal 或原文定位信息传到内容脚本；定位需容忍 Readability 清洗、DOM 差异和动态页面，不要简单用全局偏移硬套。

4. **修改服务地址后仍保存旧服务的角色**（中）
   - 位置：`src/entrypoints/options/App.tsx:252-258`，校验在 `:156-164`。
   - 影响：先读取 A 的角色，再改成 B 地址，仍可选中 A 角色并显示保存成功；之后试听或合成才报角色不存在。`changeProfile` 会清空角色，但直接修改地址没有同样失效处理。
   - 修复方向：地址或 Profile 变化时清空 `voices`、`voiceId`、`voiceName`，要求重新读取角色；保存前校验当前角色确实来自当前地址的目录。

5. **调低或关闭历史上限不会立即裁剪已有历史**（中）
   - 位置：`src/services/settings-service.ts:69-78`、`src/storage/repositories/history-repository.ts:68-83`。
   - 影响：例如已有 50 条句子历史，设为 5 或 0 后数据库仍保留旧记录；只有之后写入非零新历史才裁剪，重新开启后旧记录重新出现。文章历史由 `articles` / `playbackStates` 派生，也不存在关闭后清除这些记录的逻辑。
   - 修复方向：先定义“0”是暂停记录还是清除历史，再统一 UI、查询与存储语义；若承诺保留 N 条，在设置更新事务中裁剪 `segmentHistory`，文章历史需另行定义数据生命周期。

6. **LRU 候选计算与删除之间可能淘汰并发新增或正在使用的音频**（中）
   - 位置：`src/core/cache/eviction-policy.ts:10-24`；调用方 `src/services/synthesis-service.ts:22-31`。
   - 原因：先读 `audioCacheMeta` 快照并计算 victims，再另开事务删除；`protectedKeys` 只保护调用方自己的当前 key，不保护快照后由另一个合成任务写入、正在播放的 key。
   - 影响：并发写入或缓存命中后，另一个 LRU 任务可能删除新音频，后续播放报 `AUDIO_CACHE_MISS`。15 秒节流降低频率，但不是互斥保证。
   - 修复方向：在合适的事务/串行清理队列中重读元数据与候选；保护当前会话当前句和预取句；补两个清理任务与一次并发写入的测试。

### 低优先级：健壮性与维护成本

7. **旧 `gpt-sovits-api-v2` 配置仍会被自动当成示例并预填为 Fabric**（低）
   - 位置：`src/entrypoints/options/App.tsx:58-75`。
   - 影响：真实使用默认 9880 且没有 `voiceId` 的 api_v2 配置，打开设置页会显示成 Fabric 9881/v1，虽然未自动保存，但用户点击保存可能覆盖真实配置。
   - 修复方向：用首次迁移版本/显式标记识别旧示例，不能仅根据 URL、Profile 和空角色推断；不自动改写用户输入。

8. **合成任务 `attempts` 永远为 0**（低）
   - 位置：`src/storage/repositories/audio-repository.ts:12-17`、`src/services/synthesis-service.ts:65-68`。
   - 影响：最多三次的合成重试不会写入任务记录，无论成功还是失败，监控与排障均不能获得实际调用次数。
   - 修复方向：重试回调上报次数并更新任务；取消不算已执行的调用，明确字段是重试次数还是总尝试次数。

9. **侧栏移除后仍存在无调用方的表单与定位导出**（低）
   - 位置：`src/components/provider/ConnectionForm.tsx`、`TestVoiceButton.tsx`、`VoicePresetForm.tsx`、`src/entrypoints/content/locator.ts`、`highlighter.ts:152` 的 `highlightText`。
   - 影响：修改这些组件不会改变当前设置页或内容脚本行为，形成并行实现和维护误导。
   - 修复方向：决定后续 UI 复用还是删除；复用前不要假定它们已被接入。

10. **E2E 已接入，存储/缓存边界仍需补**（测试缺口）
    - 当前单元测试主要覆盖分句、Provider、设置规范化、历史迁移和部分播放路径。
    - E2E 已覆盖：工作台、播放控制、缓存、SW 冷启动恢复、网页提取（14 项通过）。
    - 仍需补：真实权限弹窗（Chrome 原生气泡，不在 DOM 内）、目标 Windows Chrome 验收、消息协议集成测试。
    - 详见 `docs/testing-and-release.md`。

## 11. 下一阶段

1. 修复停止竞态和冷启动暂停恢复，让新增 2 项回归测试通过（已修复，51 项单测通过）。
2. 决定并实现新阅读 UI 的最小路径：提取 → 保存 → 开始朗读 → 播控；同时传递分段定位信息，解决重复句高亮。
3. 修复地址变更后的角色失效，明确历史保留/关闭语义，补对应测试。
4. 修复 LRU 并发淘汰，清理或接回无调用方组件，补齐任务尝试次数。
5. ~~新 UI 可用后接入 Playwright E2E~~ **已完成**：14 项 E2E 覆盖加载扩展、打开测试页、提取、合成、播放、冷启动。
6. 补消息协议集成测试、真实 Fabric 人工验收、Windows Chrome 验收。
7. 后续再评估站点规则、自动权重切换、上传参考音频、PDF/EPUB、右键菜单。

## 12. 文档维护

- 行为、接口、目录、命令变化时同步更新本文与 `CLAUDE.md`。
- 新增 API Profile 时更新 `docs/gpt-sovits-api.md` 的表格、请求映射与错误码。
- 新增 Dexie 表或索引时更新 `docs/storage-design.md`，并升 `version(n)`。
- 修改消息 type 时更新 `docs/message-protocol.md` 与 `src/messaging/protocol.ts`。
