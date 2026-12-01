# 开发文档 v2

> 文档版本：v2  
> 更新日期：2026-12-02  
> 适用版本：GPT-SoVITS Reader 0.1.0（WXT 0.19 / Chrome MV3）  
> 读者：第一次接手本项目的开发者

本文是上手与排障手册；AI 助手的工作约束见仓库根目录 `CLAUDE.md`，协议与设计细节见 `docs/` 下其余文档。

## v2 更新内容

- 补充 2026-12-02 本机 Fabric 连接成功记录（`127.0.0.1:9881/v1`、角色 `run_v1`）。
- 明确开发产物 `.output/chrome-mv3-dev` 与生产产物 `.output/chrome-mv3` 的区分，并补充 `localhost:3001` CSP 排障。
- 修正 LRU 已接入合成写入路径的说明。
- 增加已知问题清单、排障表与下一阶段优先级。

## 1. 当前状态

| 项目                                      | 状态                               |
| ----------------------------------------- | ---------------------------------- |
| GPT-SoVITS Fabric `GET /v1/audio/voices`  | 本机实测通过                       |
| GPT-SoVITS Fabric `POST /v1/audio/speech` | 本机实测返回 WAV                   |
| 扩展设置页「读取角色」                    | 本机实测通过，角色 `run_v1` 可选中 |
| 扩展「连接测试与试听」                    | 2026-12-02 本机实测连接成功        |
| 网页提取、分句、保存、分句朗读            | 已实现，仍需在更多站点实测         |
| 高级合成参数（语言/切分/采样/语速）       | 已实现，按 Profile 条件显示        |
| 文章历史 + 句子音频历史（0–50 条）        | 已实现，schema v3                  |
| 旧 `gpt-sovits-api-v2`（`POST /tts`）     | 已实现，未在真实部署验证           |
| Playwright E2E                            | 未接入                             |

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
- Chrome / Chromium（支持 MV3、Offscreen Document、Side Panel）
- 本机 GPT-SoVITS Fabric，已启动并开启 OpenAI 兼容接口
- 默认 Fabric 地址：`http://127.0.0.1:9881/v1`

首次安装：

```bash
pnpm install
```

## 3. 开发模式与生产模式不要混用

这是本项目最容易踩的坑。WXT 的开发产物和生产产物是两个目录：

| 模式       | 命令         | 默认输出目录             | 是否注入 `localhost` 脚本 |
| ---------- | ------------ | ------------------------ | ------------------------- |
| 开发 / HMR | `pnpm dev`   | `.output/chrome-mv3-dev` | 是                        |
| 生产       | `pnpm build` | `.output/chrome-mv3`     | 否                        |

### 3.1 开发模式

```bash
pnpm dev
```

要求：

1. 终端保持运行，不要关闭。
2. 在 `chrome://extensions` 加载 WXT 打印的开发目录，默认是：
   `.output/chrome-mv3-dev`
3. 开发版 manifest 会自动加入类似下面的 CSP 与 host 权限，不需要手改 `wxt.config.ts`：

```json
{
  "content_security_policy": {
    "extension_pages": "script-src 'self' 'wasm-unsafe-eval' http://localhost:3001; object-src 'self';"
  }
}
```

4. 确认开发服务器在监听：

```bash
curl -I http://localhost:3001
```

成功应返回 `HTTP/1.1 200` 或 Vite 响应头。端口被占用时 WXT 会改用 3002–3010，CSP 会跟着变。

### 3.2 生产模式

```bash
pnpm build
```

然后在 `chrome://extensions` 加载：

```text
.output/chrome-mv3
```

生产包中**不应该**出现 `localhost:3001`、`@vite/client`、`virtual:wxt-*`。可以这样检查：

```bash
grep -R "localhost:3001\|@vite/client\|virtual:wxt" -n .output/chrome-mv3 \
  --include='*.html' --include='manifest.json'
```

没有输出即为干净。

### 3.3 出现 CSP 拦截 `localhost:3001` 时

典型报错：

```text
Loading the script 'http://localhost:3001/@vite/client' violates the following
Content Security Policy directive: "script-src 'self'".
WebSocket connection to 'ws://localhost:3001/' failed: ERR_CONNECTION_REFUSED
```

这说明 Chrome 正在加载/保留开发版页面，但开发服务器已经退出，或加载错了目录。处理顺序：

1. 关闭扩展 popup、侧栏、设置页和所有 `chrome-extension://...` 标签页。
2. 停止残留的 `pnpm dev`。
3. 在 `chrome://extensions` 移除旧扩展。
4. 二选一重新加载：
   - 开发：先 `pnpm dev`，再加载 `.output/chrome-mv3-dev`；
   - 生产：先 `pnpm build`，再加载 `.output/chrome-mv3`。
5. 如果错误面板仍显示旧记录，点「错误」→「清除全部」，或重启 Chrome。

错误面板是持久化日志，清掉旧记录不会影响扩展功能。

### 3.4 `NODE_ENV` 注意事项

如果 shell 中固定了 `NODE_ENV=production`，WXT 可能把开发产物写进生产目录，造成“开发服务器 + 生产目录”混用。开发前检查：

```bash
echo "$NODE_ENV"
```

如果输出 `production`：

```bash
unset NODE_ENV
pnpm dev
```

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
Side Panel（编辑、保存、开始朗读）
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
Background → Side Panel / Popup 的 reader:playback-changed 事件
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
│  ├─ sidepanel/              # 提取、编辑、保存、播控
│  ├─ popup/                  # 快速播控、打开侧栏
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

1. Side Panel 调 `chrome.scripting.executeScript` 注入 `reader.js`。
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

只接受 WAV 基线；音频响应上限 64 MB；错误体只读前 300 字节。

### 7.3 播放

1. Side Panel / Popup 发 `playback/start`。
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
pnpm lint           # ESLint
pnpm format         # Prettier 写回
pnpm format:check   # Prettier 校验
pnpm build          # 生产构建，输出 .output/chrome-mv3
pnpm zip            # 打包分发
```

提交前按顺序执行：

```bash
pnpm compile && pnpm test && pnpm lint && pnpm format:check
```

当前基线（2026-12-02）：

- `pnpm compile`：通过
- `pnpm test`：3 个测试文件、26 项测试通过
- `pnpm lint`：通过
- `pnpm build`：通过
- `pnpm format:check`：通过

## 9. 排障

| 现象                                                         | 原因                                                                                | 处理                                                                       |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| CSP 拦截 `http://localhost:3001/...`                         | 加载了开发版，但开发服务器未运行；或 Chrome 保留旧页面                              | 启动 `pnpm dev` 并加载 `chrome-mv3-dev`；或改用生产包并移除旧扩展          |
| `ERR_CONNECTION_REFUSED` / `Failed to connect to dev server` | WXT dev server 已退出或端口不对                                                     | 保持 `pnpm dev` 运行；`curl -I http://localhost:3001`                      |
| Fabric 返回 `not_found` / HTTP 404                           | 服务地址少了 `/v1`                                                                  | 改为 `http://127.0.0.1:9881/v1`                                            |
| 读取角色失败                                                 | Fabric 未开启 OpenAI 兼容接口，或未安装角色包                                       | 在 Fabric「其他 → API 与 MCP」开启接口；确认 `GET /v1/audio/voices` 有返回 |
| `no_reference`                                               | 角色没有参考音频                                                                    | 在 Fabric「合成」页为该角色选择主参考                                      |
| `reference_length`                                           | 参考音频不在 3–10 秒                                                                | 换一段 3–10 秒的干净音频                                                   |
| `busy`                                                       | Fabric 排队超过 120 秒                                                              | 降低并发/预取，或等待当前任务结束                                          |
| 连接测试成功但文章无声                                       | Offscreen、音量、缓存或播放会话异常                                                 | 看 Service Worker 控制台与 Offscreen 控制台；清空音频缓存后重试            |
| 角色列表报 512 KB 超限                                       | 角色过多                                                                            | 精简角色包；当前实现会拒绝超大响应                                         |
| 修改设置后仍请求旧地址                                       | 未保存，或旧配置被自动迁移                                                          | 重新保存并做连接测试；检查服务地址是否以 `/v1` 结尾                        |
| 高亮不可见                                                   | 现代 Chrome 走 CSS Custom Highlight 分支，但缺少 `::highlight(reader-current)` 样式 | 见「已知问题」；临时可依赖滚动定位                                         |

## 10. 已知问题（2026-12-02 代码审查）

以下问题已确认存在，尚未修复：

1. **当前句高亮不可见**
   `src/entrypoints/content/highlighter.ts:116` 走 `CSS.highlights` 分支，但仓库没有 `::highlight(reader-current)` 样式，且 `reader.js` 不注入样式；现代 Chrome 不会走 outline 回退。

2. **Side Panel 可能沿用旧文章进度**
   `src/entrypoints/sidepanel/App.tsx:132` 在保存新文章后仍使用上一篇文章的 `progress.currentOrdinal`，可能从旧位置启动；文章读完后按钮显示“开始朗读”，点击会从末句重启而不是从头。

3. **播放控制器的冷启动/并发竞态**
   `src/core/playback/playback-controller.ts` 中 `ended` 序号落后处理、`storage.session` 写入未串行、并发 `start` 混合会话等问题仍需修复；冷启动恢复 `loading` 会话后不会重新 `run`。

4. **长错误体丢失结构化错误码**
   `src/providers/gpt-sovits/api-client.ts:144` 先把错误体截断到 300 字节再解析，较长的 OpenAI 错误 JSON 可能丢失 `code`，退化为 `HTTP_<status>`。

5. **试听缓存不是事务写入**
   `src/services/voice-test-service.ts:10` 分别写 `audioCache` 与 `audioCacheMeta`，中途失败可能留下孤儿记录。

6. **播控按钮可能产生未处理 Promise rejection**
   `src/components/player/PlayerControls.tsx:10` 对 `sendMessage` 只有 `void`，没有 `catch`。

7. **旧配置自动迁移可能误判**
   `src/entrypoints/options/App.tsx:54` 只要 Profile 是 api_v2、URL 是 9880 且没有 voiceId，就预填为 Fabric，真实 api_v2 配置也可能被误判。

8. **E2E 未接入**
   Offscreen、权限请求、冷启动恢复、真实网页提取仍依赖手工测试。

## 11. 下一阶段

优先级建议：

1. 修复高亮样式与 Side Panel 进度串文章问题。
2. 修复播放控制器竞态，补冷启动恢复测试。
3. 接入 Playwright E2E：加载扩展、打开测试页、提取、合成、播放。
4. 增加站点规则与虚拟列表定位。
5. 视需要实现自动权重切换、上传参考音频、PDF/EPUB、右键菜单。

## 12. 文档维护

- 行为、接口、目录、命令变化时同步更新本文与 `CLAUDE.md`。
- 新增 API Profile 时更新 `docs/gpt-sovits-api.md` 的表格、请求映射与错误码。
- 新增 Dexie 表或索引时更新 `docs/storage-design.md`，并升 `version(n)`。
- 修改消息 type 时更新 `docs/message-protocol.md` 与 `src/messaging/protocol.ts`。
