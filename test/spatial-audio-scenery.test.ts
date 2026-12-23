import { describe, expect, it } from 'vitest';
import { Camera } from '../src/tools/spatial-audio/camera';
import {
  buildPlace,
  kindOf,
  type Listener,
  type Obstacle,
  type Place,
  type Placed,
  SCENES,
  type Space,
} from '../src/tools/spatial-audio/model';
import { plantSizes, seaAt, shoresOf, streamGap, streamsOf, wetAt } from '../src/tools/spatial-audio/scenery';
import { PLANTS } from '../src/tools/spatial-audio/setting';

const placeOf = (id: string, sp: Partial<Space> = {}): Place => buildPlace(kindOf(id), { ...kindOf(id).def, ...sp });
const W = 696;
/** 図と同じ見方。u は図の上の 12 px の長さ [m] */
const viewOf = (p: Place) => {
  const cam = new Camera();
  cam.set(W, 520, { view: p.view, tall: 0 });
  return { cam, u: 12 / cam.k };
};
/** 小川の中心線の x [m] */
const center = (s: ReturnType<typeof streamsOf>[number], y: number, u: number) => -streamGap(s, 0, y, u) * u;
/** 場所の端から端までの点 */
const grid = (p: Place, n = 12): [number, number][] =>
  Array.from({ length: (n + 1) ** 2 }, (_, i) => [
    ((i % (n + 1)) / n - 0.5) * p.w,
    (Math.floor(i / (n + 1)) / n - 0.5) * p.d,
  ]);
/** a から b までを 0.1 m 以下の歩みで動かす */
const walk = (a: [number, number], b: [number, number]): [number, number][] => {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1);
  return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
};
/** 対角線・中央の横切り・縁沿い */
const routes = (p: Place) => {
  const [x0, x1, y0, y1] = p.box;
  return [
    walk([x0, y1], [x1, y0]),
    walk([x1, y1], [x0, y0]),
    walk([x0, 0.05], [x1, -0.05]),
    walk([0.05, y1], [-0.05, y0]),
    walk([x0, y1], [x1, y1]),
    walk([x1, y1], [x1, y0]),
  ];
};
const FOREST = placeOf('forest'),
  BEACH = placeOf('field', { w: 80, d: 50 }),
  beach = SCENES.find((s) => s.id === 'beach')?.srcs ?? [];
const at = (sound: string, [x, y]: readonly [number, number]): Placed => ({ sound, x, y });

describe('立体の図の景色: 音源の位置だけで決まる', () => {
  it('聞き手とほかの音源を動かしても、小川と海の形は変わらない', () => {
    const brook = at('brook', [-20, 15]),
      waves = at('waves', [10, 5]),
      base = [streamsOf(FOREST, [brook]), shoresOf(BEACH, [waves], 1)];
    for (const [x, y] of grid(FOREST, 6)) {
      const others = [at('bees', [x, y]), at('fire', [-x, y])];
      expect([streamsOf(FOREST, [...others, brook]), shoresOf(BEACH, [others[0], waves, others[1]], 1)]).toEqual(base);
    }
  });

  it('音源を外すと景色も消え、水を描けない場所では作らない', () => {
    expect(streamsOf(FOREST, [at('bees', [0, 0])])).toEqual([]);
    expect(shoresOf(BEACH, [at('bees', [0, 0])], 1)).toEqual([]);
    expect(seaAt([], 0, 0, 1)).toBeLessThan(-1000);
    expect(wetAt([], [], 0, 0, 1)).toBe(0);
    for (const id of ['alley', 'room', 'hall']) {
      expect(streamsOf(placeOf(id), [at('brook', [0, 0])])).toEqual([]);
      expect(shoresOf(placeOf(id), [at('waves', [0, 0])], 1)).toEqual([]);
    }
  });
});

describe('立体の図の景色: 少し動かすと少しだけ変わる', () => {
  it('小川の中心線は、音源が動いた長さの 1.5 倍より大きくは動かない', () => {
    for (const p of [FOREST, placeOf('paddy'), placeOf('field', { w: 20, d: 60 })]) {
      const { u } = viewOf(p);
      for (const r of routes(p)) {
        let prev = streamsOf(p, [at('brook', r[0])])[0];
        for (let i = 1; i < r.length; i++) {
          const s = streamsOf(p, [at('brook', r[i])])[0],
            d = Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]);
          for (let k = -6; k <= 6; k++) {
            const y = (k / 12) * p.d;
            expect(Math.abs(center(s, y, u) - center(prev, y, u))).toBeLessThan(1.5 * d + 1e-9);
          }
          prev = s;
        }
      }
    }
  });

  it('波打ちぎわからの隔たりは、波の音源が 1 つでも 3 つでも飛ばない', () => {
    const { u } = viewOf(BEACH),
      pts = grid(BEACH, 8);
    for (const rest of [[], beach.filter((s) => s.sound === 'waves').slice(1)])
      for (const r of routes(BEACH)) {
        let prev: number[] | null = null;
        for (let i = 0; i < r.length; i++) {
          const sh = shoresOf(BEACH, [at('waves', r[i]), ...rest], u),
            now = pts.map(([x, y]) => seaAt(sh, x, y, u));
          if (prev) {
            const d = Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]) / u;
            for (let k = 0; k < now.length; k++) expect(Math.abs(now[k] - prev[k])).toBeLessThan(6 * d);
          }
          prev = now;
        }
      }
  });

  it('木の半径は、小川の音源・聞き手・障害物が動いた長さ（0.1 m）の 4 倍より大きくは変わらない', () => {
    const { cam } = viewOf(FOREST),
      head = 0.4 * (43 / cam.k),
      sizes = (srcs: readonly Placed[], lis: Listener, obs: readonly Obstacle[]) =>
        plantSizes(PLANTS, FOREST, cam, { srcs, lis, obs, head }).map((q) => q.k * q.full),
      far: [number, number] = [28, 18];
    for (const [name, make] of [
      ['小川', (q: [number, number]) => sizes([at('brook', q)], { x: 0, y: 0, yaw: 0 }, [])],
      ['聞き手', (q: [number, number]) => sizes([at('brook', far)], { x: q[0], y: q[1], yaw: 0 }, [])],
      [
        '車',
        (q: [number, number]) =>
          sizes([], { x: 0, y: 0, yaw: 0 }, [{ name: '車', x: q[0], y: q[1], w: 4.5, d: 1.8, h: 1.5 }]),
      ],
    ] as const)
      for (const r of routes(FOREST).slice(0, 4)) {
        let prev: number[] | null = null;
        for (const q of r) {
          const now = make(q);
          if (prev) for (let k = 0; k < now.length; k++) expect(Math.abs(now[k] - prev[k]), name).toBeLessThan(0.4);
          prev = now;
        }
      }
  });

  it('動かした物から離れた木は変わらない', () => {
    const { cam } = viewOf(FOREST),
      sizes = (x: number) =>
        plantSizes(PLANTS, FOREST, cam, { srcs: [], lis: { x, y: 0, yaw: 0 }, obs: [], head: 1.5 }).map((q) => q.k),
      [a, b] = [sizes(20), sizes(24)];
    PLANTS.forEach((p, i) => {
      if ((p.x * FOREST.w) / 2 < 5) expect(b[i]).toBe(a[i]);
    });
  });
});

describe('立体の図の景色: 音源と景色が合う', () => {
  it('小川の音源はどこに置いても流れの中心にあり、波の音源は波打ちぎわにある', () => {
    const { u } = viewOf(BEACH),
      rest = beach.filter((s) => s.sound === 'waves');
    for (const [x, y] of grid(BEACH)) {
      expect(streamGap(streamsOf(BEACH, [at('brook', [x, y])])[0], x, y, u)).toBeCloseTo(0, 9);
      for (const more of [[], rest, rest.slice(1)]) {
        const srcs = [at('waves', [x, y]), ...more],
          sh = shoresOf(BEACH, srcs, u);
        for (const s of srcs) expect(Math.abs(seaAt(sh, s.x, s.y, u))).toBeLessThan(3.3);
      }
    }
  });

  it('初めの場面の浜辺では、聞き手と風鈴は砂の上にいる', () => {
    const { u } = viewOf(BEACH),
      sh = shoresOf(BEACH, beach, u);
    for (const p of [{ x: 0, y: 0 }, ...beach.filter((s) => s.sound !== 'waves')])
      expect(wetAt([], sh, p.x, p.y, u)).toBe(0);
  });

  it('小川の上に来た物は石に乗り、離れると石は消える', () => {
    const { u } = viewOf(FOREST),
      s = streamsOf(FOREST, [at('brook', [-10, 0])]);
    expect(wetAt(s, [], -10, 0, u)).toBe(1);
    expect(wetAt(s, [], -10 + 4 * u, 0, u)).toBe(0);
  });
});
