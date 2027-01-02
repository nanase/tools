/** 場面「中を見る」。切り開いたトランジスタを回路につなぎ、その断面を下に拡大する */
import { frameOf } from '@lib/circuit/board/frame';
import { TAIL } from '@lib/circuit/board/kit';
import { chase, pxOf } from '@lib/circuit/board/overlay';
import { type Frame, KY, type View } from '@lib/circuit/board/view';
import { C, type G } from '@lib/circuit/carrier';
import { ampText, voltText } from '@lib/circuit/format';
import { modeOf, RC } from './bjt';
import { AMP } from './boards';
import { gainChart, outChart } from './charts';
import type { Now } from './crowd';
import { insideNet, LAMP, RB, S, signOf, VCC } from './demos';
import { timesText } from './format';
import { Parts } from './parts';
import type { Built, Chart, Scene, State } from './scene';
import { Section } from './section';
import type { Chip } from './shapes';

/** ベース側の電源電圧が vb [V] のときの状態 */
export function solveAt(vb: number): Now {
  const n = insideNet(),
    was = S.vb;
  S.vb = vb;
  n.step(1);
  n.step(1);
  S.vb = was;
  const { ic, ib, fwd, rev } = n.q[0],
    s = signOf(S.pol),
    [vbe, vce] = [s * n.x[2], s * n.x[3]],
    vbc = vbe - vce + ic * RC[S.pol],
    up = (v: number): number => Math.max(0, v);
  return {
    ...{ pol: S.pol, w: S.w, mode: modeOf(ic, vbc), vbe, vbc, vce },
    ...{ ic: up(ic), ib: up(ib), fwd: up(fwd), rev: up(rev) },
  };
}
/** 表の間隔 [V] と、右端 [V] */
const PITCH = 0.05,
  END = 5;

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
  readonly rate = '';
  now: Now = solveAt(S.vb);
  private glow = 0;
  private chip: Chip = { c: [0, 0, 0], w: 1 };
  private readonly section = new Section();
  /** PITCH ごとに解いた表と、その条件 */
  private table: Now[] = [];
  private key = '';

  /** ベース側の電源電圧が vb [V] のときの状態。表の間は直線でつなぐ */
  at(vb: number): Now {
    const key = `${S.pol} ${S.w}`;
    if (this.key !== key) {
      this.key = key;
      this.table = Array.from({ length: END / PITCH + 1 }, (_, k) => solveAt(k * PITCH));
    }
    const p = Math.max(0, Math.min(END, vb)) / PITCH,
      i = Math.min(this.table.length - 2, Math.floor(p)),
      [a, b] = [this.table[i], this.table[i + 1]],
      mix = (k: 'vbe' | 'vbc' | 'vce' | 'ic' | 'ib' | 'fwd' | 'rev'): number => a[k] + (b[k] - a[k]) * (p - i),
      [ic, vbc] = [mix('ic'), mix('vbc')];
    return {
      ...{ pol: S.pol, w: S.w, mode: modeOf(ic, vbc), vbe: mix('vbe'), vbc, vce: mix('vce') },
      ...{ ic, ib: mix('ib'), fwd: mix('fwd'), rev: mix('rev') },
    };
  }
  get state(): State {
    const { mode, ib, ic } = this.now,
      x = timesText(ic / ib);
    if (mode === 'off') return { mode, text: 'コレクタ電流がほとんど流れない' };
    return {
      mode,
      text: mode === 'sat' ? `コレクタ電流はベース電流の ${x}でほぼ上限` : `コレクタ電流はベース電流の ${x}`,
    };
  }
  place(w: number): void {
    const wide = w > 700,
      top = wide ? Math.round(Math.min(340, Math.max(300, w * 0.29))) : 270,
      f = frameOf(wide, w, top, wide ? 188 : 200, wide ? -14 : -16),
      b = new Parts(f),
      /* 左端・トランジスタ・右端の x、上・ベース側・下の線の y */
      [L, cx, xr, T, M, B] = wide ? [54, 320, 520, 30, 90, 156] : [20, 192, 302, 26, 86, 160],
      /* トランジスタの左右の穴と奥の穴・直流電源・抵抗器の、中央からの長さ */
      [pad, back, unit, half] = wide ? [84, 38, 44, 28] : [60, 40, 42, 20],
      end = unit + TAIL,
      /* 直流電源・抵抗器・乾電池の x、電球の y */
      xs = L + end,
      xe = xs + end + (wide ? 44 : half),
      xm = (L + xr) / 2,
      yl = (T + B) / 2 - (wide ? 0 : 6),
      bulb = 24;
    b.wide = wide;
    b.wire('gnd', `M${xm - 58} ${T}H${L}V${B}H${cx - pad}`).wire('vcc', `M${xm + 58} ${T}H${xr}V${yl - bulb}`);
    b.wire('col', `M${xr} ${yl + bulb}V${B}H${cx + pad}`);
    b.wire('sup', `M${xs + end} ${M}H${xe - half}`).wire('base', `M${xe + half} ${M}H${cx}V${B - back}`);
    b.battery('h', xm, T, 48, 1, { n: 4, R: 8.5, name: 'cell' });
    b.supply('unit', 'h', xs, M, unit, 1);
    b.resistor('h', xe, M, half, 'sup', 'base', RB).t('s-n', xe, M - 18, '2.2 kΩ', 'middle');
    b.bulb('fil', xr, yl, 'vcc', 'col');
    this.chip = b.opened(S.pol, cx, B, pad, back, 'gnd', 'base', 'col');
    b.sym(cx + pad + (wide ? -2 : 11), B - (wide ? 36 : 32), S.pol, { lie: true });
    b.jn([L, M])
      .t('s-v', xm + 62, T + 20, '', 'start', 'cell')
      .hue('vcc');
    b.t('s-v', xs, M + (wide ? 35 : 38), '', 'middle', 'src').hue('sup');
    b.read(xe + (wide ? 6 : 4), M + (wide ? 27 : 29), 'ベース電流', 'ib').tint(AMP);
    b.read(xr - 20, yl - (wide ? 4 : 24), 'コレクタ電流', 'ic', 'end').tint(AMP);
    b.t('s-t', cx - pad - (wide ? 18 : 34), B + 19, 'エミッタ', 'middle');
    b.t('s-t', cx + pad + (wide ? 18 : 24), B + 19, 'コレクタ', 'middle');
    b.t('s-t', cx + 10, B - back + 1, 'ベース');
    if (wide) b.t('s-v', cx + 44, B - back + 1, '', 'start', 'vb').hue('base');
    b.flow([
      {
        k: 'ic',
        p: [
          [
            [L, M],
            [L, T],
            [xr, T],
            [xr, B],
            [cx, B],
          ],
        ],
      },
      {
        k: 'ie',
        p: [
          [
            [cx, B],
            [L, B],
            [L, M],
          ],
        ],
      },
      {
        k: 'ib',
        p: [
          [
            [L, M],
            [cx, M],
            [cx, B],
          ],
        ],
      },
    ]);
    const lens = this.section.height(w);
    this.section.size(w, lens);
    this.top = top;
    this.h = top + lens;
    this.frame = f;
    this.built = {
      kit: b,
      vmax: VCC,
      volts: () => {
        const s = signOf(S.pol),
          { vce, vbe } = this.now;
        return { gnd: 0, vcc: s * VCC, col: s * vce, sup: s * S.vb, base: s * vbe };
      },
      amps: () => {
        const s = signOf(S.pol),
          { ic, ib } = this.now;
        return { ic: s * ic, ib: s * ib, ie: s * (ic + ib) };
      },
      texts: () => {
        const s = signOf(S.pol),
          { vbe, ib, ic } = this.now;
        return {
          cell: voltText(s * VCC),
          src: voltText(s * S.vb, 2),
          vb: voltText(s * vbe, 2),
          ib: ampText(ib),
          ic: ampText(ic),
        };
      },
    };
  }
  step(dt: number): void {
    this.now = this.at(S.vb);
    this.glow = chase(this.glow, Math.min(1, (this.now.ic / this.full) ** 1.3), dt, 10);
    this.lit = { fil: this.glow, 'fil-glass': this.glow * 0.75 };
    /* pnp 型では電源の向きが逆になる */
    for (const k of ['unit', 'cell']) this.turn[k] = chase(this.turn[k], S.pol === 'pnp' ? Math.PI : 0, dt, 13);
    this.section.step(dt, this.now);
  }
  settle(): void {
    for (let i = 0; i < 90; i++) this.step(1 / 30);
  }
  over(g: G, v: View, w: number): void {
    const { top, chip } = this,
      [X, Y, Z] = chip.c,
      [x, y] = pxOf(v, w, [X, Y / KY, Z]),
      r = Math.max(9, (chip.w * 1.5 * w * v.k) / (2 * v.f.hw));
    g.save();
    g.beginPath();
    g.rect(0, 0, w, top);
    g.clip();
    /* トランジスタから断面の図へ広がる線 */
    const fade = g.createLinearGradient(0, y, 0, top);
    fade.addColorStop(0, `${C.guide}00`);
    fade.addColorStop(1, `${C.guide}22`);
    g.fillStyle = fade;
    g.beginPath();
    g.moveTo(x - r, y);
    g.lineTo(0, top);
    g.lineTo(w, top);
    g.lineTo(x + r, y);
    g.fill();
    g.strokeStyle = C.guide;
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(x - r, y);
    g.lineTo(0, top);
    g.moveTo(x + r, y);
    g.lineTo(w, top);
    g.stroke();
    g.lineWidth = 2.2;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.stroke();
    g.restore();
    this.section.draw(g, top);
    g.fillStyle = C.guide;
    g.fillRect(0, top - 1, w, 2);
  }
  charts(): readonly [Chart, Chart] {
    const { now } = this,
      { pol, w } = S;
    return [
      {
        title: 'ベース電流とコレクタ電流',
        keys: [],
        draw: (o) => {
          this.at(0);
          gainChart(o, { pol, path: this.table.map((n) => [n.ib, n.ic] as const), at: now, top: 120, max: 2 });
        },
      },
      {
        title: 'コレクタ・エミッタ間電圧とコレクタ電流',
        keys: [
          ['ベース電流ごとの出力特性', '--ch2'],
          ['電球の負荷線', '--ink-3'],
        ],
        draw: (o) =>
          outChart(o, {
            ...{ pol, w, ibs: [1e-4, 2e-4, 3e-4, 4e-4, 5e-4, 6e-4], unit: 'mA', top: 120, vmax: 7 },
            ...{ load: { v: VCC, r: LAMP }, at: [{ v: now.vce, i: now.ic }] },
          }),
      },
    ];
  }
}
