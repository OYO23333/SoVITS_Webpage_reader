# 存储设计

`chrome.storage.local`：仅保存 `AppSettings` 小对象。`IndexedDB (gpt-sovits-reader)`：providers、voicePresets、referenceAssets、articles、articleSegments、audioCache、audioCacheMeta、playbackStates、synthesisJobs、segmentHistory。

音频缓存为 Blob，LRU 已接入合成写入路径：`synthesis-service` 在写入后异步检查，每 15 秒最多一次，按 `audioCacheMeta.lastUsedAt` 淘汰，并保护当前 `cacheKey`。统计与淘汰只读 `audioCacheMeta` 轻量表，不加载 Blob。预设 revision 应随影响音色的配置变化递增。baseUrl 不参与缓存键。

## schema v3：朗读历史

- `segmentHistory`（id, playedAt, articleId, [articleId+ordinal]）：记录真正开始播放的句子，`id = articleId:ordinal:cacheKey`，重复播放只更新 `playedAt`。
- 文章历史不新增表，由 `articles.lastOpenedAt` + `playbackStates` 派生；`touchArticle()` 在播放开始时刷新时间，只有出现过播放会话（`sessionId`）的文章才进入历史。
- `AppSettings.historyLimit` 控制两类历史的展示与保留条数：0 关闭，范围 0–50，默认 20；句子历史写入后在同一事务内裁剪最旧记录。
- 历史只保存文本摘要与 `cacheKey`，不复制音频 Blob；音频被 LRU 清理后历史仍保留，点击会重新合成。
