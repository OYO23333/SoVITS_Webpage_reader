# 消息协议

所有扩展内部消息包含 `protocolVersion: 1`、`type`、`requestId` 和 `payload`。响应为 `{ ok: true, data }` 或 `{ ok: false, error }`。

Side Panel/Popup → 后台：

- `article/create`、`article/list`、`article/get`、`article/last`
- `playback/start`、`playback/control`、`playback/get`
- `config/save`、`config/get`、`config/test`、`config/voices`（Fabric 角色列表）
- `cache/clear`、`cache/usage`
- `settings/get`、`settings/update`（含 `historyLimit`）
- `history/articles`、`history/segments`、`history/segments/clear`

后台 → Offscreen：`offscreen/play`、`offscreen/control`、`offscreen/voice-test`（试听使用独立 Audio，不打断文章）。播放音频通过 `cacheKey` 查询 IndexedDB。

Offscreen → 后台：`offscreen/event`，包含 sessionId、ordinal，后台忽略过期会话和重复序号。冷启动用 `reader:activePlayback` + `SessionRegistry.adopt()` 接管仍在播放的会话，不把持久化状态直接当成正在播放。

历史接口：

- `history/articles`：`{ limit }` → 最近朗读文章（按 `lastOpenedAt` 倒序，只含出现过播放会话的文章）。
- `history/segments`：`{ limit }` → 最近播放句子，附带 `hasAudio`（基于 `audioCacheMeta`，不读 Blob）。
- `history/segments/clear`：清空句子历史，不删除文章与音频缓存。
