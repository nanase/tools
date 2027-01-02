/** 場面「中を見る」。切り開いたダイオードを基板の回路につなぎ、接合を下に拡大する */
import { frameOf, WIDE } from '@lib/circuit/board/frame';
import { TAIL } from '@lib/circuit/board/kit';
import { chase, pxOf } from '@lib/circuit/board/overlay';
import { type Frame, KY, type View } from '@lib/circuit/board/view';
import { C, type G } from '@lib/circuit/carrier';
import { waveChart } from '@lib/circuit/charts';
import { type Band, flows, insideBand } from './bands';
import { AMP, type Built } from './boards';
import { cvChart, ivChart } from './charts';
import { S } from './demos';
import { ampText, CV_MIN, farad, LUX, series, voltText } from './device';
import { Micro } from './micro';
import { Parts } from './parts';
import type { Chart, Scene } from './scene';
import type { Chip } from './shapes';

/** 電球の抵抗と、小さな電流を見るときの抵抗 [Ω] */
const LAMP = 120,
  HIGH = 100e3;
/** 交流の山の電圧 [V] と、画面での 1 周期・波形の長さ [s]。50 Hz を 1/200 の速さで見せる */
const PEAK = 10,
  LAP = 4,
  SPAN = 8,
  SLOW = 200;
export class Inside implements Scene {
  top = 0;
  h = 0;
  frame: Frame = frameOf(true, 1000, 330, 184);
  built: Built | null = null;
  lit: Record<string, number> = {};
  off: string[] = [];
  readonly turn: Record<string, number> = {};
  readonly rate = `実際の 1/${SLOW} の速さ`;
  /** 電源の電圧 [V]。可変容量ダイオードは vr を使う */
  e = 6;
  vr = -3;
  private time = 0;
  private glow = 0;
  private now = { v: 0, i: 0 };
  /** [時刻, 電源の電圧, 負荷の電圧] */
  private hist: number[][] = [];
  private chip: Chip = { c: [0, 0, 0], w: 1 };
  private micro: Micro | null = null;

  /** 小さな電流を見る種類 */
  private get tiny(): boolean {
    return S.kind.id === 'ph' || S.kind.id === 'vc';
  }
  private get load(): number {
    return this.tiny ? HIGH : LAMP;
  }
  private get lx(): number {
    return S.kind.id === 'ph' ? S.lux : 0;
  }
  get full(): number {
    return S.kind.full;
  }
  /** 交流につないでいるか */
  get live(): boolean {
    return S.src === 'ac' && !this.tiny;
  }
  /** 電源の電圧の入力欄に塗る範囲 */
  get band(): Band {
    return insideBand(S.kind, this.load, this.lx);
  }
  private supply(): number {
    if (S.kind.id === 'vc') return this.vr;
    return this.live ? PEAK * Math.sin((this.time / LAP) * 2 * Math.PI) : this.e;
  }
  press(): void {}
  place(w: number): void {
    const wide = w > 700,
      top = wide ? Math.round(Math.min(330, Math.max(290, w * 0.29))) : 300,
      low = wide ? 210 : 190,
      { id } = S.kind,
      up = id === 'ph' || id === 'vc',
      [sy, T, B] = wide ? [184, 36, 140] : [210, 26, 152],
      f = frameOf(wide, w, top, sy),
      b = new Parts(f),
      u = (x: number): number => (wide ? x * WIDE : x),
      [L, cx, xr] = [wide ? 50 : 32, u(172), u(304)],
      [pad, H, R] = wide ? [84, 44, 20] : [60, 33, 16],
      m = (T + B) / 2,
      half = this.tiny ? 32 : 24,
      HU = wide ? 32 : 38,
      E = HU + TAIL;
    b.wire('vcc', `M${L} ${m + E}V${B}H${cx - pad}`)
      .wire('out', `M${cx + pad} ${B}H${xr}V${m + half}`)
      .wire('gnd', `M${L} ${m - E}V${T}H${xr}V${m - half}`);
    b.supply('unit', 'v', L, m, HU, 1, this.live);
    b.t('s-v', L + 34, B - 22, '', 'start', 'src').hue('vcc');
    b.t('s-v', L + 34, T + (wide ? 26 : 46), '基準 0 V', 'start').hue('gnd');
    this.chip = b.opened(id, cx, B, pad, H, R, 'vcc', 'out');
    b.symbol('mark', id, 'h', up ? cx + pad + (wide ? -4 : 8) : cx, up ? B - 26 : B - R - 32, 1, 9);
    b.read(cx, T + 21, id === 'vc' ? '静電容量' : 'ダイオードの電圧', 'volt');
    b.read(wide ? (cx + xr) / 2 + 20 : xr - 18, wide ? T + 21 : B + 19, '電流', 'amp').tint(AMP);
    if (this.tiny) b.res(xr, m - half, m + half, 'gnd', 'out', HIGH).t('s-n', xr - 14, m + 4, '100 kΩ', 'end');
    else b.bulb('fil', xr, m, 'gnd', 'out');
    if (id === 'ph') b.sun(cx, B, 30, 120);
    if (up) {
      const z = this.chip.c[2];
      b.t('s-v', cx + 29, B - 12, 'p', 'start', '', z).tint('#ffc39a');
      b.t('s-v', cx + 29, B + 27, 'n', 'start', '', z).tint('#a6e0f5');
    }
    b.flow([
      {
        k: 'i',
        p: [
          [
            [L, m],
            [L, B],
            [xr, B],
            [xr, T],
            [L, T],
            [L, m],
          ],
        ],
      },
    ]);
    this.top = top;
    this.h = top + low;
    this.frame = f;
    this.built = {
      kit: b,
      vmax: PEAK,
      volts: () => ({ vcc: this.supply(), out: this.now.i * this.load, gnd: 0 }),
      amps: () => ({ i: this.now.i }),
      texts: () => ({ src: voltText(this.supply()), amp: ampText(this.now.i), volt: this.reading() }),
    };
    if (this.micro?.w !== w || this.micro.kind !== S.kind)
      this.micro = new Micro(
        S.kind,
        w,
        low,
        wide ? { r: 9, gap: 41, speed: 74, px: 15 } : { r: 7.5, gap: 32, speed: 46, px: 13.5 },
        this.now.v,
      );
  }
  /** ダイオードの電圧。可変容量ダイオードでは静電容量 */
  private reading(): string {
    const { v } = this.now;
    if (S.kind.id !== 'vc') return voltText(v, 2);
    return -v < CV_MIN ? '40 pF 超' : `${farad(-v).toFixed(0)} pF`;
  }
  step(dt: number): void {
    this.time += dt;
    const e = this.supply();
    this.now = series(S.kind, e, this.load, this.lx);
    const { i, v } = this.now;
    this.glow = chase(this.glow, this.tiny ? 0 : Math.min(1, (Math.abs(i) / 0.1) ** 1.3), dt, 10);
    this.lit = {
      fil: this.glow,
      'fil-glass': this.glow * 0.75,
      sun: Math.log10(Math.max(1, S.lux)) / 4,
    };
    this.off = S.lux ? [] : ['sun'];
    /* 電圧がマイナスのときは、電源を逆につなぐ */
    this.turn.unit = chase(this.turn.unit, !this.live && e < 0 ? Math.PI : 0, dt, 13);
    if (this.micro) {
      this.micro.light = this.lx * LUX;
      this.micro.step(dt, v, i);
    }
    this.hist.push([this.time, e, i * this.load]);
    while (this.hist[0][0] < this.time - SPAN - 0.2) this.hist.shift();
  }
  settle(): void {
    for (let i = 0; i < 90; i++) this.step(1 / 30);
  }
  fresh(): void {
    this.time = 0;
    this.hist = [];
  }
  over(g: G, view: View, w: number): void {
    const { top, chip, micro } = this,
      [X, Y, Z] = chip.c,
      [x, y] = pxOf(view, w, [X, Y / KY, Z]),
      r = Math.max(9, (chip.w * 1.75 * w * view.k) / (2 * view.f.hw));
    /* 接合を囲む円から、下の拡大図の両端へ広げる */
    g.save();
    g.beginPath();
    g.rect(0, 0, w, top);
    g.clip();
    const fade = g.createLinearGradient(0, y, 0, top);
    fade.addColorStop(0, `${C.guide}00`);
    fade.addColorStop(1, `${C.guide}1f`);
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
    micro?.draw(g, 0, top);
    g.fillStyle = C.guide;
    g.fillRect(0, top - 1, w, 2);
  }
  charts(): readonly [Chart, Chart] {
    const { lx, live, now, hist, time, full } = this,
      iv: Chart = {
        title: '電圧と電流',
        keys: lx
          ? [
              ['光があるとき', '--ch2'],
              ['光がないとき', '--ink-3'],
            ]
          : [],
        draw: (o) => ivChart(o, { kind: S.kind, at: [now], top: full * 1000, lx, flows: (i) => flows(i, full) }),
      };
    if (S.kind.id === 'vc') return [{ title: '電圧と静電容量', keys: [], draw: (o) => cvChart(o, -now.v) }, iv];
    const name = this.tiny ? '抵抗' : '電球',
      /* 交流の波形は、実際の時間で目盛りを書く */
      q = live ? 1 / SLOW : 1;
    return [
      iv,
      {
        title: `電源と${name}の電圧`,
        keys: [
          ['電源', '--ink-3'],
          [name, '--ch1'],
        ],
        draw: (o) =>
          waveChart(o, {
            hist: hist.map(([t, ...r]) => [t * q, ...r]),
            now: time * q,
            span: SPAN * q,
            range: [-11, 11],
            traces: ['--ink-3', '--ch1'],
          }),
      },
    ];
  }
}
