/**
 * requestAnimationFrame のループと、前のフレームからの経過時間 dt。
 * 手順の再生の時計は step-player.ts、楽器の演奏の予約は lib/music/transport.ts が持つ
 */
import { perfNow } from '../num/clock';

export interface FrameLoopOptions {
  /** dt の上限。unit の単位で、Infinity は上限なし */
  maxDt: number;
  /** dt の単位。既定は秒 */
  unit?: 's' | 'ms';
  /**
   * 最初の dt を測り始める時刻。'created' は frameLoop() を呼んだ時刻、'origin' は時刻 0。
   * 省くと最初の dt は 0
   */
  from?: 'created' | 'origin';
  /** フレームの時刻が起点より前のとき、dt を負にせず 0 にする */
  noNegative?: boolean;
}

export interface FrameLoop {
  /** 次のフレームを頼む。起点は変えない。頼んであれば何もしない */
  start(): void;
  /** 起点を今にして次のフレームを頼み、true を返す。頼んであれば何もせず false を返す */
  kick(): boolean;
  /** 起点を今にする */
  rebase(): void;
  /** 起点を消し、次の dt を 0 にする */
  reset(): void;
  /** 頼んだフレームを取り消す */
  cancel(): void;
}

/** フレームごとの処理。false を返すと次のフレームを頼まない */
export type FrameStep = ((dt: number, now: number) => void) | ((dt: number, now: number) => boolean);

/**
 * 毎フレーム step を呼ぶ。呼んだだけでは回らないので、start() か kick() で始める。
 * 次を頼むのは step の後なので、step が例外を投げると止まる
 */
export function frameLoop(step: FrameStep, o: FrameLoopOptions): FrameLoop {
  const per = o.unit === 'ms' ? 1 : 1000;
  let raf = 0;
  let last: number | null = o.from === 'created' ? perfNow() : o.from === 'origin' ? 0 : null;
  const start = (): void => {
    if (!raf) raf = requestAnimationFrame(tick);
  };
  const rebase = (): void => {
    last = perfNow();
  };
  const tick = (now: number): void => {
    raf = 0;
    let dt = last === null ? 0 : (now - last) / per;
    if (o.noNegative) dt = Math.max(0, dt);
    last = now;
    if (step(Math.min(o.maxDt, dt), now) !== false) start();
  };
  return {
    start,
    rebase,
    kick() {
      if (raf) return false;
      rebase();
      start();
      return true;
    },
    reset() {
      last = null;
    },
    cancel() {
      cancelAnimationFrame(raf);
      raf = 0;
    },
  };
}
