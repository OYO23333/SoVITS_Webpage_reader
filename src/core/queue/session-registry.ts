export class SessionRegistry {
  private currentId: string | undefined;
  private controllers = new Map<string, AbortController>();
  private revision = 0;
  private cancelledRevision = -1;

  start(): { id: string; signal: AbortSignal } {
    this.stop();
    this.currentId = crypto.randomUUID();
    const id = this.currentId;
    const next = this.continue(id);
    if (!next) throw new Error("无法创建播放会话");
    return next;
  }

  continue(id: string): { id: string; signal: AbortSignal } | undefined {
    if (this.currentId !== id) return undefined;
    const previous = this.controllers.get(id);
    if (previous && !previous.signal.aborted) return { id, signal: previous.signal };
    const controller = new AbortController();
    this.controllers.set(id, controller);
    return { id, signal: controller.signal };
  }

  /**
   * Service Worker 冷启动后接管一个已经存在于 Offscreen 中的会话。
   * 只接管当前不存在其它会话的情况，避免覆盖用户刚发起的新播放。
   */
  adopt(id: string): { id: string; signal: AbortSignal } {
    if (this.currentId && this.currentId !== id) this.stop();
    this.currentId = id;
    const adopted = this.continue(id);
    if (!adopted) throw new Error("无法恢复播放会话");
    return adopted;
  }

  isCurrent(id: string): boolean {
    return this.currentId === id;
  }

  /**
   * 当前会话是否在捕获该 revision 之后被取消。
   * stop() 会先把 revision 递增再记到 cancelledRevision；新会话在 stop() 之后
   * 捕获到的是同一个 revision，因此必须用严格大于，不能把新会话自己判成失效。
   */
  wasInvalidatedSince(version: number): boolean {
    return this.cancelledRevision > version;
  }

  captureRevision(): number {
    return this.revision;
  }

  stop(): void {
    this.revision++;
    this.cancelledRevision = this.revision;
    for (const controller of this.controllers.values()) controller.abort();
    this.controllers.clear();
    this.currentId = undefined;
  }
}
