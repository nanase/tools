/** 場面「種類と構造」。電源につないだ抵抗器を、分解して中の構造を見る */
import { frameOf } from '@lib/circuit/board/frame';
import { TAIL } from '@lib/circuit/board/kit';
import type { Frame, View } from '@lib/circuit/board/view';
import type { G } from '@lib/circuit/carrier';
import { RM } from '@lib/ui/motion';
import { Parts } from './parts';
import { at3, type Built, br, type Chart, type Scene } from './scene';
import { type RealKind, reach } from './shapes';

export interface Real {
  id: RealKind;
  name: string;
  note: string;
}
export const REALS: readonly Real[] = [
  { id: 'c', name: '炭素皮膜', note: '安価で広く使われる' },
  { id: 'm', name: '金属皮膜', note: '抵抗値の誤差と温度による変化が小さい' },
  { id: 'w', name: '巻線', note: '大きな電力に使える' },
  { id: 'ce', name: 'セメント', note: '抵抗線をケースに入れてセメントで固定' },
  { id: 'ch', name: 'チップ', note: '小型で基板の表面に取り付ける' },
  { id: 'vr', name: '可変抵抗器', note: '軸を回すと抵抗値が変わる' },
];
/** 分解する速さ [1/s] */
const RATE = 0.75;

export class Opened implements Scene {
  top = 0;
  h = 0;
  frame: Frame = frameOf(true, 1000, 420, 226);
  built: Built | null = null;
  readonly lit = {};
  readonly off: readonly string[] = [];
  readonly turn = {};
  readonly rate = '';
  readonly gain = 30;
  readonly live = false;
  kind: Real = REALS[0];
  /** 粒を動かす電荷 [C]。電流は 1 A とみなす */
  private q = 0;
  /** 分解した割合と、その目標 */
  private t = 0;
  private to = 0;
  private w = 0;
  /** 分解した割合が変わり、図を組み立て直した */
  onMove: () => void = () => {};
  /** 目標の割合。now ならすぐにその形にする */
  aim(to: number, now = false): void {
    this.to = to;
    if (now) this.t = to;
  }
  pose(): void {}
  charts(): readonly Chart[] {
    return [];
  }
  /** 名前から部位への線 */
  over(g: G, v: View, w: number): void {
    g.strokeStyle = '#dfe8ef';
    g.fillStyle = '#dfe8ef';
    g.lineWidth = 1.2;
    for (const { p, an, to } of this.built?.kit.marks ?? []) {
      if (!to) continue;
      const [x, y] = at3(v, w, ...p),
        [X, Y] = at3(v, w, ...to);
      g.beginPath();
      g.moveTo(x + (an === 'end' ? 4 : an === 'start' ? -4 : 0), y - (an ? 4 : 13));
      g.lineTo(X, Y);
      g.stroke();
      g.beginPath();
      g.arc(X, Y, 2.6, 0, 7);
      g.fill();
    }
  }
  place(w: number): void {
    this.w = w;
    const wide = w > 700,
      { id } = this.kind,
      h = wide ? Math.round(Math.min(480, Math.max(420, w * 0.42))) : 360,
      f = wide ? frameOf(true, w, h, 250, -66) : frameOf(false, w, h, 262, -62),
      b = new Parts(f),
      k = wide ? 1.6 : 1.12,
      [L, R, T, B] = wide ? [50, 536, -24, 186] : [28, 318, -26, 198],
      M = (T + B) / 2,
      x = wide ? 314 : 182,
      d = reach(id, k),
      e = 40 + TAIL;
    b.wire('vcc', `M${L} ${M + e}V${B}H${x - d}`).wire(
      'gnd',
      `M${id === 'vr' ? x : x + d} ${B}H${R}V${T}H${L}V${M - e}`,
    );
    b.supply('unit', 'v', L, M, 40, 1);
    b.t('s-v', L + 8, B + 20, '5 V', 'start').hue('vcc');
    b.t('s-v', R - 6, B + 20, '0 V', 'end').hue('gnd');
    b.real(id, x, B, this.t, k, 'vcc', 'gnd');
    b.flow([
      br('i', [
        [x + d, B],
        [R, B],
        [R, T],
        [L, T],
        [L, B],
        [x - d, B],
      ]),
    ]);
    this.top = this.h = h;
    this.frame = f;
    this.built = {
      kit: b,
      vmax: 5,
      volts: () => ({ vcc: 5, gnd: 0 }),
      moved: () => ({ i: this.q }),
      texts: () => ({}),
    };
  }
  step(dt: number): void {
    if (!RM.matches) this.q += dt;
    if (this.t === this.to) return;
    const d = this.to - this.t;
    this.t = RM.matches || Math.abs(d) < 0.004 ? this.to : this.t + Math.sign(d) * Math.min(Math.abs(d), dt * RATE);
    this.place(this.w);
    this.onMove();
  }
}
