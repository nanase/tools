/**
 * 探索をメインスレッドの外で行う。探索を止めるときは、メインスレッドが Worker ごと止める（terminate）。
 * 測った候補はメインスレッドが持ち、探し直すときに渡してもらう（同じ候補を書き直さない）
 */
import { measure, source } from './codecs';
import { analyze, type Rgb } from './metrics';
import { type Cand, keyOf, type Meta, type PickOpts, search } from './search';

/** 探索を始める */
export interface Start {
  kind: 'start';
  run: number;
  w: number;
  h: number;
  rgba: Uint8ClampedArray;
  bg: Rgb;
  opts: PickOpts;
  webp: boolean;
  /** すでに測った候補（同じ画像・同じ背景色のもの） */
  known: Meta[];
  /** すでに試して使えなかった組み合わせのキー */
  missed: string[];
}
export type Out =
  | { kind: 'cand'; run: number; cand: Cand }
  | { kind: 'miss'; run: number; key: string }
  | { kind: 'prog'; run: number; done: number; total: number }
  | { kind: 'end'; run: number }
  | { kind: 'err'; run: number };

/** 探索を 1 回走らせる（Worker を使えないときはメインスレッドで呼ぶ）。stopped が true を返したら次の候補で終える */
export async function runSearch(
  j: Start,
  post: (o: Out, transfer?: Transferable[]) => void,
  stopped?: () => boolean,
  pause?: () => Promise<void>,
): Promise<void> {
  const known = new Map<string, Meta | null>([
      ...j.known.map((m) => [m.key, m] as const),
      ...j.missed.map((k) => [k, null] as const),
    ]),
    src = source(j.w, j.h, j.rgba, j.bg);
  try {
    await search(
      {
        measure: async (s) => {
          const k = keyOf(s);
          if (known.has(k)) return known.get(k) ?? null;
          await pause?.();
          if (stopped?.()) return null;
          const c = await measure(src, s),
            m: Meta | null = c && {
              key: c.key,
              spec: c.spec,
              size: c.size,
              psnrRgb: c.psnrRgb,
              psnrY: c.psnrY,
              maxErr: c.maxErr,
            };
          known.set(k, m);
          if (c) post({ kind: 'cand', run: j.run, cand: c }, [c.bytes.buffer as ArrayBuffer]);
          else post({ kind: 'miss', run: j.run, key: k });
          return m;
        },
        progress: (done, total) => post({ kind: 'prog', run: j.run, done, total }),
        stopped,
      },
      { ...j.opts, info: analyze(j.rgba), webp: j.webp },
    );
    post({ kind: 'end', run: j.run });
  } catch {
    post({ kind: 'err', run: j.run });
  }
}

/* Worker の中でだけ受け付ける */
if (typeof document === 'undefined' && typeof self !== 'undefined' && 'postMessage' in self)
  self.onmessage = (e: MessageEvent<Start>) => {
    if (e.data.kind === 'start') void runSearch(e.data, (o, t) => postMessage(o, { transfer: t ?? [] }));
  };
