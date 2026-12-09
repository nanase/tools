import { P } from '../draw';

/** 画像の拡大縮小の図柄のドット絵（屋根 a・壁 b・戸 c） */
const RZ_SPRITE = ['...aa...', '..aaaa..', '.aaaaaa.', 'aaaaaaaa', '.bbbbbb.', '.bbccbb.', '.bbccbb.', '.bbccbb.'];

export const loop = 3;

/*
 * 画像の拡大縮小: 左の小さいドット絵が右で大きくなる。画素の 1 辺をコマ送りで変える
 */
export function art(t: number): string {
  const S = [2, 3, 4, 5, 4, 3],
    s = S[t ? (2 + Math.floor(t / 0.5)) % S.length : 2],
    sprite = (x0: number, y0: number, u: number): string => {
      let a = '',
        b = '',
        c = '';
      RZ_SPRITE.forEach((row, j) => {
        [...row].forEach((k, i) => {
          const d = `M${x0 + i * u} ${y0 + j * u}h${u}v${u}h-${u}Z`;
          if (k === 'a') a += d;
          else if (k === 'b') b += d;
          else if (k === 'c') c += d;
        });
      });
      const crisp = ' shape-rendering="crispEdges"';
      return P('fa', a, crisp) + P('fb', b, crisp) + P('fc', c, crisp);
    };
  return (
    sprite(8, 16, 2) +
    P('c t', 'M4 12H28V36H4Z') +
    P('c', 'M36 24H46M42 20L46 24L42 28') +
    sprite(84 - s * 4, 44 - s * 8, s) +
    P('c t', 'M56 44H114')
  );
}
