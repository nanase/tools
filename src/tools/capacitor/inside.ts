/** 場面「中を見る」。向かい合う 2 枚の極板を回路につなぎ、下に極板のまわりを拡大する */
import { frameOf } from '@lib/circuit/board/frame';
import { TAIL } from '@lib/circuit/board/kit';
import { chase, pxOf } from '@lib/circuit/board/overlay';
import { GAP } from '@lib/circuit/board/segments';
import { SWING } from '@lib/circuit/board/shapes';
import { type Frame, KY, type View } from '@lib/circuit/board/view';
import { C, type G } from '@lib/circuit/carrier';
import { AMP, br } from './boards';
import { ampText, capText, ohmText, voltText } from './format';
import { FULL, Gap, MOST } from './gap';
import { Parts } from './parts';
import { Plates, type Pos } from './plates';
import type { Built, Chart, Scene } from './scene';

/** 波形の長さ [s] */
const SPAN = 10;
/** 電流計の範囲 [A] */
const RANGES = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5];
/** スイッチの刃の角度 [rad] */
const ANGLE: Record<Pos, number> = { ch: 0, off: Math.PI / 4, dis: Math.PI / 2 };

export class Inside implements Scene {
  top = 0;
  h = 0;
  frame: Frame = frameOf(true, 1000, 330, 184, -18);
  built: Built | null = null;
  readonly lit = {};
  readonly off: readonly string[] = [];
  readonly turn: Record<string, number> = {};
  readonly rate = '実際の速さ';
  /** 粒が 1 個分進むと、拡大図の極板の電子が 1 個変わる */
  readonly gain = (GAP * MOST) / FULL;
  readonly cell = new Plates();
  /** 図のスイッチを押した */
  onLever: () => void = () => {};
  /** 極板が動き、図を組み立て直した */
  onMove: () => void = () => {};
  /** コンデンサの電圧・電源の電圧 [V]・電流 [mA] の記録 */
  private readonly hist = { v: [] as [number, number][], e: [] as [number, number][], i: [] as [number, number][] };
  /** 充電か放電を始めた時刻と電圧、向かう先の電圧。時定数の点を出さないときは null */
  private from: { t: number; v: number; to: number } | null = null;
  private zoom: Gap | null = null;
  private w = 0;
  /** 回路図の中の極板の位置 */
  private at: readonly [number, number] = [0, 0];

  /** 電流計と電流の波形の範囲 [A]。波形に残っている電流も収める */
  private get full(): number {
    const { e, v, r } = this.cell,
      most = this.hist.i.reduce((m, p) => Math.max(m, Math.abs(p[1]) / 1000), Math.max(e, Math.abs(v)) / r);
    return RANGES.find((q) => q >= most * 0.999) ?? 0.5;
  }
  /** 充電か放電の始まりとして記録する。変化が小さいときは記録しない */
  mark(): void {
    const { pos, ac, e, v, t } = this.cell,
      to = pos === 'ch' ? e : 0;
    this.from = pos === 'off' || (ac && pos === 'ch') || Math.abs(to - v) < 0.5 ? null : { t, v, to };
  }
  /** 極板をすぐに目標の形にする */
  settle(): void {
    this.cell.settle();
    this.mark();
  }
  /** 空のコンデンサから始め直す */
  empty(): void {
    this.cell.empty();
    this.mark();
  }
  press(k: string): void {
    if (k === 'lever') this.onLever();
  }
  place(w: number): void {
    const { cell } = this,
      wide = w > 700,
      top = wide ? Math.round(Math.min(330, Math.max(290, w * 0.29))) : 300,
      low = wide ? 220 : 196,
      [foot, head, T, B] = wide ? [186, -34, 26, 138] : [210, -26, 26, 152],
      f = frameOf(wide, w, top, foot, head),
      b = new Parts(f),
      /* 電源・スイッチ・極板・抵抗器の位置。曲がる所と分かれる所の間は、粒の間隔の整数倍にそろえる */
      [L, xs, xc, xr] = wide ? [50, 176, 351, 526] : [32, 102, 193, 298],
      /* 極板の中央から穴までと、粒の通らない極板の間の半分 */
      pad = wide ? 62 : 46,
      gap = GAP / 2,
      m = (T + B) / 2,
      H = wide ? 32 : 36,
      e = H + TAIL,
      /* スイッチの軸から受けまで */
      R = 34;
    b.wire('vcc', `M${L} ${m + e}V${B}H${xs - R}`)
      .wire('a', `M${xs} ${B}H${xc - pad}`)
      .wire('b', `M${xc + pad} ${B}H${xr}V${m + 28}`)
      .wire('gnd', `M${xr} ${m - 28}V${T}H${xc + 40}M${xc - 40} ${T}H${L}V${m - e}M${xs} ${T}V${B - R / KY}`);
    b.supply('unit', 'v', L, m, H, 1, cell.ac);
    b.lever('lever', xs, B, R, 'スイッチ');
    b.t('s-v', L + (wide ? 11 : 8), wide ? B - 9 : B + 20, '', 'start', 'src').hue('vcc');
    b.meter('needle', xc, T, 40);
    b.res(xr, m - 28, m + 28, 'gnd', 'b', cell.r).t('s-n', xr - 13, m + 5, ohmText(cell.r), 'end');
    b.plates(xc, B, pad, 30 * cell.area, 8 * cell.gap, 'a', 'b');
    b.jn([xs, T]);
    b.t('s-n', xs - 13, B - 40, '放電', 'end').t(
      's-n',
      xs - R - (wide ? 12 : 6),
      wide ? B + 20 : B - 13,
      cell.ac ? '電源' : '充電',
      wide ? 'middle' : 'end',
    );
    const u = Number((cell.c * 1e6).toPrecision(3));
    b.read(xc + (wide ? 64 : -56), B - (wide ? 48 : 62), capText(u), 'volt');
    b.read(xc + (wide ? 74 : 56), T + 24, '電流', 'amp').tint(AMP);
    b.flow([
      br('src', [
        [xs, T],
        [L, T],
        [L, B],
        [xs, B],
      ]),
      br('dis', [
        [xs, T],
        [xs, B],
      ]),
      br(
        'cap',
        [
          [xs, B],
          [xc - gap, B],
        ],
        [
          [xc + gap, B],
          [xr, B],
          [xr, T],
          [xs, T],
        ],
      ),
    ]);
    this.at = [xc, B];
    this.top = top;
    this.h = top + low;
    this.frame = f;
    this.built = {
      kit: b,
      vmax: 10,
      volts: () => {
        const { pos, supply, v, i, r } = cell;
        return {
          vcc: supply,
          a: pos === 'ch' ? supply : pos === 'dis' ? 0 : v,
          b: i * r,
          gnd: 0,
        };
      },
      moved: () => {
        const { pos, moved } = cell;
        return {
          src: pos === 'ch' ? moved : null,
          dis: pos === 'dis' ? moved : null,
          cap: pos === 'off' ? null : moved,
        };
      },
      texts: () => ({ src: voltText(cell.supply), volt: voltText(cell.v), amp: ampText(cell.i) }),
    };
    if (this.zoom?.w !== w) this.zoom = new Gap(w, low, wide ? 8 : 6.6);
    this.zoom.shape(cell.area, cell.gap);
    this.w = w;
  }
  step(dt: number): void {
    const { cell, hist } = this,
      moving = cell.moving;
    cell.step(dt);
    if (moving) {
      /* 動いている間は時定数が変わるので、点を出さない */
      this.from = null;
      if (!cell.moving) this.mark();
      this.place(this.w);
      this.onMove();
    }
    hist.v.push([cell.t, cell.v]);
    hist.e.push([cell.t, cell.supply]);
    hist.i.push([cell.t, cell.i * 1000]);
    for (const h of Object.values(hist)) while (h[0][0] < cell.t - SPAN - 0.3) h.shift();
    this.zoom?.step(dt);
  }
  pose(dt: number): void {
    const { turn, cell } = this;
    turn.lever = chase(turn.lever, ANGLE[cell.pos], dt, 18);
    turn.needle = chase(turn.needle, Math.max(-1.06, Math.min(1.06, cell.i / this.full)) * SWING, dt, 22);
  }
  over(g: G, view: View, w: number): void {
    const { top, cell } = this,
      [x, y] = pxOf(view, w, [...this.at, 26]),
      r = (30 * w * view.k) / (2 * view.f.hw),
      fade = g.createLinearGradient(0, y, 0, top);
    g.save();
    g.beginPath();
    g.rect(0, 0, w, top);
    g.clip();
    /* 極板を囲む円から、拡大図の両端へ */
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
    this.zoom?.draw(g, top, (cell.q / FULL) * MOST, cell.v / 10, cell.i);
    g.fillStyle = C.guide;
    g.fillRect(0, top - 1, w, 2);
  }
  charts(): readonly Chart[] {
    const { from, hist, cell } = this,
      { tau: T, ac, t: now } = cell,
      common = { now, span: SPAN, tick: 1, tickText: '1 秒' },
      mA = this.full * 1050,
      /* 切り離して極板を離すと、電源の電圧を超える */
      most = hist.v.reduce((m, p) => Math.max(m, Math.abs(p[1]) * 1.1), 11);
    return [
      {
        ...common,
        title: 'コンデンサの電圧',
        /* 直流に替えた後も、交流の波形が残る間は負の側を出す */
        range: ac || hist.v.some((p) => p[1] < -0.1) || hist.e.some((p) => p[1] < 0) ? [-most, most] : [0, most],
        unit: 'V',
        traces: [
          { name: '電源', color: '--ink-3', hist: hist.e },
          { name: 'コンデンサ', color: '--ch1', hist: hist.v },
        ],
        dot: ac ? undefined : '時定数: 変化量の 63 % に達する時間',
        mark:
          from && now > from.t + T
            ? {
                t: from.t + T,
                v: from.to + (from.v - from.to) * Math.exp(-1),
                s: `時定数 ${T.toFixed(T < 10 ? 2 : 1)} 秒`,
              }
            : null,
      },
      {
        ...common,
        title: '電流',
        range: [-mA, mA],
        unit: 'mA',
        traces: [{ name: '電流', color: '--ch1', hist: hist.i }],
      },
    ];
  }
}
