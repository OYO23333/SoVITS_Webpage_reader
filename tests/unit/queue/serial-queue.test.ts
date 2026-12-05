import { describe, expect, it, vi } from "vitest";
import { SerialQueue } from "@/core/queue/serial-queue";

describe("SerialQueue", () => {
  it("按提交顺序串行执行", async () => {
    const queue = new SerialQueue();
    const order: number[] = [];
    const first = queue.run(async () => {
      await Promise.resolve();
      order.push(1);
      return "a";
    });
    const second = queue.run(async () => {
      order.push(2);
      return "b";
    });
    await expect(Promise.all([first, second])).resolves.toEqual(["a", "b"]);
    expect(order).toEqual([1, 2]);
  });

  it("前一个任务失败不会卡死后续任务", async () => {
    const queue = new SerialQueue();
    await expect(queue.run(() => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    await expect(queue.run(() => Promise.resolve("ok"))).resolves.toBe("ok");
  });

  it("whenIdle 等待已排队任务结束", async () => {
    const queue = new SerialQueue();
    const done = vi.fn();
    void queue.run(async () => {
      await Promise.resolve();
      done();
    });
    await queue.whenIdle();
    expect(done).toHaveBeenCalledOnce();
  });
});
