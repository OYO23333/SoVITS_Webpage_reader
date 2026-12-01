import { db } from "../db";

export async function listArticles() {
  return db.articles.orderBy("lastOpenedAt").reverse().toArray();
}
