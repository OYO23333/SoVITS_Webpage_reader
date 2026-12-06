# 消息协议

所有扩展内部消息包含 `protocolVersion: 1`、`type`、`requestId` 和 `payload`。响应为 `{ ok: true, data }` 或 `{ ok: false, error }`。

Popup / 后续阅读 UI → 后台：

- `article/create`、`article/get`、`article/last`
- `playback/start`、`playback/control`、`playback/get`
- `config/save`、`config/get`、`config/test`、`config/voices`（Fabric 角色列表）
- `cache/clear`、`cache/usage`
- `settings/get`、`settings/update`（含 `historyLimit`）
- `history/articles`、`history/segments`

后台 → Offscreen：`offscreen/play`、`offscreen/control`、`offscreen/voice-test`（试听使用独立 Audio，不打断文章）。播放音频通过 `cacheKey` 查询 IndexedDB。

Offscreen → 后台：`offscreen/event`，包含 sessionId、ordinal，后台忽略过期会话和重复序号。冷启动用 `reader:activePlayback` + `SessionRegistry.adopt()` 接管仍在播放的会话，不把持久化状态直接当成正在播放。

## 内容脚本事件通道（不经后台路由）

`src/messaging/content-events.ts` 集中定义扩展页面与内容脚本之间直接对话的事件，它们不进 `MessageMap`：

- `reader:extract`：Popup/工作台 → 内容脚本，返回正文或选中文字。
- `reader:highlight` / `reader:clear-highlight`：后台 → 内容脚本，定位并高亮当前句。
- `reader:show-overlay` / `reader:hide-overlay`：Popup → 内容脚本，控制页面浮层显隐。
- `reader:visibility`：浮层内部 DOM 事件，不跨上下文。

`reader:playback-changed`（`src/messaging/events.ts`）由后台广播给扩展页面，并用 `tabs.sendMessage` 单独发给内容脚本；`reader:voice-test-error` 由 Offscreen 直接通知设置面板。两者同样不经过 `registerMessageHandler`。

历史接口：

- `history/articles`：`{ limit }` → 最近朗读文章（按播放状态的 `updatedAt` 倒序，只含出现过播放会话的文章，分页只读轻量播放状态）。
- `history/segments`：`{ limit }` → 最近播放句子，附带 `hasAudio`（基于 `audioCacheMeta`，不读 Blob）。
