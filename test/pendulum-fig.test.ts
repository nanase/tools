import { beforeAll, describe, expect, it } from 'vitest';
import { Figure, type Geo } from '../src/tools/pendulum/fig';
import { hull, inside, View } from '../src/tools/pendulum/view3d';
import { type FakeEl, installDom } from './snapshot/support';

beforeAll(installDom);

const make = (g: Geo): { fig: Figure; svg: FakeEl } => {
  const svg = document.createElementNS('', 'svg') as unknown as FakeEl,
    fig = new Figure(svg as unknown as SVGSVGElement, () => undefined);
  fig.setGeo(g);
  return { fig, svg };
};
/** パスの点を集める */
const points = (e: FakeEl): [number, number][] =>
  [...`${e.attrs.get('d') ?? ''}${e.innerHTML}`.matchAll(/[MLCS ](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]);

describe('台車と振子の図の投影', () => {
  it('決まった奥行きの面の点は、図の座標から元の位置へ戻る', () => {
    const v = new View(0.33, 0.3, 4);
    v.fit(
      [
        [-1, -1, 0],
        [1, 1, 0],
      ],
      800,
      14,
      200,
    );
    for (let x = -1; x <= 1; x += 0.25)
      for (let y = -1; y <= 1; y += 0.25) {
        for (const z of [0, -0.3]) {
          const [a, b] = v.plane(...v.pt([x, y, z]), z);
          expect(a).toBeCloseTo(x, 9);
          expect(b).toBeCloseTo(y, 9);
        }
      }
  });
  it('凸多角形の内と外を分ける', () => {
    const ps = hull([
      [0, 0],
      [4, 0],
      [4, 3],
      [0, 3],
      [2, 1],
    ]);
    expect(ps).toHaveLength(4);
    expect(inside(ps, [2, 1])).toBe(true);
    expect(inside(ps, [5, 1])).toBe(false);
  });
});

describe('台車と振子の図の範囲', () => {
  /* 入力の上限と下限の組（棒の長さは l + √(3J/m)。J が大きく m が小さいと 17 m を超える） */
  const rods: [number, number][] = [
    [0.01, 0.01],
    [0.1, 0.05],
    [0.64, 0.33],
    [2, 2],
    [17.3, 0.01],
    [19.3, 2],
  ];
  for (const rail of [0.1, 0.8, 10])
    for (const [rod, l] of rods)
      it(`可動範囲 ${rail} m・振子 ${rod} m で、装置と振子と力の表示が図からはみ出さない`, () => {
        for (const M of [0.05, 50]) {
          const { fig, svg } = make({ rail, rod, l, M }),
            H = Number(svg.attrs.get('viewBox')?.split(' ')[3]),
            /* 台と影と電源アンプ（背景）のほか */
            parts = svg.children.slice(3);
          for (const x of [-rail / 2, 0, rail / 2])
            for (let i = 0; i < 12; i++) {
              fig.draw(x, (i * Math.PI) / 6 + 0.1, i % 2 ? 150 : -150, 100, 1e6);
              const ps = parts.flatMap(points),
                out = ps.filter(([px, py]) => !(px >= 0 && px <= 800 && py >= 0 && py <= H));
              expect(ps.length).toBeGreaterThan(100);
              expect(out).toEqual([]);
              /* 数値は、スマホの大きさ（25）の 7 文字まで入る */
              const ft = svg.children.find((c) => c.attrs.get('class') === 'pf-ft') as FakeEl,
                tx = Number(ft.attrs.get('x'));
              expect(ft.attrs.get('text-anchor') === 'end' ? tx : 800 - tx).toBeGreaterThan(106);
            }
        }
      });
});

describe('台車と振子の図の背景', () => {
  for (const [rail, rod] of [
    [0.1, 0.01],
    [0.1, 0.1],
    [0.4, 0.1],
    [0.8, 0.64],
    [10, 0.01],
    [10, 19.3],
  ])
    it(`可動範囲 ${rail} m・振子 ${rod} m で、壁と台が図の左右の端まで届く`, () => {
      const { svg } = make({ rail, rod, l: rod / 2, M: 1 }),
        H = Number(svg.attrs.get('viewBox')?.split(' ')[3]),
        areas = ['wall', 'top', 'lip', 'under'].map((c) => {
          const d = new RegExp(`class="pf-${c}" d="M([^"]*)Z"`).exec(svg.children[0].innerHTML)?.[1] ?? '';
          return d.split('L').map((q) => q.split(' ').map(Number) as unknown as [number, number]);
        });
      for (const px of [0.5, 799.5])
        for (let i = 0; i <= 20; i++) {
          const py = 0.5 + ((H - 1) * i) / 20;
          expect(areas.some((a) => inside(a, [px, py]))).toBe(true);
        }
    });
});

describe('台車と振子の図の押す先', () => {
  const { sin, cos } = Math;
  const g = { rail: 0.8, rod: 0.64, l: 0.33, M: 1.1 };
  /* 図の上の点は、同じ寸法の図の投影で作る */
  const at = (fig: Figure, x: number, y: number, z = 0) =>
    (fig as unknown as { v: View }).v.pt([x, y, z]) as [number, number];

  for (const [x, th] of [
    [0.1, 0.05],
    [-0.3, -1.2],
    [0.2, 2.6],
  ])
    it(`x = ${x} m・θ = ${th} で、棒の左右を押すと棒を反対側へ押す`, () => {
      const { fig } = make(g);
      fig.draw(x, th, 0, 1, 0);
      for (const d of [-0.03, 0.03]) {
        const p = [x + 0.5 * sin(th) + d, 0.5 * cos(th)] as const,
          hit = fig.hit(...at(fig, ...p));
        expect(hit?.t.cart).toBe(false);
        expect(hit?.dir).toBe(d < 0 ? 1 : -1);
        expect(hit?.at[0]).toBeCloseTo(p[0], 9);
        expect(hit?.at[1]).toBeCloseTo(p[1], 9);
        if (hit && !hit.t.cart) expect(hit.t.r).toBeCloseTo(0.5 + d * sin(th), 9);
      }
    });
  it('手前の板・おもり・端子の板の左右を押すと、台車を反対側へ押す', () => {
    const { fig } = make(g);
    fig.draw(0, 3, 0, 1, 0);
    for (const [x, y, z] of [
      [0.06, -0.03, -0.05],
      [0.05, 0.03, -0.085],
      [0.035, 0.055, -0.19],
    ])
      for (const d of [-1, 1]) {
        const hit = fig.hit(...at(fig, d * x, y, z));
        expect(hit?.t).toEqual({ cart: true });
        expect(hit?.dir).toBe(-d);
      }
  });
  it('離れた所を押しても何も押さない', () => {
    const { fig } = make(g);
    fig.draw(0, 0, 0, 1, 0);
    expect(fig.hit(...at(fig, 0.6, 0.5))).toBeNull();
  });
});
