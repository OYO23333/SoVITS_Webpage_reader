# CLAUDE.md

> 文档版本：v2（2026-12-03，代码审查更新）
>
> 本文件为本仓库的 AI 助手工作指引。新会话接手项目时先读此文件，再读 `docs/development.md`（上手/排障手册）与 `docs/` 下的设计文档。

## 项目概述

GPT-SoVITS 阅读器：Chrome Manifest V3 扩展，提取网页正文 → 中英文分句 → 调用本机 GPT-SoVITS 合成 → Offscreen Document 后台分句朗读。本地优先，不依赖业务后端或账号系统。

产品与技术规划见 `C:\Users\Administrator\Documents\ob笔记\AI笔记库bot\Chrome GPT-SoVITS 阅读朗读扩展规划.md`（Obsidian 笔记，仓库外）。

## 技术栈

- 前端：React 19 + Zustand，TypeScript strict（`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`）
- 构建：WXT 0.19 + Vite 5（多入口 MV3 扩展）
- 正文提取：`@mozilla/readability` + 自定义清洗
- 分句：自写正则（不用 `Intl.Segmenter`，不用 NFKC，见 `docs/text-segmentation.md`）
- 存储：IndexedDB + Dexie 4（音频 Blob）；`chrome.storage.local` 存轻量设置；`chrome.storage.session` 存当前播放会话（SW 冷启动恢复用）
- 通信：原生 `chrome.runtime` + 类型化消息（`src/messaging/protocol.ts`）
- 播放：Offscreen Document + `HTMLAudioElement`
- 测试：Vitest（单元）；Playwright E2E 尚未接入
- 包管理：pnpm 10；Node >= 20
- 后端：无业务后端。唯一外部依赖是用户本机的 GPT-SoVITS Fabric（默认 `http://127.0.0.1:9881/v1`，API Profile `gpt-sovits-fabric-v1`，OpenAI 兼容接口，**已在本机 Fabric 实测 `/audio/voices` 与 `/audio/speech`，扩展端连接测试与试听通过**）；旧 `gpt-sovits-api-v2`（`POST /tts`）保留给非 Fabric 部署，**未验证**
- 部署：开发模式 `pnpm dev` 加载 `.output/chrome-mv3-dev`；生产模式 `pnpm build` 加载 `.output/chrome-mv3`。两套产物不要混用，WXT 只在 serve 模式给开发版注入 `localhost` CSP

## 常用命令

```bash
pnpm install        # 安装依赖
pnpm dev            # 开发模式（HMR）
pnpm compile        # wxt prepare + tsc --noEmit，改完代码必须跑
pnpm test           # Vitest 单元测试
pnpm lint           # ESLint
pnpm format         # Prettier 写回
pnpm format:check   # Prettier 校验（CI 会跑）
pnpm build          # 生产构建到 .output/chrome-mv3
pnpm zip            # 打包分发
```

本机工具链安全分类服务偶尔会超时导致 `pnpm compile` 无法启动，此时如实报告"未取得验证证据"，不要声称编译/测试通过。

## 开发模式与生产模式

- `pnpm dev` → 输出 `.output/chrome-mv3-dev`，终端必须保持运行；WXT 会自动在开发版 CSP 中放行 `http://localhost:3000`，不要手改生产 manifest。目录分离靠 `wxt.config.ts` 的 `outDirTemplate: "{{browser}}-mv{{manifestVersion}}{{modeSuffix}}"`；WXT 默认模板不含 `modeSuffix`，不配这个开关开发版会写进 `chrome-mv3`。
- `pnpm build` → 输出 `.output/chrome-mv3`，不应包含 `localhost:3000`、`@vite/client`、`virtual:wxt-*`，也不应有 `host_permissions` 或开发版 CSP。
- 默认开发端口固定 3000（`dev.server.port`）。它会被编译进 `background.js` 的 `ws://localhost:3000` 和开发版 CSP，所以端口不能“自动漂移”：被占用时 `pnpm dev` 直接失败。换端口用 `pnpm dev -p 3005` 后必须重新加载扩展。
- Chrome 中移除旧扩展、关闭旧扩展页面后再重新加载对应目录。`chrome://extensions` 的错误面板会保留历史错误，必要时「清除全部」。
- 若出现 `script-src 'self'` 拦截 `localhost:3000`，先确认 Chrome 加载的是哪个目录、开发服务器是否在跑，不要把开发版脚本塞进生产包。
- 开发前检查 `NODE_ENV`；WXT 用 `NODE_ENV ??= command === "serve" ? "development" : "production"`，已有值优先。若为 `production`，先 `unset NODE_ENV` 再 `pnpm dev`，否则 `pnpm dev` 会按生产 mode 构建进 `.output/chrome-mv3`。

## 本机已验证配置（2026-12-02）

```text
接口类型：gpt-sovits-fabric-v1
服务地址：http://127.0.0.1:9881/v1
请求超时：180000 ms
角色：run_v1（run_v1）
语速：1
缓存上限：512 MB
```

设置页「读取角色」「保存配置」「连接测试与试听」均已通过；连接测试会先校验 `/audio/voices` 中存在该角色，再请求 `/audio/speech` 并返回 WAV。

## 项目结构

```text
src/
├─ entrypoints/
│  ├─ background/index.ts     # Service Worker：消息路由、调度、快捷键
│  ├─ reader.ts               # 按需注入的内容脚本（reader.js），提取 + 高亮
│  ├─ content/                # selection / locator / highlighter（被 reader.ts 引用）
│  ├─ popup/                  # 现有快速播控 + 声音设置入口
│  ├─ options/                # 服务地址、声音预设、缓存管理
│  └─ offscreen/              # 音频播放（普通 HTML 入口，不用 defineUnlistedScript）
├─ core/                      # 纯逻辑，不依赖 React 和 Chrome API，便于单测
│  ├─ extraction/  ├─ segmentation/  ├─ queue/  ├─ cache/  └─ playback/
├─ providers/gpt-sovits/      # API 适配器：api-client / fabric-client / request-mapper / response-parser
├─ services/                  # 编排层：article / synthesis / playback(offscreen) / settings / voice-test
├─ storage/                   # Dexie schema、repositories、migrations 记录
├─ messaging/                 # protocol.ts 集中定义消息；handlers/register.ts 按上下文注册
├─ stores/                    # Zustand（player-store / settings-store）
├─ components/                # player / reader / provider
└─ types/  utils/
tests/unit/                   # Vitest；tests/integration、tests/e2e 目前只有 README
docs/                         # development（上手/排障）/ architecture / message-protocol / storage-design / text-segmentation / gpt-sovits-api
```

## 架构红线（改动前必读）

1. **消息路由按上下文划分**：`offscreen/play`、`offscreen/control`、`offscreen/voice-test` 只能由 Offscreen 监听，background 不得注册同名 handler，否则会抢走消息导致"显示播放中但无声"。`registerMessageHandler` 接受 `Partial<HandlerMap>`，只注册本上下文负责的 type。
2. **SW 不是常驻播放器**：会话靠 `chrome.storage.session` 的 `reader:activePlayback` 恢复，`SessionRegistry.adopt()` 接管 Offscreen 里仍在播放的会话。`timeupdate` 可纠正落后的持久化序号；过期序号丢弃，当前 `ended` 推进下一句。已有冷启动与并发单测，但 `paused` 冷恢复与停止期间启动仍存在已复现问题。
3. **Offscreen 里有两个 Audio**：文章播放器 + 独立试听播放器（`playback-service.ts`）。试听不打断文章；试听缓存以 `voice-test:` 前缀写入，播完即删。
4. **过期请求丢弃而不是报错**：`AudioPlayer.play()` 用 `loadSequence` 序号使在途加载失效，被取代的 play 静默 return，不得用新会话的 sessionId/ordinal 上报 error。
5. **缓存键包含音色指纹**（provider/apiProfile/preset revision/角色 id 与名称/权重/参考音频/推理参数），不允许只按 `textHash` 查 `audioCache`。
   Fabric Profile 的参考音频与参考文本由 Fabric 按角色管理，扩展只保存 `voiceId`/`voiceName`。
6. **缓存统计走 `audioCacheMeta` 轻量表**（schema v2），不要把 `audioCache.toArray()` 全量 Blob 读进内存。LRU 在合成写入后异步触发，保护当前 cacheKey。
7. **分段保留原文偏移**：`splitText` 返回 `charStart/charEnd`，短句合并取原文切片，不插入空格。`createSegments` 哈希并发上限 8。
8. **高亮用 CSS Custom Highlight API**（`content/highlighter.ts`），动态注入 `::highlight(reader-current)` 样式，不支持时回退 outline；文本索引带 MutationObserver 失效缓存，不要每句全页扫两遍。当前仅按文本查找首个匹配，重复句定位仍待修复。
9. **正文提取在 `document.cloneNode(true)` 副本上运行**，不改原页面；内容脚本有 `__gptSovitsReaderReady__` 注入守卫，避免监听器累积。

## 代码规范

- ESLint（`@typescript-eslint/no-explicit-any: error`、`no-unused-vars: error`）+ Prettier（`printWidth 100`、双引号、trailing comma all）
- 组件文件 PascalCase（`PlayerControls.tsx`）；工具/服务/仓库文件 kebab-case（`article-service.ts`）；工具函数 camelCase；常量 UPPER_SNAKE_CASE
- 中文 UI 文案与注释；错误消息面向用户、可定位问题
- 不在 JSX 里写超长单行；优先多行标签 + 显式 props
- 提交前按顺序跑：`pnpm compile && pnpm test && pnpm lint && pnpm format:check`

## 开发流程

1. 从 `main` 切功能分支，不要把实验性改动直接堆在 `main`
2. 开发 + 单元测试 + 本地实测：开发模式加载 `.output/chrome-mv3-dev`，生产验收加载 `.output/chrome-mv3`
3. 提交 PR，审查通过后合并
4. CI 必须全绿：`compile / test / lint / format:check / build`。2026-12-03 审查时 compile / lint / format:check / build 通过；测试在加入 2 项回归后有 41 项通过、2 项失败，不能称当前全绿。

## 安全与隐私

- `baseUrl` 只允许 http/https，拒绝内嵌账号密码；TTS 主机权限按需 `chrome.permissions.request`
- 所有 fetch 必须可中止、有超时，**且超时/取消要覆盖响应体读取**：`apiFetch` 把 fetch 与 consume 回调都放进 `consumeWithAbort()` 的 `Promise.race`，即使底层流不响应 AbortSignal，超时也能结束调用；`readTextLimited` 的 `reader.cancel()` 不 await
- 错误体最多读取 16 KiB 以解析结构化 `code`；展示给用户的错误摘要截断为前 300 字节；音频响应上限 64 MB
- 用户可见错误统一走 `src/utils/error-messages.ts` 的 `toUserMessage()`（后台响应、播放状态、设置页、Popup）；技术摘要只进日志与 `synthesisJobs.errorMessage`。新增错误码时同步补 `toUserMessage` 分支
- 不申请永久 `<all_urls>`；TTS 请求只从扩展后台发出，不从内容脚本发出
- 日志只记录时间、耗时、状态码与截断错误摘要，不记录完整正文、参考文本、token
- 试听与文章音频隔离，避免互相覆盖状态

## 数据库（Dexie，schema v3）

- `providers`（id, type, updatedAt）：TTS 服务配置
- `voicePresets`（id, providerId, updatedAt）：声音预设，含 revision 用于缓存失效
- `referenceAssets`（id, sha256, lastUsedAt）：上传参考音频（预留，当前用服务端路径）
- `articles`（id, sourceUrl, contentHash, lastOpenedAt, [sourceUrl+contentHash]）
- `articleSegments`（id, articleId, [articleId+ordinal], textHash）：含 charStart/charEnd、sourceLocator
- `audioCache`（cacheKey, textHash, lastUsedAt, byteSize, [voicePresetId+voicePresetRevision]）：Blob
- `audioCacheMeta`（cacheKey, lastUsedAt, byteSize）：v2 新增，LRU/用量统计不加载 Blob
- `playbackStates`（articleId, status, updatedAt）：阅读进度
- `synthesisJobs`（id, articleId, segmentId, playbackSessionId, status, cacheKey, [status+priority]）：合成任务记录
- `segmentHistory`（id, playedAt, articleId, [articleId+ordinal]）：真正开始播放的句子摘要与 cacheKey，不复制 Blob；0–50 条由 `AppSettings.historyLimit` 控制

新增表/索引必须升 `version(n)` 并在 `storage/migrations/index.ts` 记录；升级逻辑放 `db.ts` 的 `.upgrade()`。

## 已知未完成 / 待验证

- Fabric OpenAI 兼容接口已在本机实测（`http://127.0.0.1:9881/v1`，`GET /audio/voices`、`POST /audio/speech` 返回 WAV；扩展端连接测试与试听通过，角色 `run_v1`）；旧 `gpt-sovits-api-v2` 仍未在真实部署验证
- 参考音频/参考文本选择在 Fabric「合成」页完成，扩展只选择角色；Fabric 原始 WebSocket JSON-RPC（需本机 Bearer 凭据）未接入
- 自动权重切换、上传参考音频、站点规则、PDF/EPUB、右键菜单（`contextMenus` 权限已声明但菜单未注册）未实现
- E2E / Playwright 未接入；Offscreen、权限、冷启动恢复需在目标 Chrome 实测
- 多 Provider 类型当前只有 `gpt-sovits`
- 原 Side Panel 及其正文编辑/历史面板已移除，后续重新开发阅读 UI；现有 Popup 仅提供播控与设置入口
- 2026-12-03 审查确认：停止期间旧启动仍可能发送播放、冷启动 `paused` 恢复后不能继续、重复句高亮定位首处、修改服务地址后保留旧角色、历史上限未立即裁剪、LRU 存在并发淘汰竞态。完整清单与验证证据见 `docs/development.md` 的「已知问题」
