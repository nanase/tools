/** 景色のある例の、立体図での光の道すじとラベルの場所。黄色が消したい光、緑が残る光 */
import type { SceneId, State } from './cases';
import type { E } from './jones';
import { fresnel, N_GLASS, N_WATER, pane, SKY_MAX } from './optics';
import type { Seg } from './train';
import { add, cross, D2R, type P3, SIDE, upOf } from './vec';

const ONE: P3 = [0.95, 0.76, 0.34];
const TWO: P3 = [0.5, 0.8, 0.62];
export const UP: P3 = [0, 1, 0];
export const FLOOR = -1.62;
/** 2 本の光を、図の真ん中から上と下へずらす量 */
export const DEL = 0.42;
/** 水面の高さと、水そうの中心・半分の長さ */
export const WY = -0.62;
export const TANK = { x: -1, w: 1.85 } as const;
/** 店のガラスの場所と、光が当たる角度。ガラスのブリュースター角に近い */
export const GLASS = { x: -1.55, a: 56.7 * D2R } as const;
/** 液晶の画面・空気の分子の場所 */
export const FAR_X = { screen: -2.1, sky: -2 } as const;

type Setup = Pick<State, 'ang' | 'pitch' | 'pass'>;

/** 偏光板の場所・光の向き・カメラまでの長さ */
export function plateAt(id: SceneId, pitch: number): { c: P3; d: P3; q: number } {
  if (id !== 'pond') return { c: [0.45, 0, 0], d: [1, 0, 0], q: 1.75 };
  const p = pitch * D2R;
  const d: P3 = [Math.cos(p), Math.sin(p), 0];
  return { c: add([-0.95, WY, 0], d, 2.35), d, q: 1.7 };
}
/** 2 つの向きの割合を、大きい方が 1 の振れ幅に直す */
const amps = (a: number, b: number): [number, number] => {
  const m = Math.max(a, b);
  return [Math.sqrt(a / m), Math.sqrt(b / m)];
};

/** 光の区間。それぞれの光で、偏光板を通った後の 1 本（after）を分けて返す */
export interface Beams {
  /** 光源から面まで・面から偏光板まで */
  one: Seg[];
  two: Seg[];
  after: [Seg, Seg];
}
export function beams(id: SceneId, s: Setup): Beams {
  const { c, d, q } = plateAt(id, s.pitch);
  const v = upOf(d);
  const a = s.ang * D2R;
  const line = (o: Partial<Seg> & Pick<Seg, 'p' | 'd' | 'len'>): Seg => ({
    pow: null,
    rgb: [0, 0, 0],
    k: 0.38,
    h: SIDE,
    v: upOf(o.d),
    ...o,
  });
  /** 面から偏光板まで。from はそこまでに進んだ長さ */
  const to = (p: P3, end: P3, wave: Pick<Seg, 'un' | 'at'>, col: P3, from: number): Seg =>
    line({ p, d, len: Math.hypot(...add(end, p, -1)), ...wave, col, from });
  const through = (g: Seg, pass: number | null): Seg => {
    const r = Math.sqrt(pass ?? 0.5);
    const e: E = [Math.cos(a) * r, 0, Math.sin(a) * r, 0];
    return line({ p: add(g.p, d, g.len), d, len: q - 0.1, at: () => [e], col: g.col, from: (g.from ?? 0) + g.len });
  };
  const wrap = (one: Seg[], two: Seg[]): Beams => ({
    one,
    two,
    after: [through(one[one.length - 1], s.pass[0]), through(two[two.length - 1], s.pass[1])],
  });
  const up = add(c, v, DEL);
  const lo = add(c, v, -DEL);
  const soft = { un: [1, 1], dim: true, from: 0 } as const;

  if (id === 'pond') {
    const { rs, rp } = fresnel(d[1], N_WATER);
    const surface = (e: P3): P3 => add(e, d, -(e[1] - WY) / d[1]);
    const p1 = surface(up);
    const p2 = surface(lo);
    const down: P3 = [d[0], -d[1], 0];
    const sin = d[0] / N_WATER;
    const rise: P3 = [sin, Math.sqrt(1 - sin * sin), 0];
    const len = 0.62 / rise[1];
    return wrap(
      [
        line({ p: add(p1, down, -2.1), d: down, len: 2.1, col: ONE, ...soft }),
        to(p1, up, { un: amps(rs, rp) }, ONE, 2.1),
      ],
      [
        line({ p: add(p2, rise, -len), d: rise, len, col: TWO, ...soft }),
        to(p2, lo, { un: amps(1 - rs, 1 - rp) }, TWO, len),
      ],
    );
  }
  if (id === 'shop') {
    /* ガラスは縦に立つので、面に平行な振動が縦、直角な振動が横になる */
    const { rs, rp } = fresnel(Math.cos(GLASS.a), N_GLASS);
    const [S, Q] = [pane(rs), pane(rp)];
    const d0: P3 = [-Math.cos(2 * GLASS.a), 0, -Math.sin(2 * GLASS.a)];
    const g: P3 = [GLASS.x, DEL, 0];
    return wrap(
      [
        line({ p: add(g, d0, -2.2), d: d0, len: 2.2, v: UP, h: cross(UP, d0), col: ONE, ...soft }),
        to(g, up, { un: amps(Q, S) }, ONE, 2.2),
      ],
      [
        line({ p: [GLASS.x - 1.45, -DEL, 0], d, len: 1.45, col: TWO, ...soft }),
        to([GLASS.x, -DEL, 0], lo, { un: amps(1 - Q, 1 - S) }, TWO, 1.45),
      ],
    );
  }
  if (id === 'sky') {
    const o: P3 = [FAR_X.sky, DEL, 0];
    return wrap(
      [
        line({ p: add(o, UP, 1.35), d: [0, -1, 0], len: 1.35, v: [1, 0, 0], col: ONE, ...soft }),
        to(o, up, { un: amps(1 + SKY_MAX, 1 - SKY_MAX) }, ONE, 1.35),
      ],
      [to([-2.45, -DEL, 0], lo, { un: [1, 1] }, TWO, 0)],
    );
  }
  const { screen: x } = FAR_X;
  return wrap(
    [
      line({ p: [x - 0.75, DEL, 0], d, len: 0.75, col: ONE, ...soft }),
      to([x, DEL, 0], up, { at: () => [[Math.SQRT1_2, 0, Math.SQRT1_2, 0]] }, ONE, 0.75),
    ],
    [to([-1.75, -DEL, 0], lo, { un: [1, 1] }, TWO, 0)],
  );
}

export interface Label {
  p: P3;
  text: string;
  tone: 'one' | 'two' | 'obj';
  /** 振動のマークを付ける光 */
  seg?: Seg;
}
/** 光と物の名前を置く場所。two が空なら、残る光が円の中にない */
export function labels(id: SceneId, b: Beams, pitch: number, one: string, two: string, small: boolean): Label[] {
  const { c, d, q } = plateAt(id, pitch);
  const v = upOf(d);
  const at = (s: Seg, f: number, o: number): P3 => add(add(s.p, s.d, s.len * f), v, o);
  const lit = b.one[0].p;
  const things: Record<SceneId, Label[]> = {
    pond: [{ text: '空の光', p: add(lit, UP, 0.62), tone: 'obj' }],
    shop: [{ text: '通りの光', p: add(lit, UP, -0.72), tone: 'obj' }],
    sky: [{ text: '太陽の光', p: add(lit, [0.75, 0.5, 0]), tone: 'obj' }],
    screen: [],
  };
  /* 狭い幅では、光の名前と重なるので省く */
  if (!small) {
    things.sky.push({ text: '空気の分子', p: [FAR_X.sky, 1.12, 0.4], tone: 'obj' });
    things.screen.push({ text: '画面の偏光板', p: [FAR_X.screen, 1.38, 0.6], tone: 'obj' });
  }
  const f = id === 'pond' ? 0.5 : id === 'shop' || small ? 0.4 : 0.52;
  const s1 = b.one[b.one.length - 1];
  const s2 = b.two[b.two.length - 1];
  return [
    { p: at(s1, f, small && id === 'shop' ? 0.95 : 0.72), text: one, tone: 'one', seg: s1 },
    ...(two ? [{ p: at(s2, f, -0.72), text: two, tone: 'two', seg: s2 } as const] : []),
    ...things[id],
    { p: add(add(c, d, q + 0.86), v, 1.08), text: 'カメラ', tone: 'obj' },
  ];
}
/** 店のガラスの面の向きと、面に沿う横の向き */
export const glassAxes = (): { n: P3; t: P3 } => ({
  n: [Math.cos(GLASS.a), 0, Math.sin(GLASS.a)],
  t: [-Math.sin(GLASS.a), 0, Math.cos(GLASS.a)],
});
