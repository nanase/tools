import { mod, P, r1 } from '../draw';

export const loop = 4;

/* オーバーサンプリング: 音が上がると倍音（青）は右へ進み、右端を越えた倍音は折り返して左へ戻る（赤）。1 秒に 12 コマ */
export function art(t: number): string {
  const u = mod(Math.floor(t * 12 + 1e-9) / 12, 4) / 4,
    p = 13 + 6 * (u < 0.5 ? u * 2 : 2 - u * 2);
  let s = P('c t', 'M4 44H116');
  for (let h = 1; h <= 23; h += 2) {
    const f = h * p,
      x = f <= 112 ? f : 112 - Math.abs(mod(f, 224) - 112),
      H = 38 / h ** 0.45;
    s += P(f <= 112 ? 'b' : 's0', `M${r1(4 + x)} 44V${r1(44 - H)}`);
  }
  return s;
}
