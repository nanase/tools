/** 織物と編み物のサンプル画像。どれも同じ模様の繰り返しで、8 色まで */
import { parseRgb } from '@lib/gfx/color';

function paint(w: number, h: number, colors: readonly string[], at: (x: number, y: number) => number) {
  const C = colors.map((h) => parseRgb(`#${h}`)),
    d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([...C[at(x, y)], 255], (y * w + x) * 4);
  return d;
}

/** 綾織りのタータン。縦糸と横糸が 2 本ずつ交わり、どちらの糸が上かで色が決まる */
export function tartan(w: number, h: number): Uint8ClampedArray {
  /* 糸の色の並び（1 周 48 本）。真ん中で折り返す */
  const half = '000000001111111111112233'.split('').map(Number),
    sett = [...half, ...[...half].reverse()];
  return paint(w, h, ['a8242c', '1d3557', 'f0b93a', 'f4efe2'], (x, y) =>
    (x + y) % 4 < 2 ? sett[x % 48] : sett[(y + 8) % 48],
  );
}

/** メリヤス編みの横縞。1 目は 8×6 画素で、V の字の左右の足に明るい面と陰がある */
export function knit(w: number, h: number): Uint8ClampedArray {
  /* 段ごとの糸の色。2 色の段は 1 目おきに替える */
  const ROW = [[1], [1], [1, 2], [2], [2, 3], [3], [3], [2, 3], [2], [1, 2]];
  return paint(w, h, ['2b2f45', 'd4483c', '992b34', 'f8edd8', 'd3bd98', '3f9a9c', '286a70'], (x, y) => {
    const X = x % 8,
      /* 目の外側から内側へ 0〜3 */
      u = X < 4 ? X : 7 - X,
      yy = y - u + 6,
      s = yy % 6;
    /* 目と目のすき間 */
    if (s === 0 || (u === 0 && s <= 2)) return 0;
    const r = ROW[Math.floor(yy / 6) % ROW.length],
      c = r[Math.floor(x / 8) % r.length] * 2 - 1;
    return s === 5 || X === 4 || (X > 4 && s === 4) ? c + 1 : c;
  });
}
