/**
 * カードの図柄を描く共有の部品。2 つ以上の図柄が使う定数と補助関数を置く。図柄の索引は data/card-art.ts にある。
 * 図柄は ToolCard の svg の中身で、viewBox は 0 0 120 48。
 * 図柄は時刻 t [s] の関数で、t = 0 が止まっているときの絵である。ビルド時に t = 0 を HTML に出し、
 * マウスを乗せている間だけブラウザで t を進めて描き直す（scripts/card-motion.ts）。
 * 線と塗りの class は site.css の .ic にある
 * - 線: a = ch1、b = ch2、c = 画面の線、s0〜s5 = 虹の 6 色、kr = 橙。足す t = 細線、w = 太線、d = 破線、g = 残像
 * - 塗り: fa・fb・fc = 線の a・b・c と同じ色、fr = 赤、ka = 橙、hd = 地の色、fs = 地の色と c の線、w0〜w4 = 紙の色（橙〜白〜青）
 * - hl = 地の色の太い線（縁取り）
 * - テーマによらない色: pl = 明るい面、pd = 暗い面、ih = 暗い面の線、sn・sr = 太陽の塗りと線、mn = 月、sk = 暗い面の文字
 */

export type Art = (t: number) => string;

/** 図柄のファイル（lib/cards/arts/<キー>.ts。ツールの本体を使うなら tools/<id>/card-<キー>.ts）が export するもの */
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

export const gbDot = (c: string, x: number, y: number, r: number): string =>
  `<circle class="${c}" cx="${r1(x)}" cy="${r1(y)}" r="${r}"/>`;

/** 線分 [x1, y1, x2, y2] の並びを、塗りの上に地の色で抜く文字にする */
export const cut = (L: number[][], ox = 0, oy = 0): string =>
  P(
    'hd',
    L.map(([x, y, X, Y]) => {
      const l = Math.hypot(X - x, Y - y) / 0.85,
        a = (X - x) / l,
        b = (Y - y) / l;
      return `${pl([
        [ox + x - a + b, oy + y - b - a],
        [ox + X + a + b, oy + Y + b - a],
        [ox + X + a - b, oy + Y + b + a],
        [ox + x - a - b, oy + y - b + a],
      ])}Z`;
    }).join(''),
  );

/** 0〜1 をなめらかに進める緩急。範囲の外は 0 と 1 にそろえる */
export const ease = (v: number): number => {
  const c = Math.max(0, Math.min(1, v));
  return c * c * (3 - 2 * c);
};
