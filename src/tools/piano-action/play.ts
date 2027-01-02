/**
 * 鍵盤で弾く: 押した鍵ごとにその場で計算し（live.ts）、3 本のペダルとダンパーの上がり下がりから、
 * 図の動きと弦の音を決める
 */
import { KEY_LO, KEYS } from '@lib/acoustics/piano/strings';
import { perfNow } from '@lib/num/clock';
import { $ } from '@lib/ui/dom';
import { Toggle } from '@lib/ui/toggle';
import { LiveAction, type LiveTouch } from './live';
import { pose } from './model';
import { fnAt, type Run } from './sim';
import type { Sound } from './sound';
import type { StageId, Strike } from './stages';
import type { View } from './view';
import { damp } from './world';

/** 同時に計算する鍵の数と、1 コマの計算にかける時間 [ms]。重い端末では実時間より遅く動く */
const MAX = 4,
  BUDGET = 10;
/** ペダルの動き。どれも見やすさで仮に決めた値（SOURCES.md）: ダンパーペダルで上がる量・ソステヌートで止まる高さ・ソフトペダルで横へ動く量 [mm] */
const UP = 5,
  HOLD = 3.8,
  SIDE = 2.6;
/** ペダルを踏んだとき、ソステヌートロッドに掛かる高さ [mm] */
const CATCH = 3.3;
/** ダンパーが弦から離れたとみなす高さ [mm] */
const OFF = 0.05;
/** ペダルが動ききるまでの時間 [s] */
const TIME = { soft: 0.14, sost: 0.07, damp: 0.12 };
type Pedal = keyof typeof TIME;

const ease = (u: number): number => u * u * (3 - 2 * u);
/** 姿勢 q でのダンパーの上がり [mm] */
export const dampOf = (q: ArrayLike<number>): number => damp(pose(q)).up;

export interface PlayEvents {
  /** 弾き始める計算の元（整調と静止の姿勢）。まだなければ null */
  base: () => Run | null;
  touch: () => LiveTouch;
  /** 描き直しを頼む */
  request: () => void;
  /** 押している鍵が変わった */
  keys: () => void;
  /** 鍵 n（0〜87）が静止に戻った */
  ended: (n: number, run: Run) => void;
}

/** 鍵の番号はどれも 0〜87 */
export class Play {
  /** 弾いている鍵ごとの計算 */
  private readonly lives = new Map<number, LiveAction>();
  /** 鍵で上げたダンパーの高さ [mm]。弦に触れていれば 0 */
  private readonly lifts = new Map<number, number>();
  /** ソステヌートで止めているダンパー */
  private readonly caught = new Set<number>();
  /** 鳴っている弦 */
  private readonly sounding = new Set<number>();
  /** ペダルの位置（0〜1） */
  private readonly at: Record<Pedal, number> = { soft: 0, sost: 0, damp: 0 };
  private readonly pedal: Record<Pedal, Toggle>;
  private idle = false;

  constructor(
    private readonly view: View,
    private readonly sound: Sound,
    private readonly on: PlayEvents,
  ) {
    this.pedal = {
      soft: new Toggle($('#ped-s'), { onChange: on.request }),
      sost: new Toggle($('#ped-o'), {
        onChange: (down) => {
          if (down) for (const [n, up] of this.lifts) if (up > CATCH) this.caught.add(n);
          on.request();
        },
      }),
      damp: new Toggle($('#ped-d'), {
        onChange: (down) => {
          if (down) sound.pedal(true);
          on.request();
        },
      }),
    };
  }

  /* ---------- 鍵 ---------- */
  pressing(n: number): boolean {
    return this.lives.get(n)?.pressing ?? false;
  }
  get active(): boolean {
    return this.lives.size > 0;
  }
  /** 鍵 n を弾いている間の段階 */
  stageOf(n: number): StageId | null {
    return this.lives.get(n)?.stage ?? null;
  }
  press(n: number): void {
    const base = this.on.base();
    if (!base) return;
    let a = this.lives.get(n);
    if (!a) {
      if (this.lives.size >= MAX) this.giveUp();
      a = new LiveAction(base, this.on.touch());
      a.onStrike = (s) => {
        this.view.ring(n, s.v, s.blocked);
        this.strike(s, n);
      };
      this.lives.set(n, a);
    }
    a.down();
    this.on.keys();
    this.on.request();
  }
  lift(n: number): void {
    this.lives.get(n)?.up();
    this.on.keys();
    this.on.request();
  }
  /** 離した鍵か、いちばん前に押した鍵の計算をやめる */
  private giveUp(): void {
    const all = [...this.lives],
      [n] = all.find(([, a]) => !a.pressing) ?? all[0];
    this.drop(n);
  }
  /** 鍵 n の計算をやめる。ソステヌートで止めているダンパーは上がったままなので、音も残す */
  private drop(n: number): void {
    this.lives.delete(n);
    this.lifts.delete(n);
    if (this.caught.has(n)) return;
    this.sound.release(n + KEY_LO);
    if (this.at.damp < 0.5) this.rest(n);
  }
  /** 弾いている途中で打ち切る */
  stop(): void {
    this.sound.cancel();
    for (const n of [...this.lives.keys()]) this.drop(n);
    this.lifts.clear();
    this.on.keys();
    this.on.request();
  }
  /** 鳴っている弦を全部止める */
  hushAll(): void {
    this.sound.cancel();
    this.caught.clear();
    for (const n of this.sounding) this.sound.release(n + KEY_LO);
  }
  /** 鍵盤を出していない間は、ペダルを離した扱いにする。ボタンの入り・切りは残す */
  setIdle(on: boolean): void {
    this.idle = on;
    if (!on && this.pedal.damp.on) this.sound.pedal(true);
  }
  private down(k: Pedal): boolean {
    return !this.idle && this.pedal[k].on;
  }
  /** 打弦 s を鍵 n の音にする。ダンパーの上がっている弦は共鳴する */
  strike(s: Strike, n: number): void {
    const free = new Uint8Array(KEYS);
    free[n] = 1;
    for (const [i, up] of this.lifts) if (up > 0) free[i] = 1;
    for (const i of this.caught) free[i] = 1;
    if (this.at.damp > 0.5) free.fill(1);
    this.sounding.add(n);
    this.sound.strike(s, n + KEY_LO, free, this.at.soft > 0.5);
  }
  /** 鍵 n の弦の揺れを止める */
  private rest(n: number): void {
    this.view.hush(n);
    this.sounding.delete(n);
  }

  /* ---------- 1 コマ ---------- */
  /** 弾いている鍵を dt [s] 進め、図の姿勢を state に入れる。続けて描く必要があれば true */
  step(dt: number, n0: number): boolean {
    const { state } = this.view,
      start = perfNow(),
      share = BUDGET / Math.max(1, this.lives.size);
    let busy = false,
      k = 1;
    for (const [n, a] of this.lives) {
      a.advance(dt, start + share * ++k);
      const { q } = a.action;
      this.track(n, dampOf(q));
      if (a.done) {
        this.lives.delete(n);
        this.on.ended(n, a.toRun());
        this.on.keys();
        continue;
      }
      state.move.set(n, q);
      if (!a.held) busy = true;
      if (n !== n0) continue;
      const i = a.run.n - 1;
      state.force = { q, fn: (c) => fnAt(a.run, i, c), push: a.run.force[i] };
    }
    return busy;
  }
  /** 鍵 n のダンパーの高さを覚え、弦に触れたら音を止める */
  private track(n: number, up: number): void {
    const was = this.lifts.get(n) ?? 0;
    this.lifts.set(n, up > OFF ? up : 0);
    if (was <= 0 || up > OFF || this.caught.has(n)) return;
    this.sound.release(n + KEY_LO);
    if (this.at.damp < 0.5) this.rest(n);
  }
  /** ペダルを目標まで動かし、図へ伝える。動いていれば true */
  stepPedals(dt: number): boolean {
    const { at, caught, view } = this,
      was = { ...at };
    for (const k of Object.keys(TIME) as Pedal[]) {
      const d = dt / TIME[k];
      at[k] = this.down(k) ? Math.min(1, at[k] + d) : Math.max(0, at[k] - d);
    }
    if (was.damp > 0 && at.damp === 0) {
      this.sound.pedal(false);
      for (const n of this.sounding) if (!caught.has(n) && !this.lifts.get(n)) this.rest(n);
    }
    if (caught.size && !this.down('sost') && at.sost < 0.5) {
      for (const n of caught)
        if (!this.lifts.get(n)) {
          this.sound.release(n + KEY_LO);
          if (!this.down('damp')) this.rest(n);
        }
      caught.clear();
    }
    const up = ease(at.damp) * UP;
    view.state.ped = { up, rod: ease(at.sost), side: ease(at.soft) * SIDE };
    view.state.lift = (n) => Math.max(up, caught.has(n) ? HOLD : 0);
    return at.soft !== was.soft || at.sost !== was.sost || at.damp !== was.damp;
  }
}
