/** Worker を作る側（lib/ui/worker-ask.ts など）のテストで、Worker の代わりにする偽物と、Worker の側のファイルを読む手段 */
import { vi } from 'vitest';

/** 作った Worker は all に記録する。reply で応答、fail で Worker の読み込みの失敗を届ける */
export class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { preventDefault: () => void }) => void) | null = null;
  asked: unknown[] = [];
  terminated = false;
  constructor(readonly url?: URL) {
    FakeWorker.all.push(this);
  }
  postMessage(m: unknown): void {
    this.asked.push(m);
  }
  terminate(): void {
    this.terminated = true;
  }
  reply(data: unknown): void {
    this.onmessage?.({ data });
  }
  fail(): void {
    this.onerror?.({ preventDefault: () => {} });
  }
}

/** モックの Worker を global に置き、記録を空にする */
export function stubFakeWorker(): void {
  FakeWorker.all = [];
  vi.stubGlobal('Worker', FakeWorker);
}

/**
 * Worker の側のファイルを読み込む前に呼ぶ。返す関数に依頼を渡すと、Worker が返した応答を（実際の Worker と同じくコピーで）返す。
 * 呼ぶ前に vi.resetModules() し、終わったら vi.unstubAllGlobals() する
 */
export function serveSelf<I>(): (msg: I) => Promise<unknown> {
  let done = (_: unknown) => {};
  const self = {
    onmessage: null as null | ((e: { data: I }) => unknown),
    postMessage: (m: unknown) => done(structuredClone(m)),
  };
  vi.stubGlobal('self', self);
  return (msg) =>
    new Promise((resolve) => {
      done = resolve;
      void self.onmessage?.({ data: msg });
    });
}
