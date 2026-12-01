export interface QueueTask<T> {
  key: string;
  run: () => Promise<T>;
}

/** 单通道调度器：每项都在 finally 释放，错误不会卡死后续任务。 */
export class SerialScheduler {
  private tail: Promise<void> = Promise.resolve();

  enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task, task);
    this.tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}
