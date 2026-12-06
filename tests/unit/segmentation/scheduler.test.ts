import { describe, expect, it } from "vitest";
import { SerialScheduler } from "@/core/queue/synthesis-scheduler";
import { SessionRegistry } from "@/core/queue/session-registry";
import { getPrefetchOrdinals } from "@/core/queue/prefetch-policy";

describe("合成队列", () => {
  it("任务抛错后仍继续后续任务", async () => {
    const scheduler = new SerialScheduler();
    const failed = scheduler.enqueue(() => Promise.reject(new Error("失败")));
    await expect(failed).rejects.toThrow("失败");
    await expect(scheduler.enqueue(() => Promise.resolve("下一句"))).resolves.toBe("下一句");
  });

  it("停止旧会话并保留新会话", () => {
    const sessions = new SessionRegistry();
    const first = sessions.start();
    const second = sessions.start();
    expect(first.signal.aborted).toBe(true);
    expect(sessions.isCurrent(second.id)).toBe(true);
  });

  it("新会话不会被 start 内部的 stop 判为已失效", () => {
    const sessions = new SessionRegistry();
    sessions.start();
    const next = sessions.start();
    const revision = sessions.captureRevision();
    expect(sessions.wasInvalidatedSince(revision)).toBe(false);
    sessions.stop();
    expect(sessions.wasInvalidatedSince(revision)).toBe(true);
    expect(next.signal.aborted).toBe(true);
  });

  it("冷启动后可以接管 Offscreen 中已有的会话", () => {
    const sessions = new SessionRegistry();
    const previous = sessions.start();
    const adopted = sessions.adopt("restored-session");
    expect(previous.signal.aborted).toBe(true);
    expect(sessions.isCurrent(adopted.id)).toBe(true);
    expect(sessions.isCurrent("restored-session")).toBe(true);
  });

  it("只预取当前句后的有限分段", () => {
    expect(getPrefetchOrdinals(0, 5, 2)).toEqual([1, 2]);
    expect(getPrefetchOrdinals(4, 5, 2)).toEqual([]);
  });
});
