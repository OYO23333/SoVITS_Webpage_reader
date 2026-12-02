// Dexie schema 迁移记录；实际迁移逻辑在 storage/db.ts 的 version().upgrade() 中。
export const migrations = [
  { version: 1, description: "初始文章、声音、音频缓存与进度表" },
  { version: 2, description: "新增 audioCacheMeta，用于不加载 Blob 的缓存用量统计与 LRU" },
  { version: 3, description: "新增 segmentHistory，记录真正开始播放的句子摘要" },
];
