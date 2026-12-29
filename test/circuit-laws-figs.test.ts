import { describe, expect, it } from 'vitest';
import { HOW } from '../src/tools/circuit-laws/how';
import { type Arm, currentFig, streams, tipColor } from '../src/tools/circuit-laws/law-current';
import { ohmFig } from '../src/tools/circuit-laws/law-ohm';
import { along, type Hop, spotAt, voltageFig } from '../src/tools/circuit-laws/law-voltage';
import { type Box, clear } from '../src/tools/circuit-laws/tags';

/** 図の文字。式の語は空白でつながる */
const words = (svg: string): string[] =>
  [...svg.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map(([, s]) => s.replace(/<[^>]*>/g, '').replace(/&#8203;/g, ''));
const last = (svg: string): string | undefined => words(svg).at(-1);
const SIZES = [
  [412, 244],
  [540, 560],
] as const;
const UP = [0, -1] as const,
  RIGHT = [1, 0] as const,
  DOWN = [0, 1] as const,
  LEFT = [-1, 0] as const;

describe('オームの法則の図', () => {
  it('式は表示の桁で計算し、合わなければ「≈」にする', () => {
    expect(last(ohmFig(400, 500, 'R1', { r: 2, v: 6, i: 3 }, null))).toBe('6.00 V ÷ 2 kΩ = 3.00 mA');
    expect(last(ohmFig(400, 500, 'R1', { r: 3, v: 2, i: 2 / 3 }, null))).toBe('2.00 V ÷ 3 kΩ ≈ 0.67 mA');
  });
  it('抵抗を変えたときだけ、前の線を残す', () => {
    const now = { r: 2, v: 6, i: 3 };
    expect(ohmFig(400, 500, 'R1', now, { r: 4, v: 6, i: 1.5 })).toContain('前 4 kΩ');
    expect(ohmFig(400, 500, 'R1', now, now)).not.toContain('前 ');
  });
  it('前の抵抗の文字は、今の電圧の縦線を避けるか、縦線の上に描く', () => {
    const svg = ohmFig(378, 244, 'R2', { r: 1.5, v: 6, i: 4 }, { r: 2, v: 6, i: 3 }),
      left = Number(/<text x="([\d.]+)" y="[\d.]+" text-anchor="start"[^>]*>前 2 kΩ/.exec(svg)?.[1]),
      line = Number(/<path d="M([\d.]+) [^"]*" class="ohm-f-gv"/.exec(svg)?.[1]);
    expect(left).toBeGreaterThan(line + 6);
    expect(svg.indexOf('前 2 kΩ')).toBeGreaterThan(svg.indexOf('ohm-f-gv'));
  });
});

describe('電流則の図', () => {
  const arms: Arm[] = [
    { id: 'R1', d: LEFT, i: 3 },
    { id: 'R2', d: RIGHT, i: -2 },
    { id: 'R3', d: DOWN, i: -1 },
  ];
  it('流れの幅の合計は、入る線でも出る線でも電流に比例する', () => {
    const s = streams([0, 0], arms, 10, () => 50);
    expect(s.map((q) => q.w).sort()).toEqual([10, 20]);
    /* 入る側では、3 本分の幅の中に隙間なく並ぶ */
    const edges = s.map((q) => [q.pts[0][1] - q.w / 2, q.pts[0][1] + q.w / 2]).sort((a, b) => a[0] - b[0]);
    expect(edges).toEqual([
      [-15, 5],
      [5, 15],
    ]);
  });
  it.each([
    ['1 本から 3 本へ', [3, -1, -1, -1]],
    ['3 本から 1 本へ', [-3, 1, 1, 1]],
    ['隣どうしの 2 本ずつ', [2, 1, -2, -1]],
    ['向かい合う 2 本ずつ', [2, -1, 1, -2]],
  ] as const)('%s: 流れは線の先で重ならない', (_, i) => {
    const cross = [UP, RIGHT, DOWN, LEFT].map((d, k): Arm => ({ id: `R${k + 1}`, d, i: i[k] })),
      s = streams([0, 0], cross, 10, () => 60);
    expect(s.reduce((a, q) => a + q.w, 0)).toBeCloseTo(30, 9);
    for (const a of cross) {
      /* 線の先に来る流れを、横の位置の順に並べる */
      const at = s
        .map((q) => ({ w: q.w, p: a.i > 0 ? q.pts[0] : q.pts[q.pts.length - 1] }))
        .filter(({ p }) => Math.abs(p[0] * a.d[0] + p[1] * a.d[1] - 60) < 1e-9)
        .map(({ w, p }) => ({ w, e: p[1] * a.d[0] - p[0] * a.d[1] }))
        .sort((x, y) => x.e - y.e);
      expect(at.reduce((q, x) => q + x.w, 0)).toBeCloseTo(Math.abs(a.i) * 10, 9);
      for (let k = 1; k < at.length; k++)
        expect(at[k].e - at[k - 1].e).toBeGreaterThanOrEqual((at[k].w + at[k - 1].w) / 2 - 1e-9);
    }
  });
  it('式は、入る電流と出る電流を並べる', () => {
    for (const [W, H] of SIZES) expect(last(currentFig(W, H, arms))).toBe('3.00 = 2.00 + 1.00 mA');
    const thirds = arms.map((a) => ({ ...a, i: a.i > 0 ? 2 : -2 / 3 }));
    expect(last(currentFig(400, 500, [...thirds, { id: 'R4', d: UP, i: -2 / 3 }]))).toBe(
      '2.00 ≈ 0.67 + 0.67 + 0.67 mA',
    );
  });
  it('大きな電流が混ざるときは、A でそろえる', () => {
    const big: Arm[] = [
      { id: 'E1', d: LEFT, i: 7500 },
      { id: 'w1', d: RIGHT, i: -7497 },
      { id: 'R1', d: DOWN, i: -3 },
    ];
    expect(last(currentFig(400, 500, big))).toBe('7.500 = 7.497 + 0.003 A');
  });
  it('電流がなければ、矢印を描かない', () => {
    const none = currentFig(
      400,
      500,
      arms.map((a) => ({ ...a, i: 0 })),
    );
    expect(last(none)).toBe('電流なし');
    expect(none).not.toContain('polyline');
    expect(streams([0, 0], [], 10, () => 50)).toEqual([]);
  });
  it('矢じりは、その線に流れ込む色と同じにする。色が混ざるなら白にする', () => {
    expect(tipColor(arms, arms[1])).not.toBe(tipColor(arms, arms[2]));
    const merge = arms.map((a) => ({ ...a, i: -a.i }));
    expect(tipColor(merge, merge[0])).toBe('#f3f7fa');
  });
});

describe('電圧則の図', () => {
  const hops: Hop[] = [
    { id: 'E1', dv: 6, wire: false },
    { id: 'R1', dv: -2, wire: false },
    { id: 'w1', dv: 0, wire: true },
    { id: 'R2', dv: -4, wire: false },
  ];
  it('1 周の位置と部品の対応は、行きと戻りで合う', () => {
    const pos = along(hops);
    expect(pos(0, 0)).toBe(0);
    expect(pos(hops.length - 1, 1)).toBeCloseTo(1, 12);
    for (const t of [0.01, 0.2, 0.5, 0.63, 0.99]) {
      const { hop, f } = spotAt(hops, t);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThanOrEqual(1);
      expect(pos(hop, f)).toBeCloseTo(t, 12);
    }
    expect(spotAt(hops, 1.01)).toEqual({ hop: 3, f: 1 });
  });
  it('導線を除く部品の電圧を足し、合計が 0 V になる', () => {
    for (const [W, H] of SIZES)
      expect(last(voltageFig(W, H, 0, hops, { hop: 0, f: 0 }))).toBe('+6.00 −2.00 −4.00 = 0.00 V');
    const thirds = [6, -2 / 3, -8 / 3, -8 / 3].map((dv, k) => ({ id: `R${k}`, dv, wire: false }));
    expect(last(voltageFig(400, 500, 0, thirds, { hop: 0, f: 0 }))).toBe('+6.00 −0.67 −2.67 −2.67 ≈ 0.00 V');
  });
  it('始まりと終わりの丸は同じ高さ', () => {
    const [a, b] = [
      ...voltageFig(400, 500, 1, hops, { hop: 0, f: 0 }).matchAll(/<circle cx="[^"]*" cy="([^"]*)" r="6"/g),
    ];
    expect(a[1]).toBe(b[1]);
  });
});

describe('しくみ', () => {
  it('図はすべて動かせ、動く部品がある', () => {
    for (const s of HOW) {
      expect(s.anim, s.h).toBeGreaterThan(0);
      expect(s.fig, s.h).toMatch(/ohm-k-/);
    }
  });
  it('解説文は 1 文で、おおむね 25〜45 字', () => {
    for (const s of HOW) {
      expect(String(s.p).match(/。/g), s.h).toHaveLength(1);
      expect(String(s.p).length, s.h).toBeGreaterThanOrEqual(24);
      expect(String(s.p).length, s.h).toBeLessThanOrEqual(45);
    }
  });
});

describe('押せる範囲', () => {
  const box: Box = [0, 0, 44, 74],
    apart = (a: Box, b: Box): boolean => a[0] >= b[2] || a[2] <= b[0] || a[1] >= b[3] || a[3] <= b[1];
  it('隣のボタンがなければそのまま、あれば最も広く残る辺を削る', () => {
    expect(clear(box, [[44, 0, 80, 74]])).toEqual(box);
    expect(clear(box, [[-20, 60, 60, 90]])).toEqual([0, 0, 44, 60]);
    expect(clear(box, [[40, 0, 80, 74]])).toEqual([0, 0, 40, 74]);
  });
  it('名前と測る 2 点に囲まれても、すべてを避ける', () => {
    const near: Box[] = [
      [20, -18, 64, 25],
      [20, 57, 64, 101],
      [-42, 15, 2, 59],
    ];
    const got = clear(box, near);
    for (const o of near) expect(apart(got, o)).toBe(true);
    expect(Math.min(got[2] - got[0], got[3] - got[1])).toBeGreaterThanOrEqual(14);
  });
  it('避けられない相手があっても、細くしすぎない', () => {
    expect(clear(box, [[-10, -10, 60, 90]])).toEqual(box);
  });
});
