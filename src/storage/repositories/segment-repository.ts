import { db } from "../db";

/** 按最近打开时间倒序；limit 存在时只取前 N 条，避免把整表正文读进内存。 */
export async function listArticles(limit?: number) {
  const query = db.articles.orderBy("lastOpenedAt").reverse();
  return limit === undefined ? query.toArray() : query.limit(limit).toArray();
}
