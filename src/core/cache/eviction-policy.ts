import { db } from "@/storage/db";

/**
 * 只读取轻量元数据表计算容量，不把音频 Blob 全部载入内存。
 */
export async function evictLeastRecentlyUsed(
  limitBytes: number,
  protectedKeys: Set<string> = new Set(),
): Promise<number> {
  return db.transaction("rw", [db.audioCache, db.audioCacheMeta], async () => {
    // 读取候选、计算和删除保持同一事务，防止把事务等待期间的新音频误删。
    const metas = await db.audioCacheMeta.orderBy("lastUsedAt").toArray();
    let total = metas.reduce((sum, item) => sum + item.byteSize, 0);
    const victims: string[] = [];
    const remaining = new Set(metas.map((meta) => meta.cacheKey));
    for (const meta of metas) {
      if (total <= limitBytes) break;
      if (protectedKeys.has(meta.cacheKey)) continue;
      victims.push(meta.cacheKey);
      remaining.delete(meta.cacheKey);
      total -= meta.byteSize;
    }
    if (!victims.length) return 0;
    if (remaining.size === 0) return 0;

    await db.audioCache.bulkDelete(victims);
    await db.audioCacheMeta.bulkDelete(victims);
    return victims.length;
  });
}
