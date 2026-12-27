/** 水琴窟の計算: かめの空気の揺れ方、しずくと泡、音、かめの形の点、図の上の位置 */
import { describe, expect, it, vi } from 'vitest';
import { mulberry32 } from '../src/lib/num/rng';
import {
  basis,
  CUP,
  POUR_AT,
  POUR_S,
  pouring,
  REST,
  SHEET,
  toPlane,
  toScreen,
  viewOf,
} from '../src/tools/suikinkutsu/camera';
import { C0, gain, type Modes, modes } from '../src/tools/suikinkutsu/cavity';
import { slowed } from '../src/tools/suikinkutsu/closeup';
import { bubbleDecay, bubbleRadius, makeDrop, minnaert } from '../src/tools/suikinkutsu/drops';
import { AIR, depthOf, Outline, THIN, WIDTHS } from '../src/tools/suikinkutsu/edit';
import { Engine } from '../src/tools/suikinkutsu/engine';
import { Pace } from '../src/tools/suikinkutsu/pace';
import { CEIL, CURVES, type Jar, radiusAt, SHAPES, wallOf } from '../src/tools/suikinkutsu/shapes';
import type { Sound } from '../src/tools/suikinkutsu/sound';
import { Synth } from '../src/tools/suikinkutsu/synth';
import { level, noteOf } from '../src/tools/suikinkutsu/tones';

vi.mock('../src/tools/suikinkutsu/cavity-worker?worker', () => ({ default: class {} }));

const jarOf = (p: Partial<Jar> = {}): Jar => ({ curve: CURVES.kame, a: 18, h: 42, w: 5, ...p });
const solve = (j: Jar, fmax = 2500): Modes => modes(wallOf(j), fmax, 0.012);
const lim = { a: [10, 45], h: [24, 90], w: [2, 18] } as const;
const outline = (): Outline => new Outline(lim, 'kame', 18, 42, 5);
/** 点の半径を決めた形 */
const pinched = (r: number[], h = 42, w = 5): Outline => {
  const o = outline();
  r.forEach((x, i) => {
    o.set(i, x * 2);
  });
  o.size(h, w);
  return o;
};

describe('かめの空気の揺れ方', () => {
  it('円筒では、理論の式と 0.6 % 以内で合い、抜けも余分もない', () => {
    const a = 0.225,
      h = 0.45,
      fmax = 4000,
      zeros = [0, 3.8317, 7.0156, 10.1735, 13.3237, 16.4706, 19.6159],
      want: number[] = [];
    for (const u of zeros)
      for (let n = 0; n < 40; n++) {
        const f = (C0 / (2 * Math.PI)) * Math.hypot(u / a, (n * Math.PI) / h);
        if (f > 1 && f < fmax) want.push(f);
      }
    want.sort((p, q) => p - q);
    const m = modes(
      [
        [a, 0],
        [a, h],
        [0, h],
      ],
      fmax,
      0.008,
    );
    expect(m.n).toBe(want.length);
    for (const [i, f] of want.entries()) expect(Math.abs(m.f[i] / f - 1)).toBeLessThan(0.006);
  });
  it('水を深くすると音は高くなり、かめを大きくすると低くなって長く響く', () => {
    const base = solve(jarOf()),
      deep = solve(jarOf({ w: 15 })),
      big = solve(jarOf({ a: 30, h: 70, w: 8 }));
    expect(deep.f[0]).toBeGreaterThan(base.f[0] * 1.2);
    expect(big.f[0]).toBeLessThan(base.f[0] * 0.7);
    expect(big.d[0]).toBeLessThan(base.d[0]);
  });
  it('どの見本の形と大きさの端でも、揺れ方が求まる', () => {
    for (const { id } of SHAPES)
      for (const [a, h, w] of [
        [10, 24, 2],
        [10, 90, 18],
        [45, 24, 12],
        [45, 90, 2],
      ]) {
        const m = modes(wallOf({ curve: CURVES[id], a, h, w }), 1500, 0.02);
        expect(m.n, `${id} ${a} ${h}`).toBeGreaterThan(0);
        for (let i = 0; i < m.n; i++) {
          expect(Number.isFinite(m.f[i]) && m.d[i] > 0 && Number.isFinite(gain(m, i))).toBe(true);
          if (i) expect(m.f[i]).toBeGreaterThanOrEqual(m.f[i - 1]);
        }
      }
  });
  it('細い所と広い所が交互にある形でも、揺れ方が求まる', () => {
    for (const r of [
      [16, 18, 6, 38, 6],
      [45, 45, 14, 45, 4],
      [6, 45, 6, 45, 4],
      [45, 6, 45, 6, 45],
    ]) {
      const m = modes(wallOf(pinched(r, 57).jar()), 1500, 0.015);
      expect(m.n, String(r)).toBeGreaterThan(3);
      expect(Math.min(...m.mesh.r)).toBeGreaterThanOrEqual(0);
      expect([...m.f, ...m.d].every((x) => Number.isFinite(x) && x > 0)).toBe(true);
    }
  });
});

describe('しずくと泡', () => {
  it('泡の半径は測定の 3 点を通り、落ちる高さと一緒に増える', () => {
    expect(bubbleRadius(0.14) * 1e3).toBeCloseTo(1.4, 6);
    expect(bubbleRadius(0.28) * 1e3).toBeCloseTo(1.7, 6);
    expect(bubbleRadius(0.4) * 1e3).toBeCloseTo(2, 6);
    for (let h = 0.06; h < 0.75; h += 0.01) expect(bubbleRadius(h)).toBeGreaterThanOrEqual(bubbleRadius(h - 0.01));
  });
  it('半径 1.7 mm の泡は約 1.9 kHz で、約 6 ミリ秒で弱まる', () => {
    expect(minnaert(1.7e-3)).toBeCloseTo(1931, -1);
    expect(1e3 / bubbleDecay(1.7e-3)).toBeCloseTo(5.6, 1);
  });
  it('同じ種なら同じしずくが続き、どのしずくにも泡がある', () => {
    const run = (): unknown[] => {
      const q = mulberry32(7);
      return Array.from({ length: 300 }, () => makeDrop(q, 0.37));
    };
    expect(run()).toEqual(run());
    const q = mulberry32(7);
    for (let i = 0; i < 300; i++) {
      const d = makeDrop(q, 0.37);
      expect(d.bubbles.length).toBeGreaterThan(0);
      expect(d.gap).toBeGreaterThan(0.3);
      for (const b of d.bubbles) expect(b.at >= 0.012 && b.f > 300 && b.f < 12000 && b.a > 0).toBe(true);
    }
  });
});

describe('音', () => {
  const FS = 48000;
  it('しずくが落ちるまでは無音で、鳴った後は弱まり、音割れしない', () => {
    const m = solve(jarOf(), 4500),
      s = new Synth(FS);
    s.tune({ f: m.f, d: m.d, g: Float64Array.from({ length: m.n }, (_, i) => gain(m, i)) });
    for (let i = 0; i < 1000; i++) expect(s.next()).toBe(0);
    const r = bubbleRadius(0.37);
    s.strike(minnaert(r), bubbleDecay(r), 1);
    const peak = (sec: number): number => {
      let p = 0;
      for (let i = 0; i < sec * FS; i++) p = Math.max(p, Math.abs(s.next()));
      return p;
    };
    const head = peak(0.1);
    peak(1.5);
    expect(head).toBeGreaterThan(0.05);
    expect(head).toBeLessThan(0.7);
    expect(peak(0.1)).toBeLessThan(head * 0.05);
    s.quiet();
    expect(s.next()).toBe(0);
  });
  it('響きを続けて切り替えても、鳴っている音が急に切れない', () => {
    const m = solve(jarOf()),
      s = new Synth(FS),
      q = { f: m.f, d: m.d, g: Float64Array.from({ length: m.n }, (_, i) => gain(m, i)) },
      /** sec 秒の間の、隣のサンプルとの差の最大 */
      jump = (sec: number): number => {
        let d = 0,
          was = s.next();
        for (let i = 0; i < sec * FS; i++) {
          const x = s.next();
          d = Math.max(d, Math.abs(x - was));
          was = x;
        }
        return d;
      };
    s.tune(q);
    s.strike(1900, 180, 1);
    jump(0.1);
    const ringing = jump(0.05);
    s.tune(q);
    const first = jump(0.06);
    s.tune(q);
    expect(first).toBeGreaterThan(0);
    expect(jump(0.02)).toBeGreaterThan(0);
    s.tune(q);
    expect(Math.max(first, jump(0.3))).toBeLessThan(ringing * 1.2);
    expect(s.next()).toBe(0);
  });
  it('音の名前と、強さの目盛り', () => {
    expect([440, 466.2, 523.3, 1000].map(noteOf)).toEqual(['ラ', 'シ♭', 'ド', 'シ']);
    expect(level(0)).toBe(0);
    expect(level(1)).toBe(1);
    expect(level(0.1)).toBeGreaterThan(level(0.01));
  });
});

describe('かめの形の点', () => {
  it('幅の点を動かすと見本から外れ、広さは範囲に収まる', () => {
    const o = outline();
    expect(o.preset).toBe('kame');
    o.set(2, 500);
    expect(o.preset).toBeNull();
    expect(o.a).toBe(45);
    for (let i = 0; i < WIDTHS; i++) o.set(i, 0);
    expect(o.a).toBe(10);
    expect(Math.min(...o.r)).toBeGreaterThanOrEqual(THIN);
    const j = o.jar();
    for (const [r, y] of j.curve) expect(Number.isFinite(r) && r >= 0 && y >= 0 && y <= 1.001).toBe(true);
  });
  it('点の間の幅は、いちばん広い点を超えない', () => {
    for (const r of [
      [12, 45, 45, 20, 12],
      [45, 6, 45, 6, 45],
      [18, 17, 12, 16, 12],
    ])
      expect(
        Math.max(
          ...pinched(r)
            .jar()
            .curve.map((p) => p[0]),
        ),
      ).toBeCloseTo(1, 9);
  });
  it('水の深さは 0.5 cm 刻みで見せる', () => {
    expect([2.5, 4.74, 4.76, 18].map(depthOf)).toEqual([2.5, 4.5, 5, 18]);
  });
  it('低くすると、水は空気を残して浅くなる', () => {
    const o = outline();
    o.set(6, 18);
    expect(o.w).toBe(18);
    o.set(5, 24);
    expect(o.h).toBe(24);
    expect(o.w).toBe(24 - AIR);
  });
  it('大きさを変えても形は保ち、見本に戻すと輪郭も見本に戻る', () => {
    const o = outline();
    o.set(1, 24);
    const shape = o.r.map((r) => r / o.a);
    o.widen(30);
    expect(o.a).toBeCloseTo(30, 9);
    for (const [i, r] of o.r.entries()) expect(r / o.a).toBeCloseTo(shape[i], 9);
    o.use('tube');
    expect(o.jar().curve).toBe(CURVES.tube);
    expect(o.a).toBeCloseTo(30, 9);
  });
  it('見本の内側の幅は、いちばん広い所が 1 になる', () => {
    for (const { id } of SHAPES) {
      const w = Array.from({ length: 101 }, (_, i) => radiusAt(CURVES[id], i / 100));
      expect(Math.max(...w), id).toBeCloseTo(1, 2);
    }
  });
});

describe('画素の細かさ', () => {
  /** 画素の細かさからコマの間隔 [ms] を決めて、n コマ進める */
  const run = (p: Pace, ms: (dpr: number) => number, n = 1200): number => {
    for (let i = 0; i < n; i++) p.tick(ms(p.dpr));
    return p.dpr;
  };
  it('間に合っていれば変えず、描画が遅ければ間に合うまで減らす', () => {
    expect(run(new Pace(1.75), () => 16.7)).toBe(1.75);
    const slow = (dpr: number): number => 45 * (dpr / 1.75) ** 2,
      dpr = run(new Pace(1.75), slow);
    expect(dpr).toBeLessThan(1.75);
    expect(slow(dpr)).toBeLessThan(26);
  });
  it('更新が 30 fps に制限されていれば、元の細かさに戻す', () => {
    const p = new Pace(1.75);
    expect(run(p, () => 33.3)).toBe(1.75);
    expect(run(p, () => 16.7)).toBe(1.75);
    /* 制限がなくなった後で描画が遅くなれば、また減らす */
    expect(run(p, (dpr) => 45 * (dpr / 1.75) ** 2)).toBeLessThan(1.75);
  });
});

describe('図の上の位置', () => {
  it('切った面の点と画面の点が、行き来して元に戻る', () => {
    for (const k of [0, 0.5, 1])
      for (const small of [false, true]) {
        const c = viewOf(jarOf(), {}, k, small ? 0.8 : 1.6, small);
        expect(basis(c).eye[2]).toBeGreaterThan(0);
        for (const [x, y] of [
          [0, -8.5],
          [-18, -40],
          [25, 9],
        ]) {
          const [px, py] = toScreen(c, x, y, 900, 600),
            [X, Y] = toPlane(c, px, py, 900, 600);
          expect(X).toBeCloseTo(x, 6);
          expect(Y).toBeCloseTo(y, 6);
        }
      }
  });
  it('柄杓は手水鉢から動き始めて、戻って終わる', () => {
    for (const u of [0, POUR_S]) for (const [i, v] of pouring(u).at.entries()) expect(v).toBeCloseTo(REST[i], 6);
    expect(pouring(2).flow[0]).toBeGreaterThan(0.5);
    expect(Math.max(...pouring(0.5).flow)).toBe(0);
  });
  it('注ぐ水は、傾きが変わる間も合のいちばん低い縁から出る', () => {
    let seen = 0;
    for (let u = 0; u <= POUR_S; u += 0.01) {
      const { at, stream, flow } = pouring(u),
        c = Math.cos(at[3]),
        s = Math.sin(at[3]);
      if (flow[0] <= 0) continue;
      seen++;
      /* 縁の円を 1 周して、いちばん低い点を探す。向きはシェーダの ladLocal の逆 */
      const rim = (r: number, q: number): number[] => {
          const z = s * CUP.half + c * r * Math.cos(q),
            x = r * Math.sin(q);
          return [
            at[0] + Math.cos(CUP.yaw) * x + Math.sin(CUP.yaw) * z,
            at[1] + c * CUP.half - s * r * Math.cos(q),
            at[2] - Math.sin(CUP.yaw) * x + Math.cos(CUP.yaw) * z,
          ];
        },
        low = (r: number): number[] =>
          Array.from({ length: 360 }, (_, i) => rim(r, (i * Math.PI) / 180)).reduce((p, q) => (q[1] < p[1] ? q : p)),
        outer = low(CUP.outer),
        inner = low(CUP.inner);
      expect(stream[0]).toBeCloseTo(outer[0], 6);
      expect(stream[2]).toBeCloseTo(outer[2], 6);
      /* 水面は縁より上で、流れの端の縁の高さに届く */
      const edge = rim(CUP.inner, Math.asin((flow[0] * SHEET) / CUP.inner));
      expect(stream[1]).toBeGreaterThan(inner[1]);
      expect(stream[1]).toBeCloseTo(edge[1], 5);
      /* 合の中心より手前へ落ちる */
      expect(stream[2]).toBeGreaterThan(at[2] + 3);
    }
    expect(seen).toBeGreaterThan(100);
  });
  it('注いだ水は、しずくが速まる時刻に石へ届く', () => {
    const foot = (u: number): number => pouring(u).flow.at(-1) ?? 0;
    expect(foot(POUR_AT - 0.005)).toBe(0);
    expect(foot(POUR_AT + 0.005)).toBeGreaterThan(0);
  });
  it('注ぎ終わりの水は、上から途切れて落ちきる', () => {
    let was = 0,
      cut = 0;
    for (let u = 2.7; u <= POUR_S; u += 0.01) {
      const { flow } = pouring(u),
        head = flow.findIndex((w) => w > 0);
      if (head === 0) continue;
      if (head < 0) {
        expect(was).toBeGreaterThan(flow.length - 5);
        cut = u;
        break;
      }
      /* 途切れた所は下がる一方で、その下に水が残る */
      expect(head).toBeGreaterThanOrEqual(was);
      expect(flow.at(-1)).toBeGreaterThan(0);
      was = head;
    }
    expect(cut).toBeGreaterThan(3.2);
    expect(cut).toBeLessThan(POUR_S);
  });
  it('水面の拡大の時計は、戻らずに進む', () => {
    let was = -100;
    for (let u = -0.05; u < 2.5; u += 0.01) {
      const [ms, ring] = slowed(u, 24);
      expect(ms).toBeGreaterThanOrEqual(was);
      expect(ring).toBeGreaterThanOrEqual(0);
      was = ms;
    }
  });
});

describe('しずくの動き', () => {
  /** 途中で水を流しながら進め、新しく現れたしずくの天井からの深さ [cm] と、水面に着いた数を返す */
  const watch = (h: number, w: number, gap: number): { depths: number[]; landed: number } => {
    const en = new Engine(jarOf({ h, w }), { hit: () => undefined } as unknown as Sound),
      dt = 1 / 60,
      depths: number[] = [];
    let last: number[] = [],
      landed = 0;
    en.setGap(gap);
    en.onHit = () => {
      landed++;
    };
    for (let i = 0; i < 60 * 8; i++) {
      if (i === 60 || i === 200) en.pour();
      en.step(dt);
      const now = en.beads().map((b) => CEIL - b[1]);
      /* 1 コマ前のどのしずくも、落ちる速さでは届かない深さなら、新しく現れたもの */
      for (const y of now)
        if (!last.some((q) => y >= q - 1 && y - q < 0.5 + Math.sqrt(2 * 981 * y) * dt)) depths.push(y);
      last = now;
    }
    return { depths, landed };
  };

  it.each([
    [42, 5, 2],
    [42, 5, 0.4],
    [90, 2, 2],
    [90, 2, 0.4],
  ])('水を流しても、深さ %i cm・水位 %i cm・間隔 %d 秒で、しずくは穴から落ち始める', (h, w, gap) => {
    const { depths, landed } = watch(h, w, gap);
    expect(landed).toBeGreaterThan(5);
    expect(Math.max(...depths)).toBeLessThan(1.5);
  });
});
