# 存储设计

`chrome.storage.local`：仅保存 `AppSettings` 小对象。`IndexedDB (gpt-sovits-reader)`：providers、voicePresets、referenceAssets、articles、articleSegments、audioCache、playbackStates、synthesisJobs。

音频缓存为 Blob，LRU 清理算法已实现但尚未接入播放调度。预设 revision 应随影响音色的配置变化递增。baseUrl 不参与缓存键。

当前已实现文章/分段/进度保存、任务中断恢复入口。完整会话恢复、任务历史持久化和受保护的 LRU 调度属于下一阶段。
