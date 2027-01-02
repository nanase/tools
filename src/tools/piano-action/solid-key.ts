/** 鍵とバックチェックの立体（build.ts）。鍵は音の名前ごとに形が違う */
import { Build, face, RG, top } from './build';
import { CHECK_HEAD } from './parts';
import { clip, curve, type P2, type P3, path } from './shape';

const PITCH = 164.5 / 12,
  WW = 23.5;
export const BLACK = [1, 3, 6, 8, 10];
const WHITE_IX = [0, -1, 1, -1, 2, 3, -1, 4, -1, 5, -1, 6];
/** pc: 0〜11。12 は左端の A、13 は右端の C。鍵の中心を z = 0 に置く。+z が低い音の側 */
export function key(v: number): Build {
  const b = new Build('key'),
    pc = v === 12 ? 9 : v === 13 ? 0 : v,
    blk = BLACK.includes(pc),
    h = 6.35;
  const wood = face('key', 0);
  const s = b.p('key', '鍵', 'spruce', [0, 0, 0], [150, 12, h]);
  s.ext(blk ? clip(wood, 1, 0, 190.5) : wood, -h, h, 0.3);
  const zc = -((pc + 0.5) * PITCH),
    zw = -((WHITE_IX[pc] + 0.5) * WW);
  let lo = zw - zc - WW / 2 + 0.5,
    hi = zw - zc + WW / 2 - 0.5;
  if (v === 12) hi = Math.max(hi, h);
  if (v === 13) {
    lo = zw - zc - WW / 2 + 0.5;
  }
  if (!blk) {
    for (const [z0, z1] of [
      [lo, -h],
      [h, hi],
    ])
      if (z1 - z0 > 0.2) s.box(192, 239.5, 0.6, 24.2, z0 - 0.01, z1 + 0.01, 0.25);
    /* 白鍵の板。上から見た形を一枚で作る */
    b.p('keytop', '白鍵の上面', 'ivory', [0, 26, 0], [215, 26, hi]);
    const lz = v === 12 ? -h : -h,
      hz = v === 12 ? h : h;
    const poly: P2[] = [
      [88, -hz],
      [192.5, -hz],
      [192.5, -hi],
      [242, -hi],
      [242, -lo],
      [192.5, -lo],
      [192.5, -lz],
      [88, -lz],
    ];
    b.s.ext(poly, 24.05, 26.4, 0.5, top);
    b.p('keyfront', '木口', 'ivory', [26, 0, 0]);
    b.s.box(239.6, 241.4, 0.4, 24.05, lo, hi, 0.25);
  } else {
    b.p('keyblack', '黒鍵', 'ebony', [0, 30, 0], [150, 36, 4]);
    /* 黒鍵: 上ほど細い */
    const A: P3[] = [
        [93, 24, 5.6],
        [190.3, 24, 5.6],
        [190.3, 24, -5.6],
        [93, 24, -5.6],
      ],
      B: P3[] = [
        [95, 38.2, 4.7],
        [186, 37.6, 4.7],
        [186, 37.6, -4.7],
        [95, 38.2, -4.7],
      ];
    const C: P3[] = [
      [95.6, 38.9, 4],
      [185, 38.3, 4],
      [185, 38.3, -4],
      [95.6, 38.9, -4],
    ];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      b.s.quad(A[i], A[j], B[j], B[i]);
      b.s.quad(B[i], B[j], C[j], C[i]);
    }
    b.s.quad(C[0], C[1], C[2], C[3]);
  }
  /* バランスの台と、ピンを通す穴の布 */
  b.p('kbutton', 'キーバランスブロック', 'maple', [0, 18, 0], [-10, 29, h]);
  b.s.ext(face('key', 2), -h + 0.2, h - 0.2, 0.4);
  b.p('kbush', 'ブッシングクロス', 'red', [0, 18, 0]);
  for (const q of [-1, 1]) b.s.box(-6, 6, 29.5, 30.75, q * 2.05 - 0.55 + (q > 0 ? 0 : 0), q * 2.05 + 0.55, 0.1);
  /* 鉛 */
  b.p('klead', 'キーウェイト（鉛）', 'lead', [0, 0, 34], [134, 12, h]);
  for (const x of blk ? [70, 104, 150] : [96, 134]) {
    b.s.spin(
      [x, 12, -h - 0.12],
      [0, 0, 1],
      [
        [0, 5.6],
        [0.3, 6.3],
        [2 * h - 0.06, 6.3],
        [2 * h + 0.24, 5.6],
      ],
      28,
    );
  }
  /* バックチェックの台・ダンパーレバーのクッション */
  b.p('kblock', 'バックチェックブロック', 'maple', [0, 0, 0]);
  b.s.ext(face('key', 6), -h + 0.2, h - 0.2, 0.35);
  b.s.ext(face('key', 3), -h + 0.1, h - 0.1, 0.3);
  b.p('kcush', 'ダンパーレバークッションフェルト', 'red', [-14, 14, 0], [-230, 20, h]);
  b.s.box(-235.2, -218.5, 16.6, 20.7, -5.2, 5.2, 0.7);
  /* キャプスタン */
  b.p('caps', 'キャプスタンスクリュー', 'brass', [0, 34, 0], [-117.7, 32, 5.5]);
  b.s.spin(
    [-117.7, 24, 0],
    [0, 1, 0],
    [
      [-14, 1.4],
      [-12, 2.4],
      [5, 2.4],
      [5, 5.4],
      [5.5, 5.9],
      [8.6, 5.9],
      [9.6, 5.6],
      [10.9, 4.1],
      [11.55, 2],
      [11.65, 0],
    ],
    28,
    false,
  );
  b.m('black');
  for (const a of [0, 1, 2, 3]) {
    const t = (a * Math.PI) / 2 + 0.5;
    b.s.spin(
      [-117.7 + 5.62 * Math.cos(t), 31, 5.62 * Math.sin(t)],
      [Math.cos(t), 0, Math.sin(t)],
      [
        [0, 1.05],
        [0.32, 1.05],
      ],
      12,
    );
  }
  return b;
}
/** バックチェック。根元は鍵に固定し、頭は整調の位置に置く */
export function check(): Build {
  const b = new Build('key');
  const X = RG.cx,
    Y = RG.cy,
    mv = (x: number, y: number, z: number): P3 => [x + X, y + Y, z];
  b.p('bcwire', 'バックチェックワイヤー', 'steel', [-36, 30, 0], [-211, 44, 1]);
  b.s.tube(
    curve([
      [-206, 20, 0],
      [-206.6 + X * 0.2, 30 + Y * 0.2, 0],
      [-209 + X * 0.5, 42 + Y * 0.5, 0],
      [-214 + X, 56 + Y, 0],
      [-220 + X, 70 + Y, 0],
    ]),
    1.35,
    10,
  );
  b.p('bcheck', 'バックチェック', 'mapleY', [-50, 62, 0], [-226 + X, 74 + Y, 5]);
  b.s.ext(path(CHECK_HEAD[1][1]), -5, 5, 0.4, mv);
  /* 前の面は、木・フェルト・革の順に重なる。革は上の端を回って後ろへ折り返す */
  const head = path(CHECK_HEAD[0][1]),
    F = (d0: number, d1: number) => clip(clip(head, 0.904, 0.427, d1), -0.904, -0.427, -d0);
  b.p('bcfelt', 'バックチェックフェルト', 'red', [-44, 62, 0]);
  b.s.ext(clip(F(-168.3, -165.2), 0, 1, 86.6), -4.9, 4.9, 0.2, mv);
  b.p('bcskin', 'バックチェックスキン', 'leather', [-36, 62, 0], [-214 + X, 76 + Y, 5]);
  b.s.ext(F(-165.4, -160), -5.05, 5.05, 0.3, mv);
  b.s.ext(clip(head, 0, -1, -86.4), -5.05, 5.05, 0.3, mv);
  return b;
}
export const keyZ = (n: number) => {
  const s = n + 9;
  return -(((s % 12) + 0.5) * PITCH + Math.floor(s / 12) * 164.5) + 660;
};
export const keyKind = (n: number) => (n === 0 ? 12 : n === 87 ? 13 : (n + 9) % 12);
