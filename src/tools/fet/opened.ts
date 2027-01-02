/** 場面「種類と構造」。部品を分解して中のチップを見せ、下にその断面を拡大する */
import { pxOf } from '@lib/circuit/board/overlay';
import type { Frame, View } from '@lib/circuit/board/view';
import { C, type G, text } from '@lib/circuit/carrier';
import { RM } from '@lib/ui/motion';
import { beam } from './inside';
import { Junction, Planar } from './kinds';
import { big, type Tag } from './packages';
import { Parts } from './parts';
import type { Built, Chart, Scene, State } from './scene';
import { MosSection, type Now } from './section';
import { Trench } from './trench';

export type RealId = 'small' | 'power' | 'cmos' | 'jfet';
export interface Real {
  id: RealId;
  name: string;
  note: string;
  /** ゲート電圧が低いときと高いときの文 */
  say: readonly [string, string];
  /** ゲート電圧（低い・高い）[V] */
  vg: readonly [number, number];
}
export const REALS: readonly Real[] = [
  {
    id: 'small',
    name: '小信号用',
    note: 'チップの表面にゲートを並べたプレーナ型',
    vg: [0, 5],
    say: ['電流が流れない', '電子がゲートの下を通って裏面へ進む'],
  },
  {
    id: 'power',
    name: '電力用',
    note: '溝にゲートを埋め込んだトレンチ型',
    vg: [0, 5],
    say: ['電流が流れない', '電子が溝の壁に沿って裏面へ進む'],
  },
  {
    id: 'cmos',
    name: 'CMOS の IC',
    note: 'n チャネルと p チャネルを 1 つのチップに作る',
    vg: [0, 5],
    say: ['p チャネルだけがオン', 'n チャネルだけがオン'],
  },
  {
    id: 'jfet',
    name: '接合型（JFET）',
    note: 'ゲート電圧が 0 V のときに電流が流れる',
    vg: [-3, 0],
    say: ['空乏層が広がって電流が流れない', '空乏層の間を電流が流れる'],
  },
];
/** 分解の速さ [1/s] */
const RATE = 0.8;
export class Opened implements Scene {
  top = 0;
  h = 0;
  frame: Frame = { cx: 0, cy: 0, hw: 1, hh: 1, fit: [0, 0, 1, 1], board: [0, 0, 1, 1] };
  built: Built | null = null;
  readonly lit = {};
  off: readonly string[] = [];
  readonly turn = {};
  readonly full = 0.1;
  readonly live = false;
  readonly rate = [];
  kind: Real = REALS[0];
  /** ゲート電圧が高いか */
  high = true;
  /** 分解の程度と、向かう先。0 が組み立てた姿、1 が分解した姿 */
  t = 1;
  to = 1;
  /** 部品が動いて、図を組み立て直すとき */
  onMove: () => void = () => {};
  private tags: readonly Tag[] = [];
  private chip: readonly [number, number, number] = [0, 0, 0];
  private readonly planar = new Planar();
  private readonly trench = new Trench();
  private readonly pair = [new MosSection(true, true), new MosSection(true)] as const;
  private readonly junction = new Junction();
  /** 断面の粒が動き出しているか */
  private ready = false;
  get state(): State {
    const { kind, high } = this;
    return { mode: null, text: kind.say[high ? 1 : 0] };
  }
  place(w: number): void {
    const wide = w > 700,
      top = wide ? Math.round(Math.min(330, Math.max(290, w * 0.27))) : 286,
      lens = wide ? Math.round(Math.min(330, w * 0.27)) : 250,
      hh = wide ? 84 : 98,
      hw = (hh * w) / top,
      f: Frame = {
        cx: 0,
        cy: -4,
        hw,
        hh,
        fit: [-hw * 0.9, -hh, hw * 0.9, hh],
        board: [-hw - 80, -hh - 80, hw + 80, hh + 80],
        least: 0.8,
      },
      b = new Parts(f);
    b.wide = wide;
    const r = big(b, this.kind.id, this.t, wide);
    this.tags = r.tags;
    this.chip = r.chip;
    this.top = top;
    this.h = top + lens;
    this.frame = f;
    this.planar.size(w, lens);
    this.trench.size(w, lens);
    this.junction.size(w, lens);
    const half = Math.ceil(w / 2);
    for (const m of this.pair) m.size(half, lens - 30);
    this.built = { kit: b, vmax: 6, volts: () => ({}), amps: () => ({}), texts: () => ({}) };
    if (!this.ready) this.settle();
    this.ready = true;
  }
  /** 断面に渡す電圧と電流。計算ではなく、決めた 2 組を使う */
  private get now(): Now {
    const { kind, high } = this,
      vgs = kind.vg[high ? 1 : 0];
    return { ch: 'n', vgs, vds: high ? 0.3 : 6, q: high ? 2.6 : 0, id: high ? 0.09 : 0, mode: high ? 'lin' : 'off' };
  }
  step(dt: number): void {
    if (this.t !== this.to) {
      const d = this.to - this.t,
        go = RM.matches ? 1 : dt * RATE;
      this.t = Math.abs(d) <= go ? this.to : this.t + Math.sign(d) * go;
      this.onMove();
    }
    const { now, high } = this;
    switch (this.kind.id) {
      case 'small':
        this.planar.step(dt, now);
        break;
      case 'power':
        this.trench.step(dt, now);
        break;
      case 'jfet':
        this.junction.step(dt, now);
        break;
      default: {
        const on = { vds: 0.15, q: 2.4, id: 0.03, mode: 'lin' } as const,
          no = { vds: 5, q: 0, id: 0, mode: 'off' } as const;
        this.pair[0].step(dt, { ch: 'p', vgs: high ? 0 : 5, ...(high ? no : on) });
        this.pair[1].step(dt, { ch: 'n', vgs: high ? 5 : 0, ...(high ? on : no) });
      }
    }
  }
  settle(): void {
    for (let i = 0; i < 90; i++) this.step(1 / 30);
  }
  over(g: G, v: View, w: number): void {
    const { top, chip, tags, h } = this,
      vg = this.kind.vg[this.high ? 1 : 0],
      wide = w > 700,
      px = wide ? 14.5 : 13;
    g.save();
    g.beginPath();
    g.rect(0, 0, w, top);
    g.clip();
    beam(g, pxOf(v, w, chip), (w * v.k * 10) / (2 * v.f.hw), top, 0, w);
    if (this.t > 0.55) {
      g.globalAlpha = Math.min(1, (this.t - 0.55) * 4);
      for (const { s, at, to, an } of tags) {
        const a = pxOf(v, w, at),
          b = pxOf(v, w, to),
          e = an === 'r' ? 6 : an === 'l' ? -6 : 0;
        g.strokeStyle = g.fillStyle = '#dfe8ef';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(a[0] + e, a[1]);
        g.lineTo(...b);
        g.stroke();
        g.beginPath();
        g.arc(...b, 2.6, 0, 7);
        g.fill();
        text(g, s, a[0], a[1], {
          px,
          weight: 700,
          color: '#eef3f6',
          align: an === 'r' ? 'right' : 'left',
          halo: '#1c3a5e',
        });
      }
      g.globalAlpha = 1;
    }
    g.restore();
    if (this.kind.id === 'small') this.planar.draw(g, 0, top);
    else if (this.kind.id === 'power') this.trench.draw(g, 0, top);
    else if (this.kind.id === 'jfet') this.junction.draw(g, 0, top);
    else {
      const [p, n] = this.pair;
      g.fillStyle = '#0b1016';
      g.fillRect(0, top, w, h - top);
      text(g, 'p チャネル（ソース 5 V）', p.w / 2, top + 16, { px, weight: 700, color: '#ffc39a' });
      text(g, 'n チャネル（ソース 0 V）', w - n.w / 2, top + 16, { px, weight: 700, color: '#a6e0f5' });
      p.draw(g, 0, top + 30);
      n.draw(g, w - n.w, top + 30);
    }
    g.fillStyle = C.guide;
    g.fillRect(0, top - 1, w, 2);
    /* ゲート電圧 */
    const s = `${this.kind.id === 'cmos' ? '入力' : 'ゲート'} ${String(vg).replace('-', '−')} V`;
    /* 狭い幅では、右上の操作の案内と重ならないように下げる */
    text(g, s, 14, w < 340 ? 44 : 24, {
      px: px + 3,
      weight: 700,
      color: vg > 0 ? '#b2e84c' : vg < 0 ? '#cf8dff' : '#aab6c2',
      align: 'left',
      halo: '#1c3a5e',
    });
  }
  charts(): readonly Chart[] {
    return [];
  }
}
