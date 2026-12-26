import { type Bridge, DRIVE, HOLD } from '../bridge';
import { aim, apply, chain, dist, mix, norm, R, rng, T, type V3 } from '../math';
import { GLASS, METAL, Mesh } from '../mesh';
import { tour, yacht } from '../ships';
import { house, lamp, tree } from '../town';
import { barrel, made, piston } from '../works';

/** ゲーツヘッド・ミレニアム・ブリッジ。支間 105 m、40° 傾く。上のアーチと弧を描く歩道が 1 つになって回る。弧の張り出し 28 m とアーチの高さ 47 m は、全長 126 m と開いたときの高さ 25 m に合わせた見積もり */
const X = 52.5,
  HZ = 3,
  SAG = 28,
  RISE = 47,
  A = 40 * (Math.PI / 180),
  ARCH = 96 * (Math.PI / 180);
const N = 200,
  tab: { x: number; y: number; s: number }[] = [];
for (let i = 0, s = 0; i <= N; i++) {
  const x = mix(-X, X, i / N),
    y = SAG * (1 - (x / X) ** 2);
  if (i) s += Math.hypot(x - tab[i - 1].x, y - tab[i - 1].y);
  tab.push({ x, y, s });
}
const HALF = tab[N].s / 2;
const DECK = 6.6;
/** 弧に沿う位置 s（中央が 0）と、外側へのずれ k の点 */
function along(s: number, k: number): { p: V3; a: number } {
  if (Math.abs(s) >= HALF) {
    const g = Math.sign(s),
      over = Math.abs(s) - HALF,
      t = along(g * (HALF - 0.01), k);
    const bl = Math.min(1, over / 14);
    return {
      p: [
        t.p[0] + g * over * 0.97,
        mix(t.p[1], k * 0.9 - 7, bl * bl * (3 - 2 * bl)),
        mix(t.p[2], DECK + 0.02, Math.min(1, over / 3)),
      ],
      a: 0,
    };
  }
  const u = ((s + HALF) / (2 * HALF)) * N;
  let i = Math.min(N - 1, Math.max(0, Math.floor(u)));
  while (i < N - 1 && tab[i + 1].s < s + HALF) i++;
  while (i > 0 && tab[i].s > s + HALF) i--;
  const q = tab[i],
    w = tab[i + 1],
    f = (s + HALF - q.s) / (w.s - q.s),
    t = norm([w.x - q.x, w.y - q.y, 0]),
    h = 1 - (mix(q.x, w.x, f) / X) ** 2;
  return { p: [mix(q.x, w.x, f) - t[1] * k, mix(q.y, w.y, f) + t[0] * k, DECK + h * 2.7], a: Math.atan2(t[1], t[0]) };
}
export const gates: Bridge = {
  span: 70,
  sky: { a: 120, e: 27, x: [-60, 60], y: [84, 4], z: 47, p: { a: 140, e: 32, x: [-55, 55] } },
  marks: [
    { t: '回転の軸', c: 'h', at: () => [-47.4, -0.9, 3.2], x: 96, y: 22 },
    { t: '油圧シリンダー', c: 'd', at: () => [-48.7, -6.6, -1.2], x: 34, y: 88 },
  ],
  say: { open: '橋が傾く', close: '橋が起き上がる' },
  spec: {
    reach: 112,
    stop: HALF + 5,
    gate: HALF + 2.5,
    open: 13,
    close: 13,
    shipV: 7,
    shipFar: 190,
    hold: 58,
    ships: [{ len: 26 }, { len: 17 }],
    lanes: [
      { kind: 'walk', dir: 1, off: -1.6, every: 2.6, v: 1.9 },
      { kind: 'walk', dir: -1, off: -2.6, every: 2.8, v: 1.9 },
      { kind: 'bike', dir: 1, off: 1.4, every: 9, v: 4.6 },
      { kind: 'bike', dir: -1, off: 2.5, every: 8, v: 4.6 },
    ],
  },
  look: { water: [0.085, 0.115, 0.095], ripple: 0.42, sunDir: [0.35, 0.72, 0.6], fogNear: 300, fogFar: 1500 },
  shade: { at: [0, 0, 16], r: 108 },
  views: {
    shore: { eye: [-70, 92, 30], at: [2, 2, 17], fov: 0.76 },
    ship: { eye: [40, 116, 26], at: [-2, 0, 15], fov: 0.8 },
    deck: { eye: [-68, -17, 12.5], at: [0, 13, 11.5], fov: 0.86 },
  },
  mech: {
    eye: [-22, -28, 18],
    at: [-45, 3, 5.4],
    fov: 0.84,
    tall: { eye: [-17, -42, 24], at: [-47.6, 1, 4.6], fov: 0.58 },
  },
  path: (dir, s, off) => {
    const q = along(dir * s, off);
    return { p: q.p, a: dir > 0 ? q.a : q.a + Math.PI };
  },
  cars: ['car'],
  ships: () => [tour(26), yacht(17)],
  gates: [
    { at: [-X - 3.4, -4.4, DECK], dir: [0, 1, 0], len: 7.6 },
    { at: [X + 3.4, 3.4, DECK], dir: [0, -1, 0], len: 7.6 },
  ],
  lights: [
    { at: [-X - 6, -7, DECK], face: [-1, 0, 0] },
    { at: [X + 6, 3, DECK], face: [1, 0, 0] },
  ],
  build() {
    const m = new Mesh(),
      d = new Mesh(),
      root = new Mesh(),
      r = rng(2001),
      W = '#eceeec',
      stone = '#b4a88f',
      pave = '#c0b8a6';
    for (const s of [-1, 1]) {
      const q = (a: number, b: number, y0: number, y1: number, z0: number, z1: number, c: string, t = c) =>
        m.box(Math.min(s * a, s * b), Math.max(s * a, s * b), y0, y1, z0, z1, c, t);
      q(X + 1.4, 600, -600, 600, -4, DECK - 0.35, stone, pave);
      q(X + 1.4, X + 34, -14, 6, DECK - 0.4, DECK, '#a9a294', '#cfc8b8');
      m.shell(() => {
        q(X - 5.5, X + 2, -8, 10, -4, HZ + 0.2, '#c9c6bd');
        q(X - 5.5, X + 1.4, -9.4, -8, -4, DECK - 0.1, '#c9c6bd');
        q(X - 5.5, X + 1.4, 10, 11.4, -4, DECK - 0.1, '#c9c6bd');
        m.as(GLASS, () => q(X - 4.6, X + 1.6, -13.6, -9.5, HZ, DECK + 2.6, '#5e7580'));
        q(X - 5, X + 2, -14, -9.2, DECK + 2.6, DECK + 2.9, W);
      });
      for (let i = 0; i < 90; i++) {
        const y = -240 + i * 5.4;
        if (y > -15 && y < 13) continue;
        q(X + 1.6, X + 1.75, y, y + 0.14, DECK - 0.35, DECK + 0.75, '#59646a');
      }
      for (const [a, b] of [
        [-240, -15],
        [13, 240],
      ])
        q(X + 1.62, X + 1.72, a, b, DECK + 0.65, DECK + 0.76, '#59646a');
      for (let i = 0; i < 12; i++) {
        const y = (i % 2 ? 1 : -1) * (24 + Math.floor(i / 2) * 26);
        lamp(m, s * (X + 5), y, DECK - 0.35, 7, [-s, 0, 0]);
        tree(m, s * (X + 15), y + 12, DECK - 0.35, 3.6 + r(), i + s * 30 + 50, '#526c45', '#667f53');
      }
    }
    const brick = ['#a8654a', '#b98263', '#c5a27c', '#8f5641', '#d4c4a4', '#9d7259'];
    for (let i = 0; i < 9; i++)
      for (let k = 0; k < 3; k++) {
        const f = 4 + Math.floor(r() * 3) + k * 2;
        house(
          m,
          -(X + 42 + k * 38),
          -200 + i * 48 + r() * 8,
          DECK - 0.4 + k * 5,
          24,
          32 + r() * 9,
          f,
          brick[Math.floor(r() * 6)],
          '#5f666a',
          r() < 0.5 ? 'flat' : 'gableY',
          3.4,
        );
      }
    for (let i = 0; i < 8; i++)
      if (i !== 3 && i !== 4)
        house(
          m,
          X + 60 + r() * 12,
          -200 + i * 52,
          DECK - 0.4,
          26,
          34,
          5 + Math.floor(r() * 4),
          ['#d8d2c4', '#c7cbc9', '#b98263'][i % 3],
          '#666d70',
          'flat',
          3.3,
        );
    /* 川岸の大きなれんがの建物（もとの製粉所） */
    const bx = X + 34,
      by = -34;
    m.box(bx, bx + 26, by - 26, by + 26, 0, 42, '#c39a63');
    for (const e of [by - 26, by + 26])
      for (const f of [bx, bx + 26]) m.box(f - 3.4, f + 3.4, e - 3.4, e + 3.4, 0, 47, '#b98d57', '#8b6a42');
    m.as(GLASS, () => m.box(bx - 0.3, bx, by - 21, by + 21, 9, 38, '#3d4e58'));
    for (let i = 0; i < 6; i++) m.box(bx - 0.7, bx - 0.2, by - 21 + i * 8.2, by - 20.2 + i * 8.2, 8, 40, '#b98d57');
    m.box(bx + 2, bx + 24, by - 20, by + 20, 42, 45, '#d8dbd8');
    for (const [x, y, h, w] of [
      [-600, -300, 60, 300],
      [-560, 300, 70, 320],
      [620, 260, 50, 300],
    ])
      m.ball([x, y, 0], 1, '#7f8c6d', 16, 6, [w, w, h]);
    /* 回る部分。軸 y=0, z=HZ から、角度で置く */
    const joint: [V3, V3][] = [];
    d.as(METAL, () => {
      const rot = (a: number, l: number, x: number, out = 0): V3 => [
        x,
        Math.cos(a) * l - Math.sin(a) * out,
        Math.sin(a) * l + Math.cos(a) * out,
      ];
      const M = 44,
        ac = (i: number): V3 => {
          const u = (i / M) * 2 - 1;
          return rot(ARCH, RISE * (1 - Math.abs(u) ** 2.15), u * (X - 0.4));
        };
      for (let i = 0; i < M; i++) {
        const a = ac(i),
          b = ac(i + 1),
          c = 1 - Math.abs(((i + 0.5) / M) * 2 - 1),
          rr = mix(1.55, 0.72, Math.sin((c * Math.PI) / 2));
        d.rod(
          a,
          b,
          rr,
          W,
          12,
          mix(1.55, 0.72, Math.sin(((1 - Math.abs(((i + 1.5) / M) * 2 - 1)) * Math.PI) / 2)) || rr,
        );
      }
      const K = 64,
        pt = (i: number, k: number, z: number): V3 => {
          const q = along(mix(-HALF + 0.02, HALF - 0.02, i / K), k);
          return [q.p[0], q.p[1], q.p[2] - HZ + z];
        };
      for (let i = 0; i < K; i++) {
        const strip = (k0: number, z0: number, k1: number, z1: number, c: string) => {
          d.quad(pt(i, k0, z0), pt(i + 1, k0, z0), pt(i + 1, k1, z1), pt(i, k1, z1), c);
        };
        strip(-3.4, 0, -0.9, 0, '#cfd2cf');
        strip(0.5, 0, 3.6, 0, '#a7b0b3');
        strip(-0.9, 0, -0.9, 0.55, W);
        strip(-0.9, 0.55, 0.5, 0.55, '#d9ddda');
        strip(0.5, 0.55, 0.5, 0, W);
        strip(3.6, 0, 4.1, -0.25, W);
        strip(4.1, -0.25, 1.4, -2.1, '#d5d9d7');
        strip(1.4, -2.1, -1.8, -2.0, '#c6cbca');
        strip(-1.8, -2.0, -4.0, -0.2, '#d5d9d7');
        strip(-4.0, -0.2, -3.4, 0, W);
        for (const k of [-3.6, 3.8]) {
          d.rod(pt(i, k, 1.12), pt(i + 1, k, 1.12), 0.04, '#dfe3e2', 5);
          d.rod(pt(i, k, 0.6), pt(i + 1, k, 0.6), 0.025, '#dfe3e2', 4);
          d.rod(pt(i, k, 0), pt(i, k, 1.12), 0.035, '#dfe3e2', 4);
        }
        if (i % 2 === 0)
          for (let j = 0; j < 5; j++) {
            const a = pt(i, -0.2, 0.6 + j * 0.24),
              b = pt(i + 1, -0.2, 0.6 + j * 0.24);
            d.rod(a, b, 0.03, '#b9c2c4', 4);
          }
      }
      for (let i = 1; i <= 18; i++) {
        const u = (i / 19) * 2 - 1,
          a = rot(ARCH, RISE * (1 - Math.abs(u * 0.86) ** 2.15), u * 0.86 * (X - 0.4)),
          q = along(u * HALF * 0.9, -3.8);
        d.rod(a, [q.p[0], q.p[1], q.p[2] - HZ + 0.1], 0.06, '#dfe4e5', 5);
      }
      for (const s of [-1, 1]) {
        root.as(METAL, () => {
          const d = root;
          d.rod([s * (X - 2.6), 0, 0], [s * (X + 1), 0, 0], 1.9, '#d7dbd9', 20, 1.9, true);
          const e = pt(s < 0 ? 1 : K - 1, 0, -1);
          d.beam([s * (X - 1), 0, 0], e, 3.4, 2.2, '#dfe2e0');
          d.beam([s * (X - 1), 0, 0], ac(s < 0 ? 1 : M - 1), 2.2, 2.2, W);
        });
        joint.push([[s * 48.6, 0, 0], pt(s < 0 ? 3 : K - 3, 0, -1)], [[s * (X - 1.8), 0, 0], ac(s < 0 ? 2 : M - 2)]);
      }
    });
    return {
      still: m,
      parts: { eye: d, root },
      pose: (o) => {
        const a = [chain(T(0, 0, HZ), R([1, 0, 0], o * A))];
        return { eye: a, root: a };
      },
      /* 両岸に 3 本ずつの油圧シリンダー、軸に付いた板を押すことは資料と写真（geograph.org.uk 4113802・477276）で確かめた。寸法は写真からの見積もり */
      works: () => {
        const xs = [-1, 1].flatMap((s) => [48.7, 50.7, 52.7].map((x) => s * x)),
          spin = (o: number) => chain(T(0, 0, HZ), R([1, 0, 0], o * A)),
          base = xs.map((x): V3 => [x, -7.7, HZ - 4.1]),
          tip = (o: number) => xs.map((x) => apply(spin(o), [x, -0.75, -4.4]));
        const shaft = made((w) => {
            for (const s of [-1, 1]) w.rod([s * 47.4, 0, 0], [s * 53.8, 0, 0], 1.0, '#888888', 24, 1.0, true);
            for (const [a, b] of joint) w.beam(a, b, 1.5, 1.1, '#888888');
          }),
          plate = made((w) => {
            for (const s of [-1, 1]) {
              w.box(Math.min(s * 47.7, s * 53.7), Math.max(s * 47.7, s * 53.7), -0.45, 0.45, -5.3, -0.9, '#888888');
              for (const x of [48.7, 50.7, 52.7]) w.box(s * x - 0.35, s * x + 0.35, -0.95, -0.45, -4.8, -4, '#888888');
            }
          });
        return {
          mute: ['root'],
          parts: {
            shaft: { mesh: shaft, tone: HOLD },
            plate: { mesh: plate, tone: DRIVE },
            barrel: { mesh: barrel(0.42, 5.6), tone: DRIVE },
            rod: { mesh: piston(0.2, 4.6), tone: DRIVE },
          },
          pose: (o) => {
            const e = tip(o),
              m = base.map((b, i) => aim(b, e[i], [1, 0, 0]));
            return {
              shaft: [spin(o)],
              plate: [spin(o)],
              barrel: m,
              rod: m.map((k, i) => chain(k, T(0, 0, dist(base[i], e[i])))),
            };
          },
        };
      },
    };
  },
};
