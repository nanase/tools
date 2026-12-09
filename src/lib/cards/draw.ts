/**
 * カードの図柄を描く共有の部品。2 つ以上の図柄が使う定数と補助関数を置く。図柄の索引は data/card-art.ts にある。
 * 図柄は ToolCard の svg の中身で、viewBox は 0 0 120 48。
 * 図柄は時刻 t [s] の関数で、t = 0 が止まっているときの絵である。ビルド時に t = 0 を HTML に出し、
 * マウスを乗せている間だけブラウザで t を進めて描き直す（scripts/card-motion.ts）。
 * 線の class は site.css の .ic にある: a = ch1、b = ch2、c = 画面の線、d = 破線、t = 細線、g = 残像、
 * w = 黒鍵の太線、fa・fb・fc = 塗り、fr = 赤黒木の赤の塗り、pl・pd・il・ih = SVG テーマの図柄の明るい地と暗い地とその線、
 * sn・sr・ml・md・mn・sk = 同じく太陽・光・昼の山・夜の山・月・星
 */

export type Art = (t: number) => string;

/** 図柄のファイル（lib/cards/arts/<キー>.ts と tools/<id>/card-<キー>.ts）が export するもの */
export interface ArtModule {
  art: Art;
  /**
   * 図柄の 1 周 [s]。t > 0 で、t と t + 1 周は同じ絵になる。離したときは 1 周で割った余りから戻す（scripts/card-motion.ts）。
   * JJY とノイズは 1 周が長いので短く区切る（arts/jjy.ts・arts/nz.ts）
   */
  loop: number;
}

export const TAU = 2 * Math.PI;

export const r1 = (v: number): number => Math.round(v * 10) / 10;

export const mod = (a: number, n: number): number => ((a % n) + n) % n;

export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

export const pl = (pts: [number, number][]): string => `M${pts.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}`;

/** y = g(x) を x0〜x1 の n 区間で折れ線にする */
export const fx = (g: (x: number) => number, x0: number, x1: number, n: number): string => {
  const a: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    a.push([x, g(x)]);
  }
  return pl(a);
};

export const P = (c: string, d: string, ex = ''): string => `<path class="${c}" d="${d}"${ex}/>`;

/** 整数ごとに決まる 0〜1 の擬似乱数（ノイズの図柄を毎回同じ形にする） */
export const hn = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** 変速機の図柄の歯車の輪郭（台形の歯）。中心 (cx, cy)・ピッチ円の半径 r・歯数 z・回転角 ph */
export function gbGear(cx: number, cy: number, r: number, z: number, ph: number): string {
  const m = (2 * r) / z,
    ra = r + m * 0.9,
    rr = r - m,
    pa = TAU / z;
  const pts: [number, number][] = [];
  for (let k = 0; k < z; k++)
    for (const [rad, u] of [
      [rr, -0.5],
      [rr, -0.27],
      [ra, -0.14],
      [ra, 0.14],
      [rr, 0.27],
    ] as const)
      pts.push([cx + rad * Math.cos(ph + (k + u) * pa), cy + rad * Math.sin(ph + (k + u) * pa)]);
  return `${pl(pts)}Z`;
}

export const gbDot = (c: string, x: number, y: number, r: number): string =>
  `<circle class="${c}" cx="${r1(x)}" cy="${r1(y)}" r="${r}"/>`;
