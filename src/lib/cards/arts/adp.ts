import { mod, P, r1, TAU } from '../draw';

/**
 * ADPCM の図柄の波と段階。小さい音が急に大きくなる波を小さな ADPCM で追う。
 * 16 段階は線が重なるので 5 段に割り切り、間隔は表の代わりに 2 倍と 0.88 倍で変える
 */
const ADP = (() => {
  const LEN = 72,
    FROM = 19,
    COLS = 19,
    x = Array.from(
      { length: LEN },
      (_, n) => (n < 24 ? 0.1 : 0.95 * Math.exp(-(n - 24) / 40)) * Math.sin((TAU * n) / 12),
    ),
    p = new Array<number>(LEN),
    y = new Array<number>(LEN),
    g = new Array<number>(LEN);
  let last = 0,
    gap = 0.03;
  /* 間隔が落ち着くまで 3 周流す */
  for (let pass = 0; pass < 3; pass++)
    for (let n = 0; n < LEN; n++) {
      const q = Math.max(-2, Math.min(2, Math.round((x[n] - last) / gap)));
      p[n] = last;
      g[n] = gap;
      last += q * gap;
      y[n] = last;
      gap = Math.abs(q) === 2 ? Math.min(0.22, gap * 2) : Math.max(0.018, gap * 0.88);
    }
  const cut = (a: number[]) => a.slice(FROM, FROM + COLS);
  return { x: cut(x), p: cut(p), y: cut(y), g: cut(g) };
})();

export const loop = 26 / 8;

/*
 * ADPCM: 左から 1 標本ずつ進み、小さい音が急に大きくなると段階の束が一気に広がる。
 * 止まっているときは描き終えた絵で、動かすと 1 コマで描き直す。描き終えると 1 秒止まって次の周へ進む。
 * 周の頭の 1 コマまで描き終えた絵なので、止まる 1 秒はそのコマを含む。1 周は 26 コマ（8 コマ/秒）
 */
export function art(t: number): string {
  const y = (v: number) => r1(24 - 19 * v),
    last = ADP.x.length - 1,
    f = mod(Math.floor(t * 8), 26),
    u = f ? Math.min(last, f - 1) : last;
  let wave = '',
    tick = '',
    st = '';
  for (let k = 0; k <= last; k++) {
    const x = 4 + 6 * k;
    wave += `${k ? 'L' : 'M'}${x} ${y(ADP.x[k])}`;
    if (k > u) continue;
    for (let m = -2; m <= 2; m++) tick += `M${r1(x - 2.25)} ${y(ADP.p[k] + m * ADP.g[k])}H${r1(x + 2.25)}`;
    st += k ? `H${x}V${y(ADP.y[k])}` : `M${x} ${y(ADP.y[k])}`;
  }
  return P('b t', wave) + P('c t', tick) + P('a', st);
}
