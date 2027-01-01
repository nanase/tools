/** 響板の図の、形の表と揺れの計算 */
import { driven, field, parseShape, SHAPE_TOP, shownModes } from '@lib/acoustics/piano/board-shape';
import { parseVary, varyBoard } from '@lib/acoustics/piano/board-vary';
import { bridgeAdmittance } from '@lib/acoustics/piano/model';
import { KEY_LO, KEYS } from '@lib/acoustics/piano/strings';
import { describe, expect, it } from 'vitest';
import { boardBuf, boardOf } from './piano-helpers';

const TYPES = ['concert', 'grand', 'upright'] as const;
type Shape = Awaited<ReturnType<typeof parseShape>>;

/** 格子の値 a を、位置 (x, y) [m] で直線で補って読む */
function at(s: Shape, a: Float32Array, x: number, y: number): number {
  const u = x / s.step,
    v = y / s.step,
    i = Math.floor(u),
    j = Math.floor(v),
    g = (p: number, q: number) => a[(i + p) * s.ny + j + q];
  return (
    (1 - u + i) * ((1 - v + j) * g(0, 0) + (v - j) * g(0, 1)) + (u - i) * ((1 - v + j) * g(1, 0) + (v - j) * g(1, 1))
  );
}
/** 鍵ごとの駒の位置で読んだ値と、計算に使う駒の値の、向きと大きさの近さ（1 で一致） */
function alike(x: readonly number[], y: readonly number[]): number {
  const dot = (a: readonly number[], b: readonly number[]) => a.reduce((t, v, i) => t + v * b[i], 0);
  return dot(x, y) / Math.max(dot(x, x), dot(y, y));
}

describe('響板の図の形の表', () => {
  it.each(TYPES)('%s: 駒の位置での揺れが、音の計算に使う駒の値と合う', async (type) => {
    const s = await parseShape(boardBuf(`${type}-shape`)),
      B = boardOf(type);
    expect(s.xb).toHaveLength(KEYS);
    for (let m = 0; m < 12; m++) {
      const one = new Float64Array(m + 1);
      one[m] = 1;
      const a = field(s, B, one),
        got = s.xb.map((x, k) => at(s, a, x, s.yb[k])),
        want = B.pb.map((p) => p[m]);
      expect(alike(got, want), `モード ${m + 1}`).toBeGreaterThan(0.85);
    }
  });

  it.each(TYPES)('%s: 表のモードは、図に出す上限の周波数まで届いている', async (type) => {
    const s = await parseShape(boardBuf(`${type}-shape`)),
      B = boardOf(type),
      n = shownModes(s, B);
    expect(B.f[n]).toBeGreaterThan(SHAPE_TOP * 0.98);
    expect(B.f[n - 1]).toBeLessThan(SHAPE_TOP);
  });

  it('揺らした駒の位置での変位が、駒のアドミタンスと合う', async () => {
    const s = await parseShape(boardBuf('concert-shape')),
      B = boardOf('concert'),
      key = 48,
      k = key - KEY_LO;
    for (const f of [B.f[3], B.f[10], 300]) {
      const [re, im] = driven(s, B, key, f),
        p = B.pb[k],
        sum = (a: Float64Array) => a.reduce((t, v, m) => t + v * p[m], 0),
        speed = 2 * Math.PI * f * Math.hypot(sum(re), sum(im)),
        y = Math.hypot(...bridgeAdmittance(B, k, k, 2 * Math.PI * f));
      /* 損失係数の決め方（モードごと・一定）だけが違う */
      expect(20 * Math.abs(Math.log10(speed / y)), `${f} Hz`).toBeLessThan(6);
    }
  });

  it('厚さと木材を変えた響板でも、駒の位置での揺れが駒の値と合う', { timeout: 30000 }, async () => {
    const s = await parseShape(boardBuf('upright-shape')),
      B = varyBoard(boardOf('upright'), await parseVary(boardBuf('upright-vary')), { h: 7 / 9, fir: true });
    for (let m = 0; m < 8; m++) {
      const one = new Float64Array(m + 1);
      one[m] = 1;
      const a = field(s, B, one),
        got = s.xb.map((x, k) => at(s, a, x, s.yb[k]));
      expect(
        alike(
          got,
          B.pb.map((p) => p[m]),
        ),
        `モード ${m + 1}`,
      ).toBeGreaterThan(0.8);
    }
  });
});
