/** プロペラの試験台。羽と軸の手前のカバーはシェーダで重ねる */
import { canvas, cloud, disc, fillPoly, fillRr, grad, line, mctx, ridge, rng, sky } from '../paint';

export function propBg(): HTMLCanvasElement {
  const c = canvas(1536, 864);
  const ctx = mctx(c, -16 / 9, -1, 32 / 9);
  const R = rng(73);
  sky(ctx, -1.8, -1, 3.6, 2, '#649cd4', '#e3eff4');
  cloud(ctx, R, -1.38, 0.42, 0.3);
  cloud(ctx, R, 1.45, 0.74, 0.24);
  ridge(ctx, -1.8, 1.8, -1, (x) => -0.87 + 0.11 * Math.sin(3 * x - 2) + 0.024 * Math.sin(10 * x), '#a3bbc3', 0.025);
  ridge(ctx, -1.8, 1.8, -1, (x) => -0.93 + 0.1 * Math.sin(3 * x - 1) + 0.018 * Math.sin(15 * x), '#809f98', 0.025);
  // 風向標は羽の届かない遠景に置く
  line(ctx, 1.35, -1, 1.35, -0.54, 0.012, '#647984');
  for (let i = 0; i < 5; i++) {
    const x = 1.35 + i * 0.059;
    const y = -0.56 - i * 0.016;
    const h = 0.042 - i * 0.004;
    fillPoly(
      ctx,
      [
        [x, y + h],
        [x + 0.06, y + h - 0.02],
        [x + 0.06, y - h - 0.012],
        [x, y - h],
      ],
      i % 2 ? '#f3f2ec' : '#d57858',
    );
  }
  const steel = grad(ctx, -0.075, 0, 0.075, 0, [
    [0, '#475663'],
    [0.23, '#d1dce0'],
    [0.5, '#93a2ab'],
    [0.95, '#374858'],
  ]);
  fillRr(ctx, -0.075, -1.04, 0.15, 1.04, 0.012, steel);
  fillRr(ctx, -0.096, -0.24, 0.192, 0.16, 0.015, steel);
  line(ctx, -0.09, -0.24, 0.09, -0.24, 0.008, '#394854');
  for (const x of [-0.06, 0.06]) disc(ctx, x, -0.2, 0.014, '#36424e');
  disc(ctx, 0, 0, 0.157, steel);
  disc(ctx, 0, 0, 0.14, '#344454');
  return c;
}
