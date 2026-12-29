/** 「外観と断面」の立体図。外観から断面へ切り開き、膜の動き・音の波・部品の名前・縮尺を描く */
import { clamp } from '@lib/num/clamp';
import type { Pose } from '@lib/ui/turn';
import { type Kind, kind, type MicId } from './kinds';
import { identity, type M4, multiply, sub, type V3 } from './matrix';
import type { MicWave } from './mic-wave';
import { MAKE } from './mics';
import type { Mic, View } from './mics/kit';
import { HIST, type Item, type Painter } from './paint';
import { plate } from './shape';
import type { Pad, Stage } from './stage';

const FOV = 0.42,
  /** 音速 [mm/s] */
  C = 343000,
  /** 波を求める範囲の長さと、音源までの距離 [mm] */
  SPAN = 1400,
  FROM = 600,
  FLOOR: V3 = [0.1, 0.075, 0.057],
  WALL: V3 = [0.05, 0.057, 0.066];
const mix = (a: number, b: number, k: number): number => a + (b - a) * k,
  mix3 = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
/** 切り口の面 y = 0 で鏡に写す行列 */
export const FLIP: M4 = new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
/** 切り開くときに、手前の半分を残す幅の最大 [mm] */
const HALF: Partial<Record<MicId, number>> = { mems: 37, car: 49 };

const slab = (
  x: readonly [number, number],
  y: readonly [number, number],
  z: readonly [number, number],
  o: Omit<Item, 'shape'>,
): Item => ({
  ...o,
  shape: plate(
    [
      [x[0], y[0]],
      [x[1], y[0]],
      [x[1], y[1]],
      [x[0], y[1]],
    ],
    ...z,
  ),
});

export class MicView {
  private readonly made = new Map<MicId, Mic>();
  /** 床と壁。床の高さごとに 1 組だけ作る */
  private readonly rooms = new Map<number, readonly Item[]>();
  private readonly hist = new Float32Array(HIST * 2);
  constructor(
    private readonly stage: Stage,
    private readonly wave: MicWave,
  ) {}
  /** 形を作る。1 回だけ計算して覚えておく */
  get(id: MicId): Mic {
    let m = this.made.get(id);
    if (!m) {
      m = MAKE[id]();
      /* 手前の半分は、奥の半分を切り口の面で鏡に写した形。閉じると外観になる */
      const near = m.items
        .filter((i) => !i.flat && !i.solo)
        .map((i) => ({ ...i, at: multiply(FLIP, i.at ?? identity()), near: true }));
      m = { ...m, items: [...m.items, ...near] };
      this.made.set(id, m);
    }
    return m;
  }
  /** 外観の床と壁。切り開くか、視点が床より下へ回ると暗くなって消える */
  private around(floor: number, dim: number): Item[] {
    if (dim <= 0) return [];
    let r = this.rooms.get(floor);
    if (!r) {
      const x = [-2600, 2600] as const;
      r = [
        slab(x, [-1500, 420], [floor - 30, floor], { col: FLOOR, rough: 0.5, grain: 0.5 }),
        slab(x, [420, 440], [floor - 30, floor + 1800], { col: WALL, rough: 0.95 }),
      ];
      this.rooms.set(floor, r);
    }
    return r.map((i) => ({ ...i, col: mix3([0, 0, 0], i.col, dim) }));
  }
  /** 空気の点の範囲と間隔。スマートフォンの断面は数 mm の範囲を見るので、細かくする */
  private dots(p: Painter, fine: boolean, wide: number): void {
    if (fine) p.field(-9, 9, -6, 8, 0.13);
    else p.field(-Math.max(170, wide * 1.8), Math.max(170, wide * 1.8), -120, 120, 4.2);
  }
  /** open は 0 なら外観、1 なら断面 */
  draw(id: MicId, open: number, pose: Pose): void {
    const { stage, wave, hist } = this,
      { painter, w, h } = stage;
    if (!painter || !w) return;
    const m = this.get(id),
      k = kind(id),
      small = stage.small(),
      mini = id === 'mems',
      pad: Pad = small ? { left: 6, right: 6, top: 122, bottom: 102 } : { left: 10, right: 318, top: 100, bottom: 74 },
      e = open * open * (3 - 2 * open),
      into = (v: View): number => Math.max(v.size, (v.wide * (h - pad.top - pad.bottom)) / (w - pad.left - pad.right)),
      [a, b] = [into(m.out), into(m.cut)],
      tall = Math.exp(mix(Math.log(a), Math.log(b), e)),
      /* 拡大の途中も、断面で見る所が画面から外れないようにする */
      look = mix3(m.out.c, m.cut.c, (a - tall) / Math.max(1e-6, a - b)),
      { eye, view } = stage.camera({ look, tall: tall * 1.02, pose, fov: FOV, pad, near: 0.2, deep: 1200 }),
      /* 床から見た視点の高さの角。床と同じ高さで 0 */
      above = (eye[2] - m.floor) / Math.hypot(...sub(eye, look)),
      now = wave.air(0),
      move = (k.place ? now.p : now.s) * m.travel * (wave.live ? 0.9 : 0.8);
    for (let i = 0; i < HIST; i++) {
      const n = wave.air(((i / HIST) * SPAN - FROM) / C);
      hist[i * 2] = n.p;
      hist[i * 2 + 1] = n.s;
    }
    const ratio = stage.fit();
    this.dots(painter, mini && e > 0.6, m.cut.wide);
    painter.draw([...m.items, ...this.around(m.floor, (1 - e * 1.8) * clamp(above / 0.05, 0, 1))], {
      eye,
      view,
      back: mix3([0.03, 0.037, 0.046], [0.028, 0.034, 0.042], e),
      move,
      px: ratio * (small ? 0.85 : 1),
      shut: e > 0.995 ? 0 : (1 - e) * (HALF[id] ?? 50) + 0.02,
      heat: glowOf(k, now.p) * e,
      lit: mini && e > 0.7 ? { c: [0, 0, 0], r: 9 } : { c: m.out.c, r: Math.max(m.out.size, m.out.wide) * 0.8 },
      wave: {
        from: [-FROM, 0],
        span: SPAN,
        hist,
        pure: wave.pure && [wave.pure.phase + (wave.pure.hz * FROM) / C, wave.pure.hz / C],
        amp: mini ? 0.12 : 2.4,
        fade: Math.max(0, e * 2.5 - 1.5),
        dead: m.dead,
        tail: mini ? [3, 9] : [20, 130],
      },
    });
    this.label(m, view, move, pad, e);
  }
  /** 部品の名前と縮尺 */
  private label(m: Mic, view: M4, move: number, pad: Pad, e: number): void {
    const { stage } = this,
      { w, h, sans } = stage,
      t = stage.letters(),
      small = stage.small();
    if (!t) return;
    const { g, word } = t,
      px = (x: number, z: number, y = 0): [number, number] => stage.at(view, [x, y, z]);
    g.globalAlpha = Math.max(0, e * 4 - 3);
    if (g.globalAlpha > 0) {
      g.font = `600 12.5px ${sans}`;
      for (const { k, at, to, y: deep, move: way } of m.tags) {
        const a = px(at[0] + (way === 'x' ? move : 0), at[1] + (way === 'z' ? move : 0), deep),
          b = px(...to),
          right = b[0] > a[0],
          wide = g.measureText(k).width + 14,
          x = right ? Math.min(b[0], w - pad.right - wide) : Math.max(b[0], wide),
          y = clamp(b[1], small ? 176 : pad.top + 10, h - pad.bottom - 8);
        g.strokeStyle = 'rgb(255 255 255/.75)';
        g.fillStyle = '#fff';
        g.lineWidth = 1.1;
        g.beginPath();
        g.moveTo(...a);
        g.lineTo(x, y);
        g.stroke();
        g.beginPath();
        g.arc(...a, 2.6, 0, 7);
        g.fill();
        g.textAlign = right ? 'left' : 'right';
        word(k, x + (right ? 6 : -6), y);
      }
    }
    g.globalAlpha = 1;
    /* 縮尺 */
    const len = m.bar[e > 0.5 ? 1 : 0],
      l = Math.abs(px(0, 0)[1] - px(0, len)[1]),
      X = w - pad.right - 14,
      Y = small ? 138 : h - 14;
    g.strokeStyle = 'rgb(255 255 255/.8)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(X - l, Y - 4);
    g.lineTo(X - l, Y);
    g.lineTo(X, Y);
    g.lineTo(X, Y - 4);
    g.stroke();
    g.fillStyle = '#dfe7ee';
    g.font = `500 12px ${sans}`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillText(len >= 10 ? `${len / 10} cm` : `${len} mm`, X - l / 2, Y - 8);
  }
}
/** 電圧や電流が大きいときの、コイル・リボン・炭素の粒の明るさ */
function glowOf(k: Kind, p: number): number {
  if (k.id === 'car') return Math.max(0, p) * 0.3;
  return k.place ? 0 : Math.min(1, Math.abs(p)) * 0.4;
}
