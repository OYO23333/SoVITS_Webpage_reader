import { db } from "../db";

export async function updatePlaybackState(
  articleId: string,
  patch: Partial<import("../db").PlaybackState>,
): Promise<void> {
  await db.playbackStates.update(articleId, { ...patch, articleId, updatedAt: Date.now() });
}

export async function getPlaybackState(articleId: string) {
  return db.playbackStates.get(articleId);
}

export async function recoverInterruptedJobs(): Promise<number> {
  return db.synthesisJobs
    .where("status")
    .equals("running")
    .modify({ status: "interrupted", finishedAt: Date.now() });
}
