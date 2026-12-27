/*
 * ページのエントリポイント（client.ts）を読み込むテストで、操作と計算の応答をテストから発生させるための代わり。
 * dom と Choice は vi.mock の中でこのファイルを読み込んで使い、Worker は stubWorker() で置く
 */
import { vi } from 'vitest';
import { type Fake, fakeElement } from './fake-element';

/** lib/ui/dom の代わり。同じセレクタには同じ偽の要素を返し、要素はセレクタを sel に持つ */
export function fakeDom() {
  const els = new Map<string, Fake>();
  const $ = (s: string) => {
    const e = els.get(s) ?? Object.assign(fakeElement(), { sel: s });
    els.set(s, e);
    return e;
  };
  return { $, $$: () => [], setText: () => {}, setHtml: () => {} };
}

/** Choice の代わり。群のセレクタごとに、選んだときの処理を picks へ記録する。要素は fakeDom の $ で取ったもの */
export function fakeChoice(picks: Map<string, (v: string) => void>) {
  return class {
    constructor(root: { sel: string }, f: (v: string) => void) {
      picks.set(root.sel, f);
    }
  };
}

/** Worker の代わりを置く。返すのは、最後に送った依頼の番号と、応答と失敗（計算の例外・読み込めない）を渡す手段 */
export function stubWorker() {
  let worker: {
    onmessage: (e: { data: unknown }) => void;
    onerror: (e: { message?: string; preventDefault: () => void }) => void;
  } | null = null;
  let id = 0;
  vi.stubGlobal(
    'Worker',
    class {
      onmessage = () => {};
      onerror = () => {};
      constructor() {
        worker = this;
      }
      postMessage(j: { id?: number }) {
        id = j.id ?? id;
      }
    },
  );
  return {
    id: () => id,
    send: (data: object) => worker?.onmessage({ data }),
    /** 計算の例外（message のある ErrorEvent） */
    fail: () => worker?.onerror({ message: 'Uncaught Error: boom', preventDefault: () => {} }),
    /** スクリプトを読み込めない（素の Event。以後の依頼に応答しない） */
    gone: () => worker?.onerror({ preventDefault: () => {} }),
  };
}
