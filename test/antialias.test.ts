import { describe, expect, it } from 'vitest';
import { cost, KINDS, LONGEST, MAX_STEPS, METHODS, SCENE_LIST, steps } from '../src/tools/antialias/data';
import { fxaa, halton, pat, renderSS, type Scene, SH, SW, smaa, taaMaker } from '../src/tools/antialias/methods';

/** 傾いた縁の景色: 線より下は白い物（番号 2）、上は黒（番号 1）。cx だけ横に動く */
const edge = (slope: number): Scene<{ cx: number }> => ({
  key: 'edge',
  init() {},
  state: (t) => ({ cx: t }),
  top: (sx, sy, st) => (sy > SH / 2 + (sx - st.cx - SW / 2) * slope ? 2 : 1),
  shade: (id) => (id === 2 ? [1, 1, 1] : [0, 0, 0]),
  prev: (_id, sx, sy, st, ps) => [sx - (st.cx - ps.cx), sy],
});
const W = 80,
  H = 45;
/** 画像の中の灰色（0 と 1 の間）の画素の数 */
const grays = (im: Float32Array) => {
  let n = 0;
  for (let i = 0; i < W * H; i++) if (im[i * 3] > 0.02 && im[i * 3] < 0.98) n++;
  return n;
};
const mean = (im: Float32Array) => {
  let s = 0;
  for (let i = 0; i < W * H; i++) s += im[i * 3];
  return s / (W * H);
};

describe('標本点', () => {
  it('Direct3D の標準の並びで、画素の中に収まり平均は中心', () => {
    for (const n of [1, 2, 4, 8]) {
      const P = pat(n);
      expect(P).toHaveLength(n);
      for (const [x, y] of P) {
        expect(Math.abs(x)).toBeLessThan(0.5);
        expect(Math.abs(y)).toBeLessThan(0.5);
      }
      expect(Math.abs(P.reduce((a, p) => a + p[0], 0) / n)).toBeLessThan(0.07);
    }
  });
  it('ハルトン列は 0 から 1 の間に散らばる', () => {
    expect(halton(1, 2)).toBe(0.5);
    expect(halton(2, 3)).toBeCloseTo(2 / 3);
    const v = Array.from({ length: 16 }, (_, i) => halton(i + 1, 2));
    expect(new Set(v).size).toBe(16);
  });
});

describe('描く前に点を増やす', () => {
  const sc = edge(0.37),
    st = sc.state(0, false);
  it('なしは白か黒だけで、SSAA は縁に灰色が出る', () => {
    expect(grays(renderSS(sc, W, H, st, 1).img)).toBe(0);
    const g4 = grays(renderSS(sc, W, H, st, 4).img);
    expect(g4).toBeGreaterThan(W * 0.6);
  });
  it('平らな色の物では MSAA と SSAA が同じ画像になる', () => {
    const a = renderSS(sc, W, H, st, 4).img,
      b = renderSS(sc, W, H, st, 4, true).img;
    for (let i = 0; i < a.length; i++) expect(b[i]).toBeCloseTo(a[i], 6);
  });
  it('MSAA の色の計算は縁の画素だけ増える', () => {
    const r = renderSS(sc, W, H, st, 8, true);
    expect(r.shades).toBeGreaterThan(1);
    expect(r.shades).toBeLessThan(1.5);
    expect(renderSS(sc, W, H, st, 8).shades).toBe(8);
  });
  it('白い部分の割合は点を増やしても変わらない', () => {
    const m1 = mean(renderSS(sc, W, H, st, 1).img),
      m8 = mean(renderSS(sc, W, H, st, 8).img);
    expect(Math.abs(m1 - m8)).toBeLessThan(0.02);
  });
});

describe('描いた後で縁を直す', () => {
  const sc = edge(0.37),
    base = renderSS(sc, W, H, sc.state(0, false), 1).img;
  it('FXAA は縁の画素だけをぼかす', () => {
    const r = fxaa(base, W, H);
    expect(grays(r.img)).toBeGreaterThan(W * 0.5);
    let edges = 0;
    for (let i = 0; i < W * H; i++) if (r.edge[i] > 0) edges++;
    expect(edges).toBeLessThan(W * 3);
    /* 縁から離れた所はそのまま */
    expect(r.img[0]).toBe(base[0]);
    expect(r.img[(W * H - 1) * 3]).toBe(base[(W * H - 1) * 3]);
  });
  it('SMAA は縁の線を横と縦に分けて見つけ、縁の画素だけ混ぜる', () => {
    const r = smaa(base, W, H);
    let h = 0,
      v = 0,
      w = 0;
    for (let i = 0; i < W * H; i++) {
      h += r.eh[i];
      v += r.ev[i];
      if (r.wgt[i] > 0) w++;
    }
    expect(h).toBeGreaterThan(W * 0.9);
    expect(v).toBeGreaterThan(10);
    expect(w).toBeLessThan(W * 3);
    expect(grays(r.img)).toBeGreaterThan(W * 0.5);
  });
  it('平らな画像は FXAA でも SMAA でも変わらない', () => {
    const flat = new Float32Array(W * H * 3).fill(0.4);
    expect(fxaa(flat, W, H).img).toEqual(flat);
    expect(smaa(flat, W, H).img).toEqual(flat);
  });
});

describe('時間で点を増やす', () => {
  it('止まった景色では何枚も重ねると SSAA に近づく', () => {
    const sc = edge(0.37),
      st = sc.state(0, false),
      taa = taaMaker();
    let r = taa(sc, W, H, st);
    for (let k = 0; k < 40; k++) r = taa(sc, W, H, st);
    const ref = renderSS(sc, W, H, st, 8).img;
    let d = 0;
    for (let i = 0; i < W * H; i++) d += Math.abs(r.img[i * 3] - ref[i * 3]);
    expect(d / (W * H)).toBeLessThan(0.03);
    expect(grays(r.raw)).toBe(0);
    expect(r.jits).toHaveLength(8);
  });
  it('動く景色でも、動いた分ずらして読むので縁がぼけすぎない', () => {
    const sc = edge(0.37),
      taa = taaMaker();
    let r = taa(sc, W, H, sc.state(0, true));
    for (let k = 1; k <= 30; k++) r = taa(sc, W, H, sc.state(k * 1.3, true));
    expect(grays(r.img)).toBeLessThan(W * 4);
  });
});

describe('工程と計算結果', () => {
  it('どの手法も初めは「映像」で、N は標本点の数に置き換わる', () => {
    for (const m of METHODS) {
      const s = steps(m, 8);
      expect(s[0][0]).toBe('映像');
      expect(s.length).toBeLessThanOrEqual(MAX_STEPS);
      for (const [, b, c] of s) {
        expect(b).not.toMatch(/N/);
        expect(c).not.toMatch(/N/);
        expect(c.length).toBeLessThanOrEqual(LONGEST.length);
        /* 体言止めで句点を付けない */
        expect(c).not.toMatch(/。$/);
      }
    }
  });
  it('計算の回数とメモリ', () => {
    expect(cost('none', 4)).toEqual({ shade: '1', mem: '1' });
    expect(cost('ssaa', 8)).toEqual({ shade: '8', mem: '8' });
    expect(cost('msaa', 4, 1.234)).toEqual({ shade: '1.23', mem: '4' });
    expect(cost('fxaa', 4).mem).toBe('1');
  });
});

describe('場面の一覧', () => {
  it('id は重ならず、各種類の先頭は場面が 3 つだった版で保存した値と同じ', () => {
    expect(new Set(SCENE_LIST.map((s) => s.id)).size).toBe(SCENE_LIST.length);
    expect(KINDS.map((k) => k.scenes[0].id)).toEqual(['hill', 'map', 'metal']);
  });
});
