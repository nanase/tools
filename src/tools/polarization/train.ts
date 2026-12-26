/** 光が偏光板などを順に通るときの、区間ごとの振動。景色のない例で使う */
import { CASES, type El, type State } from './cases';
import { apply, type E, LUM, type M, polarizer, power, retarder, TN_LAYERS, twisted, WL, WT } from './jones';
import { D2R, type P3, TAU } from './vec';

/** 1 つの区間。光の進む向きと、振動の様子 */
export interface Seg {
  p: P3;
  d: P3;
  len: number;
  /** 偏光していない光の、横と縦の振れ幅 */
  un?: readonly [number, number];
  /** 色ごとの振動。入口から s だけ進んだ所の値 */
  at?: (s: number) => readonly E[];
  /** 元の光を 1 とした明るさ。板の中では null */
  pow: number | null;
  rgb: P3;
  /** 図での振れ幅の倍率 */
  k: number;
  dim?: boolean;
  /** 横と縦の振れの向き・線の色・ここまでに進んだ長さ */
  h?: P3;
  v?: P3;
  col?: P3;
  from?: number;
}
/** 光源とスクリーンの場所 */
export const X0 = -5.1;
export const X1 = 5;
export const LCD_LEN = 2.6;
/** テープ 1 枚の厚さ × 複屈折 [nm]。荷造り用の透明テープ（30 µm・0.012） */
export const TAPE_DN = 360;
/** 色ごとの波を分けて描くときの波長 [nm] */
export const RGB3 = [614, 538, 462] as const;

type Setup = Pick<State, 'id' | 'ang' | 'lift' | 'layers' | 'eye'>;
/** i 番目の物の軸の向き [rad] */
export function axisOf(s: Setup, i: number): number {
  const c = CASES[s.id];
  const { a } = c.els[i];
  if (!c.turn.includes(i)) return a * D2R;
  if (s.id !== 'glass') return s.ang * D2R;
  /* 左目用のレンズは、1/4 波長板の軸だけが 90° 違う */
  return (a + s.ang + (c.els[i].k === 'qwp' && s.eye < 0 ? 90 : 0)) * D2R;
}
export const lenOf = (e: El, layers: number): number =>
  ({ pol: 0, qwp: 0.42, tape: 0.1 + 0.05 * layers, lcd: LCD_LEN })[e.k];
/** 波長板とテープの行列。f は通り抜けた割合。偏光板は f によらない */
function plate(s: Setup, i: number, nm: number, f = 1): M {
  const { k } = CASES[s.id].els[i];
  const a = axisOf(s, i);
  if (k === 'pol') return polarizer(a);
  if (k === 'qwp') return retarder(a, (Math.PI / 2) * f);
  return retarder(a, (TAU * TAPE_DN * s.layers * f) / nm);
}
/** 物を通る途中の振動。0 が入口、最後が出口 */
function trace(s: Setup, i: number, nm: number, e: E): readonly E[] {
  if (CASES[s.id].els[i].k !== 'lcd') return [e, apply(plate(s, i, nm), e)];
  const out: E[] = [e];
  for (const m of twisted(s.lift, nm)) out.push(apply(m, out[out.length - 1]));
  return out;
}

export function solve(s: Setup): Seg[] {
  const out: Seg[] = [];
  const cols: readonly number[] = s.id === 'tape' ? RGB3 : [550];
  let x = X0;
  /** 図に描く波と、明るさを求める波長ごとの波。初めは偏光していない */
  let es: readonly E[] | null = null;
  let all: readonly E[] | null = null;
  const free = (to: number): void => {
    const pw = all?.map(power) ?? WL.map(() => 1);
    /* どの色も同じ振動なら 1 本で描く */
    const now = es?.every((e) => e === es?.[0]) ? [es[0]] : es;
    out.push({
      p: [x, 0, 0],
      d: [1, 0, 0],
      len: to - x,
      ...(now ? { at: () => now } : { un: [1, 1] }),
      pow: pw.reduce((a, p, i) => a + p * LUM[i], 0),
      rgb: [0, 1, 2].map((k) => pw.reduce((a, p, i) => a + p * WT[i][k], 0)) as unknown as P3,
      k: 0.78,
    });
    x = to;
  };
  for (const [i, el] of CASES[s.id].els.entries()) {
    free(el.x);
    if (!es || !all) {
      /* 1 枚目は必ず偏光板で、明るさは半分になる */
      const a = axisOf(s, i);
      const v: E = [Math.cos(a) * Math.SQRT1_2, 0, Math.sin(a) * Math.SQRT1_2, 0];
      es = cols.map(() => v);
      all = WL.map(() => v);
      continue;
    }
    const before: readonly E[] = es;
    const ways = before.map((e, j) => trace(s, i, cols[j], e));
    const len = lenOf(el, s.layers);
    if (len) {
      const at =
        el.k === 'lcd'
          ? (q: number) => ways.map((w) => w[Math.min(TN_LAYERS, Math.round((q / len) * TN_LAYERS))])
          : (q: number) => before.map((e, j) => apply(plate(s, i, cols[j], q / len), e));
      out.push({ p: [x, 0, 0], d: [1, 0, 0], len, at, pow: null, rgb: [0, 0, 0], k: 0.78 });
      x += len;
    }
    const same = before.every((e) => e === before[0]) && el.k === 'pol';
    const last = ways.map((w) => w[w.length - 1]);
    es = same ? last.map(() => last[0]) : last;
    all = all.map((e, j) => trace(s, i, WL[j], e)[el.k === 'lcd' ? TN_LAYERS : 1]);
  }
  free(X1);
  return out;
}
