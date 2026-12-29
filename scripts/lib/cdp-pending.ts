/** CDP の返事待ちを、切断されたセッションごとに終了する */
export class CdpPending<T> {
  private readonly items = new Map<number, { sessionId?: string; resolve: (value: T) => void }>();

  set(id: number, sessionId: string | undefined, resolve: (value: T) => void): void {
    this.items.set(id, { sessionId, resolve });
  }

  delete(id: number): void {
    this.items.delete(id);
  }

  resolve(id: number, value: T): void {
    const item = this.items.get(id);
    if (!item) return;
    this.items.delete(id);
    item.resolve(value);
  }

  detach(sessionId: string, value: T): void {
    for (const [id, item] of this.items) if (item.sessionId === sessionId) this.resolve(id, value);
  }

  close(value: T): void {
    for (const id of this.items.keys()) this.resolve(id, value);
  }
}
