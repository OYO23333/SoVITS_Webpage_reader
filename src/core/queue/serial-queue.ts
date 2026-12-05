/**
 * 串行任务队列：每个任务无论成功失败都会释放尾部，错误不会卡死后续任务。
 * 用于播放持久化与启动事务，避免手写 Promise 尾链散落在业务代码里。
 */
export class SerialQueue {
  private tail: Promise<void> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task, task);
    this.tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  /** 等待当前已排队任务全部结束；新任务不会被纳入本次等待。 */
  whenIdle(): Promise<void> {
    return this.tail;
  }
}
