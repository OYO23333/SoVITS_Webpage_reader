# 核心架构

## 分层与依赖方向

```text
entrypoints/        扩展入口：MV3 生命周期与页面/脚本装配
components/         React UI，只依赖 stores / messaging / types
stores/             Zustand：跨组件共享的播放与视图状态
services/           编排层：文章、合成、设置、播放网关、Offscreen
providers/          TTS 适配器：HTTP 细节与 Provider 差异
storage/            Dexie schema、迁移、repositories
messaging/          类型化消息协议与上下文路由
core/               领域逻辑：分段、缓存键、队列、播放状态机
types/ utils/       共享类型与无状态工具
```

依赖方向：

```text
entrypoints ──> components ──> stores
     │              │
     ├──> services ─┼──> providers
     │              ├──> storage
     │              └──> messaging
     └──> core ──> types / utils
```

约定：

- `components` 不直接访问 IndexedDB、Offscreen 或 TTS；通过 `messaging/client` 调后台。
- `providers` 不处理 UI，也不控制播放器。
- `storage` 不依赖 React 或 Chrome 页面 API。
- `core/segmentation`、`core/settings`、`core/history` 保持纯函数，可直接单测。
- `core/playback` 是播放领域状态机；I/O 通过 `services`（合成、Offscreen）与 `core/playback/playback-persistence`（storage.session/local）完成。
- 内容脚本不直接请求 TTS；TTS 请求只从 Background 发出。

## 入口与职责

| 入口                     | 职责                                                  |
| ------------------------ | ----------------------------------------------------- |
| `entrypoints/background` | 消息路由、文章/设置持久化、合成调度、播放会话、快捷键 |
| `entrypoints/popup`      | 提取并朗读、快速播控、打开工作台/设置                 |
| `entrypoints/options`    | 服务地址、角色、声音预设、缓存、历史设置              |
| `entrypoints/workbench`  | 正文预览/编辑、分句点读、历史、设置                   |
| `entrypoints/offscreen`  | `HTMLAudioElement` 播放：文章播放器 + 独立试听        |
| `entrypoints/reader.ts`  | 按需注入的内容脚本：提取、选区、高亮、悬浮控件挂载    |
| `entrypoints/content`    | 选区读取、高亮定位、文本匹配                          |

## 源码结构

```text
src/
├─ entrypoints/
│  ├─ background/index.ts
│  ├─ reader.ts
│  ├─ content/            selection / highlighter
│  ├─ popup/
│  ├─ options/
│  ├─ workbench/
│  └─ offscreen/          main.ts + audio-player.ts
├─ components/
│  ├─ player/             PlayerControls / ProgressBar / PlaybackStatus
│  ├─ floating/           FloatingReadingPanel / overlay / icons / css
│  ├─ reader/             ArticleEditor / SegmentList
│  ├─ history/            HistoryPanel
│  └─ provider/           OptionsPanel / AdvancedParamsPanel
├─ core/
│  ├─ extraction/         Readability 清洗与正文块提取
│  ├─ segmentation/       分句、长句拆分、规范化、指纹
│  ├─ history/            历史条数与摘要策略
│  ├─ settings/           推理参数规范化
│  ├─ playback/           控制器、运行时状态、恢复、持久化出口、副作用、高亮载荷
│  ├─ queue/              串行队列、调度、重试、预取、会话注册
│  └─ cache/              cacheKey、音频读写、LRU
├─ providers/gpt-sovits/  adapter / api-client / fabric-client / mapper / parser / read-body
├─ services/              article / synthesis / settings / playback-gateway /
│                         offscreen / permission / voice-test / tab-reading
├─ storage/               db / schema / migrations / repositories
├─ messaging/             protocol / client / events / content-events / handlers
├─ stores/                player-store / reader-store / use-playback-progress
└─ types/ utils/
```

## 播放架构

```text
Popup / Workbench / 页面浮层
        │ playback/*
        ▼
Background PlaybackController
  ├─ PlaybackRuntimeState   可变状态与快照
  ├─ PlaybackEffects        朗读历史、后续句预取
  ├─ playback-restore       持久化记录 ↔ 内存字段
  ├─ highlight-target       当前句高亮载荷
  ├─ SerialQueue            启动与 storage.session 写入串行化
  └─ PlaybackGateway        发往 Offscreen / 内容脚本的薄网关
        │ offscreen/play|control
        ▼
Offscreen AudioPlayer（文章播放器 + 独立试听播放器）
        │ offscreen/event
        ▼
Background → UI 的 reader:playback-changed
```

关键约束：

- `offscreen/play`、`offscreen/control`、`offscreen/voice-test` 只能由 Offscreen 监听。
- 音频只通过 `cacheKey` 引用 IndexedDB Blob，不放进消息。
- Service Worker 不是常驻播放器；会话由 `chrome.storage.session` 恢复。
- 过期播放必须被会话序号、句序号或 Offscreen 应答拒绝，不能改写新会话状态。

## 本次结构优化（2026-12-05）

- Offscreen 播放器从 `services/playback-service.ts` 移到 `entrypoints/offscreen/audio-player.ts`，与唯一使用者同目录。
- 浮层 UI 从 `components/reader/` 移到 `components/floating/`，阅读编辑组件留在 `components/reader/`。
- `PlaybackController` 拆出运行时状态、恢复映射、历史/预取副作用、高亮载荷、串行队列与消息网关。
- `core/queue/cancellation.ts` 重命名为 `session-registry.ts`，名称与实际职责一致。
- 删除零调用组件与重复工具：`ConnectionForm`、`TestVoiceButton`、`VoicePresetForm`、`locator`、`settings-store`、`progress`、`fallback`、`extract-selection` 及若干转发空文件。
- 删除长期无调用方的预留模块 `core/extraction/sanitize.ts`、`core/extraction/site-rules.ts`；清洗与站点规则等到真正接入时再按需新增，避免留下无法验证的死代码。

## 开发与产物

- `pnpm dev` 输出 `.output/chrome-mv3-dev`，WXT 自动注入 `localhost` CSP 与开发权限。
- `pnpm build` 输出 `.output/chrome-mv3`，保持 `script-src 'self'`，不得包含开发服务器地址。
- 两套产物不要混载；排障步骤见 `docs/development.md`。
