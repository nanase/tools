/** 場面「中を見る」。切り開いた FET を回路につなぎ、その断面を下に拡大する */
import { frameOf } from '@lib/circuit/board/frame';
import { TAIL } from '@lib/circuit/board/kit';
import { chase, pxOf } from '@lib/circuit/board/overlay';
import { type Frame, KY, type View } from '@lib/circuit/board/view';
import { C, type G } from '@lib/circuit/carrier';
import { ampText, voltText } from '@lib/circuit/format';
import { AMP } from './boards';
import { outChart, relChart, steps } from './charts';
import { insideNet, LAMP, RG, S, signOf, VCC } from './demos';
import { KIND, modeOf, over } from './mos';
import { Parts } from './parts';
import type { Built, Chart, Scene, State } from './scene';
import { MosSection, type Now } from './section';
import type { Chip } from './shapes';

/** 「ゲート側の電源電圧」の刻みと上限 [V] */
const PITCH = 0.05,
  END = 5;
/** ゲート側の電源電圧の大きさが vg [V] のときの状態 */
export function solveAt(vg: number): Now {
  const n = insideNet(),
    was = S.vg;
  S.vg = vg;
  n.step(1);
  n.step(1);
  S.vg = was;
  const { id, vgs, vds } = n.m[0],
    f = KIND[S.ch],
    s = signOf(S.ch);
  return {
    ch: S.ch,
    vgs: s * n.x[2],
    vds: s * n.x[3],
    q: over(f, vgs),
    id: Math.max(0, id),
    mode: modeOf(f, vgs, vds, id),
  };
}
/** 図の上の丸から、下の拡大図へ広がる線 */
export function beam(g: G, [x, y]: readonly [number, number], r: number, top: number, a: number, b: number): void {
  const fade = g.createLinearGradient(0, y, 0, top);
  fade.addColorStop(0, `${C.guide}00`);
  fade.addColorStop(1, `${C.guide}14`);
  g.fillStyle = fade;
  g.beginPath();
  g.moveTo(x - r, y);
  g.lineTo(a, top);
  g.lineTo(b, top);
  g.lineTo(x + r, y);
  g.fill();
  g.strokeStyle = `${C.guide}66`;
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x - r, y);
  g.lineTo(a, top);
  g.moveTo(x + r, y);
  g.lineTo(b, top);
  g.stroke();
  g.strokeStyle = C.guide;
  g.lineWidth = 2.2;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.stroke();
}
export class Inside implements Scene {
  top = 0;
  h = 0;
  frame: Frame = frameOf(true, 1000, 330, 184);
  built: Built | null = null;
  lit: Record<string, number> = {};
  readonly off: readonly string[] = [];
  turn: Record<string, number> = {};
  readonly full = 0.1;
  readonly live = false;
  readonly rate = [];
  /** 今の電圧と電流 */
  now: Now = solveAt(S.vg);
  private glow = 0;
  private chip: Chip = { c: [0, 0, 0], w: 1 };
  private readonly section = new MosSection();
  /** 欄の刻みごとの状態と、その型 */
  private table: Now[] = [];
  private key = '';

  /** ゲート側の電源電圧が vg [V] のときの状態 */
  at(vg: number): Now {
    if (this.key !== S.ch) {
      this.key = S.ch;
      this.table = Array.from({ length: END / PITCH + 1 }, (_, k) => solveAt(k * PITCH));
    }
    return this.table[Math.round(Math.max(0, Math.min(END, vg)) / PITCH)];
  }
  get state(): State {
    const { mode, id, vds } = this.now;
    if (mode === 'off') return { mode, text: 'ドレイン電流がほとんど流れない' };
    return mode === 'sat'
      ? { mode, text: 'ドレイン電流は主にゲート電圧で決まる' }
      : { mode, text: `オン抵抗は ${(vds / id).toFixed(1)} Ω` };
  }
  place(w: number): void {
    const wide = w > 700,
      top = wide ? Math.round(Math.min(330, Math.max(290, w * 0.27))) : 270,
      f = frameOf(wide, w, top, wide ? 188 : 200, wide ? -14 : -16),
      b = new Parts(f),
      [L, cx, xr, T, M, B] = wide ? [54, 320, 520, 30, 90, 156] : [20, 192, 302, 26, 86, 160],
      [pad, back, unit, half] = wide ? [84, 38, 44, 28] : [60, 40, 42, 20],
      end = unit + TAIL,
      xs = L + end,
      xe = xs + end + (wide ? 44 : half),
      xm = (L + xr) / 2,
      yl = (T + B) / 2 - (wide ? 0 : 6),
      bulb = 24;
    b.wide = wide;
    b.wire('gnd', `M${xm - 58} ${T}H${L}V${B}H${cx - pad}`).wire('vcc', `M${xm + 58} ${T}H${xr}V${yl - bulb}`);
    b.wire('drain', `M${xr} ${yl + bulb}V${B}H${cx + pad}`);
    b.wire('sup', `M${xs + end} ${M}H${xe - half}`).wire('gate', `M${xe + half} ${M}H${cx}V${B - back}`);
    b.battery('h', xm, T, 48, 1, { n: 4, R: 8.5, name: 'cell' });
    b.supply('unit', 'h', xs, M, unit, 1);
    b.resistor('h', xe, M, half, 'sup', 'gate', RG).t('s-n', xe, M - 18, '2.2 kΩ', 'middle');
    b.bulb('fil', xr, yl, 'vcc', 'drain');
    this.chip = b.slit(S.ch, cx, B, pad, back, 'gnd', 'gate', 'drain');
    b.mark(cx + pad + (wide ? -2 : 3), B - (wide ? 36 : 26), S.ch, { lie: true });
    b.jn([L, M])
      .t('s-v', xm + 62, T + 20, '', 'start', 'cell')
      .hue('vcc');
    b.t('s-v', xs, M + (wide ? 35 : 38), '', 'middle', 'src').hue('sup');
    b.read(xe + (wide ? 6 : 4), M + (wide ? 27 : 29), 'ゲート電流', 'ig').tint(AMP);
    b.read(xr - 20, yl - (wide ? 4 : 24), 'ドレイン電流', 'id', 'end').tint(AMP);
    b.t('s-t', cx - pad - (wide ? 18 : 34), B + 19, 'ソース', 'middle');
    b.t('s-t', cx + pad + (wide ? 18 : 24), B + 19, 'ドレイン', 'middle');
    b.t('s-t', cx + 10, B - back + 1, 'ゲート');
    b.flow([
      {
        k: 'id',
        p: [
          [
            [L, T],
            [xr, T],
            [xr, B],
            [L, B],
            [L, T],
          ],
        ],
      },
    ]);
    const lens = wide ? Math.round(Math.min(330, w * 0.27)) : 270;
    this.section.size(w, lens);
    this.top = top;
    this.h = top + lens;
    this.frame = f;
    const s = (): number => signOf(S.ch);
    this.built = {
      kit: b,
      vmax: VCC,
      volts: () => ({ gnd: 0, vcc: s() * VCC, drain: s() * this.now.vds, sup: s() * S.vg, gate: s() * S.vg }),
      amps: () => ({ id: s() * this.now.id }),
      texts: () => ({ cell: voltText(s() * VCC), src: voltText(s() * S.vg, 2), ig: '0 mA', id: ampText(this.now.id) }),
    };
  }
  step(dt: number): void {
    this.now = this.at(S.vg);
    this.glow = chase(this.glow, Math.min(1, (this.now.id / this.full) ** 1.3), dt, 10);
    this.lit = { fil: this.glow, 'fil-glass': this.glow * 0.75 };
    for (const k of ['unit', 'cell']) this.turn[k] = chase(this.turn[k], S.ch === 'p' ? Math.PI : 0, dt, 13);
    this.section.step(dt, this.now);
  }
  settle(): void {
    for (let i = 0; i < 90; i++) this.step(1 / 30);
  }
  over(g: G, v: View, w: number): void {
    const { top, chip } = this,
      [X, Y, Z] = chip.c,
      r = Math.max(9, (chip.w * 1.5 * w * v.k) / (2 * v.f.hw));
    g.save();
    g.beginPath();
    g.rect(0, 0, w, top);
    g.clip();
    beam(g, pxOf(v, w, [X, Y / KY, Z]), r, top, 0, w);
    g.restore();
    this.section.draw(g, 0, top);
    g.fillStyle = C.guide;
    g.fillRect(0, top - 1, w, 2);
  }
  charts(): readonly Chart[] {
    const { now } = this,
      kind = S.ch,
      neg = kind === 'p';
    return [
      {
        title: 'ゲート電圧とドレイン電流',
        keys: [],
        draw: (o) => {
          this.at(0);
          relChart(o, {
            xs: steps(0, END, 0.5),
            ys: steps(0, 120, 20),
            xn: 'ゲート・ソース間電圧（V）',
            yn: 'ドレイン電流（mA）',
            neg,
            skip: o.w > 400 ? 1 : 2,
            at: [S.vg, now.id * 1000],
            lines: [{ ps: this.table.map((n, k) => [k * PITCH, n.id * 1000] as const), c: '--ch1' }],
          });
        },
      },
      {
        title: 'ドレイン・ソース間電圧とドレイン電流',
        keys: [
          ['ゲート・ソース間電圧ごとの出力特性', '--ch2'],
          ['電球の負荷線', '--ink-3'],
        ],
        draw: (o) =>
          outChart(o, {
            kind,
            vgs: kind === 'n' ? [2.2, 2.4, 2.5, 2.6, 2.7, 5] : [3.4, 3.6, 3.8, 4, 4.2, 5],
            top: 120,
            vmax: 7,
            load: { v: VCC, r: LAMP },
            at: { v: now.vds, i: now.id },
          }),
      },
    ];
  }
}
