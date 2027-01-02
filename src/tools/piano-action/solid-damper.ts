/** ダンパーの立体（build.ts）。寸法は出典がなく、特許の図から形と位置を読み取って仮に決めた（SOURCES.md） */
import { Build, pin, RG, screw } from './build';
import { curve, type P3, path, rrect } from './shape';

/* ---------- ダンパー ---------- */
export const DL = { x: -330, y: 27, tip: -221, block: -268 } as const;
export function damperLever(): Build {
  const b = new Build('dlever'),
    ex: P3 = [-92, 40, 0],
    h = 4.3;
  b.p('dlever', 'ダンパーレバー', 'maple', ex, [40, 4, h]);
  b.s.ext(path('M-3.6 0C-3.6 4.8 3.6 4.8 5 4.2L12 5L12 -6.5L4 -4C0 -4.5 -3.6 -4 -3.6 0Z'), -2.4, 2.4, 0.3);
  b.s.ext(path('M11.9 5.2L106 5.2C108 5.2 109 4 109 2.5L109 -7.4L103 -8.7L30 -8.7L11.9 -6.6Z'), -h, h, 0.45);
  b.p('dlead', 'ダンパーレバーの鉛', 'lead', [-92, 40, 26]);
  for (const x of [26, 42, 90])
    b.s.spin(
      [x, -1.6, -h - 0.1],
      [0, 0, 1],
      [
        [0, 3.6],
        [0.3, 4.1],
        [2 * h - 0.1, 4.1],
        [2 * h + 0.2, 3.6],
      ],
      22,
    );
  pin(b, 'dl-c', 'センターピン', 0, 0, 4.9, ex);
  return b;
}
export const STR = 170.44;
/** ブロック・ワイヤー・ヘッド。弦に載った位置が 0（地面の座標） */
export function damperHead(): Build {
  const b = new Build('dhead'),
    x = DL.block,
    e1: P3 = [-92, 66, 0],
    e2: P3 = [-92, 96, 0];
  b.p('dblock', 'ダンパーブロック', 'mapleY', e1, [x, 50, 6]);
  for (const q of [-1, 1])
    b.s.ext(
      path(`M${x - 4} 24C${x - 4} 18.6 ${x + 4} 18.6 ${x + 4} 24L${x + 4} 41L${x - 4} 41Z`),
      q > 0 ? 4.5 : -6.1,
      q > 0 ? 6.1 : -4.5,
      0.3,
    );
  b.s.box(x - 4.2, x + 4.2, 40, 68, -6.1, 6.1, 0.5);
  b.p('dbscrew', 'ダンパーブロックスクリュー', 'brass', [-70, 66, 0], [x + 7, 62, 1]);
  screw(b.s, [x + 4.2, 62, 0], [1, 0, 0], 1.3, 6, 2.7, 2.4);
  b.p('tab', 'ダンパータブリット', 'maple', [-66, 62, 0], [x + 9, 51, 3]);
  b.s.ext(
    path(`M${x + 3.6} 55L${x + 6} 54.6L${x + 9} 51.6L${x + 12.4} 51.4L${x + 12.4} 50.2L${x + 8} 50L${x + 3.6} 48Z`),
    -3.2,
    3.2,
    0.25,
  );
  b.m('red').ext(
    path(`M${x + 8} 50.1L${x + 12.4} 50.3L${x + 12.4} 51.4L${x + 13} 51.5L${x + 13} 49.6L${x + 8} 49.4Z`),
    -3.3,
    3.3,
    0.1,
  );
  pin(b, 'db-c', 'センターピン', x, 25, 6.1, e1);
  b.p('dwire', 'ダンパーワイヤー', 'steel', e2, [x, 110, 1]);
  const W = RG.str,
    V = Math.min(0, W);
  b.s.tube(
    [
      [x, 58, 0],
      [x, 100, 0],
      [x, 148 + V, 0],
      ...curve(
        [
          [x, 153 + V, 0],
          [x, 156 + V, 1.4],
          [x, 160 + V, 4.9],
          [x, 163 + V, 6.1],
        ],
        4,
      ),
      [x, 176 + W, 6.1],
      ...curve(
        [
          [x, 180 + W, 6.1],
          [x, 183 + W, 5.4],
          [x, 187 + W, 3.6],
        ],
        4,
      ),
    ],
    1.1,
    10,
  );
  const y = STR + 0.5 + RG.str,
    H = 4.9,
    L = 33;
  b.p('dfelt', 'ダンパーフェルト', 'dfelt', [-92, 112, 0], [x - 24, y + 5, H]);
  for (const [a, c] of [
    [x - L, x - 7.5],
    [x + 7.5, x + L],
  ])
    b.s.ext(rrect(a, y, c, y + 9.5, 1.6), -H, H, 0.5);
  b.p('dunder', 'ダンパーアンダーフェルト', 'red', [-92, 122, 0], [x - L, y + 10, H]);
  b.s.box(x - L, x + L, y + 9.5, y + 11.3, -H, H, 0.2);
  b.p('dwood', 'ダンパーウッド', 'black', [-92, 132, 0], [x - 14, y + 20, H]);
  b.s.ext(
    path(
      `M${x - L} ${y + 11.3}L${x + L} ${y + 11.3}L${x + L} ${y + 15.5}C${x + L - 2} ${y + 19} ${x + 20} ${y + 18.5} ${x + 13} ${y + 23}C${x + 8} ${y + 26.5} ${x - 8} ${y + 26.5} ${x - 13} ${y + 23}C${x - 20} ${y + 18.5} ${x - L + 2} ${y + 19} ${x - L} ${y + 15.5}Z`,
    ),
    -H,
    H,
    0.9,
  );
  return b;
}
