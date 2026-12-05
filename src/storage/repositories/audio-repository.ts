import { db } from "@/storage/db";
import type { SynthesisJob } from "@/storage/schema";
import { createId } from "@/utils/id";

export async function markJob(id: string, patch: Partial<SynthesisJob>): Promise<void> {
  await db.synthesisJobs.update(id, patch);
}

export async function saveJob(
  input: Omit<SynthesisJob, "id" | "createdAt" | "attempts">,
): Promise<SynthesisJob> {
  const job: SynthesisJob = { ...input, id: createId("job"), attempts: 0, createdAt: Date.now() };
  await db.synthesisJobs.put(job);
  return job;
}
