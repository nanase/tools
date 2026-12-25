/** 部屋の形と、受光部に届く光の強さ。光をさえぎる家具は箱で表す。見える形（furniture.ts）と大きさをそろえる */
import { clamp } from '@lib/num/clamp';
import { add, dot, mul, type P3, side, sub, unit } from './vec';

/** 部屋の広さ */
export const ROOM: P3 = [5.6, 2.5, 5.4];
/** テレビの画面の中央 */
export const TV: P3 = [3.55, 1.02, 0.3];
/** 受光部 */
export const EYE: P3 = [3.55, 0.605, 0.352];
/** リモコンを置く台の高さ */
export const TOP = 0.5;
/** 見やすさのために、リモコンを実物の何倍で描くか */
export const SCALE = 1.55;
/** リモコンの長さの半分 */
const HALF = 0.095 * SCALE;

export interface Pose {
  x: number;
  z: number;
  /** 向き。0 で奥の壁を向く */
  yaw: number;
}
/** リモコンの向きと、先の光の出る所 */
export const aim = (p: Pose): P3 => [Math.sin(p.yaw), 0, -Math.cos(p.yaw)];
export const tip = (p: Pose): P3 => add([p.x, TOP + 0.032, p.z], aim(p), HALF);

/** 光をさえぎる箱。c は中央、h は半分の大きさ */
export interface Solid {
  c: P3;
  h: P3;
  yaw?: number;
}
/** 段ボール箱の半分の大きさと向き */
export const BOX = { h: [0.3, 0.36, 0.2] as P3, yaw: 0.35 } as const;
const FIXED: readonly Solid[] = [
  /* テレビ台・テレビ */
  { c: [3.55, 0.27, 0.3], h: [1.12, 0.2, 0.22] },
  { c: [3.55, 0.035, 0.3], h: [1, 0.035, 0.16] },
  { c: TV, h: [0.74, 0.425, 0.022] },
  /* 本棚 */
  { c: [0.42, 0.9, 0.24], h: [0.4, 0.9, 0.2] },
  /* ソファ */
  { c: [0.55, 0.22, 2.1], h: [0.42, 0.2, 0.85] },
  { c: [0.18, 0.52, 2.1], h: [0.12, 0.32, 0.85] },
  { c: [0.6, 0.5, 1.27], h: [0.45, 0.1, 0.1] },
  { c: [0.6, 0.5, 2.93], h: [0.45, 0.1, 0.1] },
];
/** box は段ボール箱の中央 */
export const solids = (box: P3 | null): Solid[] => (box ? [...FIXED, { c: box, ...BOX }] : [...FIXED]);

export interface Hit {
  /** 当たるまでの距離と、当たった面の向き */
  t: number;
  n: P3;
}
const axis = (i: number, s: number): P3 => [i === 0 ? s : 0, i === 1 ? s : 0, i === 2 ? s : 0];
/** 点 o から向き d へ進み、初めに当たる面。部屋の壁にはいつも当たる */
export function cast(list: readonly Solid[], o: P3, d: P3): Hit {
  let t = 1e9;
  let n: P3 = [0, 1, 0];
  for (let i = 0; i < 3; i++) {
    if (!d[i]) continue;
    const q = ((d[i] > 0 ? ROOM[i] : 0) - o[i]) / d[i];
    if (q < t) {
      t = q;
      n = axis(i, -Math.sign(d[i]));
    }
  }
  for (const { c, h, yaw = 0 } of list) {
    const [k, s] = [Math.cos(yaw), Math.sin(yaw)];
    const turn = (v: P3): P3 => [v[0] * k + v[2] * s, v[1], v[2] * k - v[0] * s];
    const lo = turn(sub(o, c));
    const ld = turn(d);
    let near = -1e9;
    let far = 1e9;
    let ax = 0;
    for (let i = 0; i < 3; i++) {
      const v = 1 / (ld[i] || 1e-9);
      const g = Math.sign(v) * h[i];
      const u = (-lo[i] - g) * v;
      if (u > near) {
        near = u;
        ax = i;
      }
      far = Math.min(far, (-lo[i] + g) * v);
    }
    if (near > 1e-4 && near < far && near < t) {
      t = near;
      const m = axis(ax, -Math.sign(ld[ax]));
      n = [m[0] * k - m[2] * s, m[1], m[0] * s + m[2] * k];
    }
  }
  return { t, n };
}

/** 光の広がり cos^m。赤外線 LED（TSAL6200）は正面から 17° で半分になる */
export const LOBE = Math.log(0.5) / Math.log(Math.cos((17 * Math.PI) / 180));
/** 正面の強さ [mW/sr]。TSAL6200 に約 180 mA を流したときの目安 */
export const IE = 130;
export const lobe = (c: number): number => (c > 0 ? c ** LOBE + 0.002 : 0);
/** 受光部の向きの感度。届く距離が 45° で半分になる */
const face = (c: number): number => (c > 0 ? c ** 4 : 0);
/** 壁や家具の照り返しの割合（目安） */
const WALL = 0.7;

export interface Reach {
  /** 受光部で感じる強さ [mW/m²] と、そのうち直接届いた分 */
  e: number;
  direct: number;
  /** 受光部までの道のり [m] */
  len: number;
  /** 光の軸が初めに当たる所と、その面の向き・そこまでの距離 */
  spot: P3;
  spotN: P3;
  spotD: number;
  /** 光の軸が段ボール箱に当たる */
  boxed: boolean;
  /**
   * まっすぐ届く光と、初めに当たった面から届く光の、図での明るさ（0〜1）。0 なら届かない。
   * どちらかを選ばずに両方を出し、向きを変えたときに線が急に現れたり消えたりしないようにする
   */
  straight: number;
  via: number;
}
/** 0 から to までの間で、0 から 1 へなめらかに変わる */
const rise = (v: number, to: number): number => {
  const t = clamp(v / to, 0, 1);
  return t * t * (3 - 2 * t);
};

/** 初めに当たった面で散った光が、受光部に届く強さと、道のりの平均。広がりの中を細かい向きに分けて足す */
function scattered(list: readonly Solid[], o: P3, a: P3, ie: number): { e: number; len: number } {
  const u = side(a);
  const up: P3 = [0, 1, 0];
  const [NT, NP, MAX] = [9, 14, (56 * Math.PI) / 180];
  let e = 0;
  let len = 0;
  for (let i = 0; i < NT; i++)
    for (let j = 0; j < NP; j++) {
      const th = ((i + 0.5) / NT) * MAX;
      const ph = ((j + 0.5 * (i % 2)) / NP) * 2 * Math.PI;
      const st = Math.sin(th);
      const d = add(add(mul(a, Math.cos(th)), u, st * Math.cos(ph)), up, st * Math.sin(ph));
      const flux = ie * lobe(Math.cos(th)) * st * (MAX / NT) * ((2 * Math.PI) / NP);
      const h = cast(list, o, d);
      const q = add(add(o, d, h.t), h.n, 0.01);
      const r = sub(EYE, q);
      const L = Math.hypot(...r);
      const k = unit(r);
      const cs = dot(k, h.n);
      if (cs <= 0 || k[2] >= 0 || cast(list, q, k).t < L - 0.02) continue;
      const g = ((flux * WALL * cs) / (Math.PI * L * L)) * face(-k[2]);
      e += g;
      len += g * (h.t + L);
    }
  return { e, len: e ? len / e : 0 };
}

/** 面の端を調べる向きの、片側の数 */
const EDGE = 16;
/** 向き d を、上から見て a [rad] だけ回す */
const turn = (d: P3, a: number): P3 => {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return [d[0] * c - d[2] * s, d[1], d[2] * c + d[0] * s];
};

/** リモコン p から正面の強さ ie で出した光が、受光部にどう届くか */
export function reach(box: P3 | null, p: Pose, ie: number): Reach {
  const list = solids(box);
  const o = tip(p);
  const a = aim(p);
  const v = sub(EYE, o);
  const dist = Math.hypot(...v);
  const u = unit(v);
  const open = cast(list, o, u).t > dist - 0.02;
  const direct = open ? ((ie * lobe(dot(u, a))) / dist ** 2) * face(-u[2]) : 0;
  const s = scattered(list, o, a, ie);
  /* 2 回目からの照り返しは、部屋の面の全体に同じ強さで広がるとみなす。受光部のすぐ前に箱があれば届かない */
  const area = 2 * (ROOM[0] * ROOM[1] + ROOM[1] * ROOM[2] + ROOM[0] * ROOM[2]);
  const flux = (ie * 2 * Math.PI) / (LOBE + 1);
  const covered = !!box && Math.hypot(box[0] - EYE[0], box[2] - EYE[2]) <= 0.8;
  const around = s.e + (covered ? 0 : (0.2 * flux) / area);

  /* 受光部はリモコンの先より少し高い。テレビに向けたときだけ、軸の高さを受光部に合わせる */
  const facing = Math.max(0, dot(u, a)) ** LOBE;
  const axis = unit(add(a, [0, 1, 0], (v[1] / Math.hypot(v[0], v[2])) * facing));
  /** 向き d の光が初めに当たる所と、そこから受光部が見えるか */
  const land = (d: P3): { hit: Hit; spot: P3; bl: number; bn: P3; clear: boolean } => {
    const hit = cast(list, o, d);
    const spot = add(o, d, hit.t);
    const back = sub(EYE, spot);
    const bl = Math.hypot(...back);
    const bn = unit(back);
    const clear = dot(bn, hit.n) > 0 && bn[2] < 0 && cast(list, add(spot, hit.n, 0.01), bn).t > bl - 0.03;
    return { hit, spot, bl, bn, clear };
  };
  const { hit, spot, bl, bn, clear } = land(axis);
  const e = direct + around;
  /* 面や受光部をかすめる向きでは薄くし、受光部に届く光のうちの割合に合わせる */
  const graze = rise(dot(bn, hit.n), 0.3) * rise(-bn[2], 0.6);
  /* 受光部の見える面の端に近いほど薄くする。端では、左右に少し振った向きの半分だけから見える */
  let seen = 0;
  for (let i = -EDGE; clear && i <= EDGE; i++) seen += Number(land(turn(axis, i * 0.006)).clear);
  const edge = Math.max(0, (2 * seen) / (2 * EDGE + 1) - 1);
  return {
    e,
    direct,
    len: direct > around ? dist : clear ? hit.t + bl : s.len || dist,
    spot,
    spotN: hit.n,
    spotD: hit.t,
    boxed: !!box && cast(solids(null), o, axis).t > hit.t + 0.01,
    straight: open ? (facing * face(-u[2])) ** 0.36 : 0,
    via: clear ? Math.min(1, 0.25 + around / 0.4) * graze * edge * Math.sqrt(around / e) : 0,
  };
}
