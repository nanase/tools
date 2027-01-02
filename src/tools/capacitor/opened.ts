/** 場面「種類と構造」。10 V の電源につないだコンデンサを、分解して中の構造を見る */
import { frameOf } from '@lib/circuit/board/frame';
import { TAIL } from '@lib/circuit/board/kit';
import { type Frame, KY } from '@lib/circuit/board/view';
import { RM } from '@lib/ui/motion';
import { voltText } from './format';
import { Parts } from './parts';
import type { Built, Scene } from './scene';
import { type RealKind, rollOf } from './shapes';

export interface Real {
  id: RealKind;
  name: string;
  note: string;
}
export const REALS: readonly Real[] = [
  { id: 'el', name: 'アルミ電解', note: '大きな静電容量が得られる' },
  { id: 'ml', name: '積層セラミック', note: '小型で多くの機器に使われる' },
  { id: 'fi', name: 'フィルム', note: '静電容量が変わりにくい' },
  { id: 'di', name: '円板形セラミック', note: '円板の両面に電極がある' },
];
/** 電源の電圧 [V] */
const E = 10,
  /** 分解する速さ [1/s] */
  RATE = 0.75;

export class Opened implements Scene {
  top = 0;
  h = 0;
  frame: Frame = frameOf(true, 1000, 420, 226);
  built: Built | null = null;
  readonly lit = {};
  readonly off: readonly string[] = [];
  readonly turn = {};
  readonly rate = '';
  readonly gain = 0;
  kind: Real = REALS[0];
  /** 分解した割合と、その目標 */
  private t = 0;
  private to = 0;
  private w = 0;
  /** 分解した割合が変わり、図を組み立て直した */
  onMove: () => void = () => {};

  get moving(): boolean {
    return this.t !== this.to;
  }
  /** 目標の割合。now ならすぐにその形にする */
  aim(to: number, now = false): void {
    this.to = to;
    if (now) this.t = to;
  }
  press(): void {}
  pose(): void {}
  charts(): [] {
    return [];
  }
  place(w: number): void {
    this.w = w;
    const wide = w > 700,
      { id } = this.kind,
      h = wide ? Math.round(Math.min(480, Math.max(420, w * 0.42))) : 360,
      f = wide ? frameOf(wide, w, h, 262, -106) : frameOf(wide, w, h, 276, -98),
      b = new Parts(f),
      roll = id === 'el' || id === 'fi',
      /* 電源の線の左・右・奥・手前、電源の中央 */
      [L, R, T, B, M] = wide ? [50, 576, -54, 206, 106] : [30, 330, -58, 224, 116],
      /* 部品の中央 */
      [x, y] = wide ? [roll ? 190 : 330, 118] : [roll ? 98 : 196, 116],
      e = 40 + TAIL;
    if (id === 'ml') {
      /* 外部電極の下まで、基板の線を伸ばす */
      const p = wide ? 101 : 76;
      b.wire('vcc', `M${L} ${M + e}V${B}H${x - p}V${y + 8}H${x - p + 24}`).wire(
        'gnd',
        `M${x + p - 24} ${y + 8}H${x + p}V${B}H${R}V${T}H${L}V${M - e}`,
      );
    } else {
      /* 端子を差す穴の、中央からの長さと位置 */
      const K = wide ? 1.4 : 1,
        [dl, dr] = id === 'fi' ? [24, 14] : id === 'di' ? [44 * K, 44 * K] : [14, 14],
        Y = y + (roll ? rollOf(id, wide)[0] + 21 : 62 * K) / KY;
      b.wire('vcc', `M${L} ${M + e}V${B}H${x - dl}V${Y}`).wire('gnd', `M${x + dr} ${Y}V${B}H${R}V${T}H${L}V${M - e}`);
      b.hole(x - dl, Y).hole(x + dr, Y);
    }
    b.supply('unit', 'v', L, M, 40, 1);
    b.t('s-v', L + 8, B + 18, '', 'start', 'src').hue('vcc');
    b.t('s-v', R - 6, B + 18, '0 V', 'end').hue('gnd');
    /* 円板は下の電極が左の端子につながる */
    const [p, q] = id === 'di' ? ['gnd', 'vcc'] : ['vcc', 'gnd'];
    b.real(id, x, y, this.t, p, q, wide);
    this.top = this.h = h;
    this.frame = f;
    this.built = {
      kit: b,
      vmax: 10,
      volts: () => ({ vcc: E, gnd: 0 }),
      moved: () => ({}),
      texts: () => ({ src: voltText(E) }),
    };
  }
  step(dt: number): void {
    if (!this.moving) return;
    const d = this.to - this.t;
    this.t = RM.matches || Math.abs(d) < 0.004 ? this.to : this.t + Math.sign(d) * Math.min(Math.abs(d), dt * RATE);
    this.place(this.w);
    this.onMove();
  }
}
