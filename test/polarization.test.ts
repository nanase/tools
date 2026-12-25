import { describe, expect, it } from 'vitest';
import {
  CASES,
  type CaseId,
  IDS,
  initial,
  isScene,
  type SceneId,
  type State,
  sayOf,
} from '../src/tools/polarization/cases';
import { vibOf } from '../src/tools/polarization/glyph';
import { STEPS } from '../src/tools/polarization/how';
import { apply, polarizer, power, retarder, TN_DN, twisted } from '../src/tools/polarization/jones';
import {
  BEST_PITCH,
  brewster,
  fresnel,
  malus,
  N_GLASS,
  N_WATER,
  pane,
  SKY_MAX,
  skyDegree,
} from '../src/tools/polarization/optics';
import { Pace } from '../src/tools/polarization/pace';
import { beams, GLASS, plateAt } from '../src/tools/polarization/scenery';
import { fishes, look, shotOf, swim } from '../src/tools/polarization/scenes';
import { RGB3, solve, TAPE_DN } from '../src/tools/polarization/train';
import { cross, D2R, dot, type P3 } from '../src/tools/polarization/vec';
import { countOf, swingAt, waves } from '../src/tools/polarization/waves';

const state = (id: CaseId, o: Partial<State> = {}): State => ({ ...initial(), id, ...o });
/** 偏光板や液晶のあいだの明るさを、光が通る順に並べる */
const powers = (id: CaseId, o: Partial<State> = {}): number[] =>
  solve(state(id, o)).flatMap((q) => (q.pow === null ? [] : [q.pow]));
const last = (id: CaseId, o: Partial<State> = {}): number => powers(id, o).at(-1) ?? Number.NaN;

describe('反射と散乱', () => {
  it('ブリュースター角では、面に平行な振動だけが反射する', () => {
    expect(brewster(N_WATER)).toBeCloseTo(53.1, 1);
    expect(brewster(N_GLASS)).toBeCloseTo(56.7, 1);
    for (const n of [N_WATER, N_GLASS]) {
      const { rs, rp } = fresnel(Math.cos(brewster(n) * D2R), n);
      expect(rp).toBeCloseTo(0, 10);
      expect(rs).toBeGreaterThan(0.05);
    }
    expect(90 - brewster(N_WATER)).toBeCloseTo(BEST_PITCH, 0);
    expect(GLASS.a / D2R).toBeCloseTo(brewster(N_GLASS), 1);
  });
  it('真上から見た反射率は (n - 1)² / (n + 1)² で、向きによる差がない', () => {
    const { rs, rp } = fresnel(1, N_GLASS);
    expect(rs).toBeCloseTo(((N_GLASS - 1) / (N_GLASS + 1)) ** 2, 10);
    expect(rp).toBeCloseTo(rs, 10);
    expect(pane(rs)).toBeCloseTo((2 * rs) / (1 + rs), 10);
  });
  it('青空の光は、太陽と 90° 離れた向きでいちばん偏光する', () => {
    expect(skyDegree(0)).toBe(SKY_MAX);
    expect(skyDegree(1)).toBe(0);
    expect(skyDegree(Math.SQRT1_2)).toBeCloseTo(SKY_MAX / 3, 10);
  });
});

describe('偏光板を並べた例', () => {
  it('2 枚の偏光板を通る光は、マリュスの法則に従う', () => {
    for (const a of [0, 30, 50, 90]) expect(last('two', { ang: a })).toBeCloseTo(malus(a) / 2, 10);
    expect(last('two', { ang: 50 })).toBeCloseTo(0.21, 2);
    expect(last('two', { ang: 90 })).toBeCloseTo(0, 10);
  });
  it('直交した 2 枚のあいだに 45° の 1 枚を入れると 1/8 が通る', () => {
    const p = powers('three', { ang: 45 });
    for (const [i, v] of [1, 0.5, 0.25, 0.125].entries()) expect(p[i]).toBeCloseTo(v, 10);
    for (const a of [0, 90]) expect(last('three', { ang: a })).toBeCloseTo(0, 10);
  });
  it('液晶は、電圧がなければ振動の向きを 90° 回し、強い電圧では回さない', () => {
    /* ねじれと厚さの条件から求まる式（550 nm で完全に回る）と比べる */
    const e = twisted(0, 550).reduce((v, m) => apply(m, v), [1, 0, 0, 0] as const);
    expect(e[2] ** 2 + e[3] ** 2).toBeCloseTo(1, 2);
    for (const nm of [450, 620]) {
      const u = (2 * TN_DN) / nm;
      const leak = Math.sin((Math.PI / 2) * Math.sqrt(1 + u * u)) ** 2 / (1 + u * u);
      const [a, b] = twisted(0, nm).reduce((v, m) => apply(m, v), [1, 0, 0, 0] as const);
      expect(a * a + b * b).toBeCloseTo(leak, 2);
    }
    expect(last('lcd', { ang: 90, lift: 0 })).toBeGreaterThan(0.49);
    expect(last('lcd', { ang: 90, lift: 1 })).toBeLessThan(0.01);
    const half = last('lcd', { ang: 90, lift: 0.42 });
    expect(half).toBeGreaterThan(0.05);
    expect(half).toBeLessThan(0.45);
  });
  it('テープを出た光は、2 枚目の偏光板で色ごとに違う割合が通る', () => {
    for (const layers of [1, 3, 6])
      for (const nm of RGB3) {
        const e = apply(retarder(45 * D2R, (2 * Math.PI * TAPE_DN * layers) / nm), [1, 0, 0, 0]);
        const crossed = power(apply(polarizer(90 * D2R), e));
        expect(crossed).toBeCloseTo(Math.sin((Math.PI * TAPE_DN * layers) / nm) ** 2, 10);
        /* 90° 回すと、通らなかった分が通る */
        expect(power(apply(polarizer(0), e))).toBeCloseTo(1 - crossed, 10);
      }
    const { rgb } = solve(state('tape', { ang: 90, layers: 2 })).at(-1) as { rgb: P3 };
    expect(Math.max(...rgb) - Math.min(...rgb)).toBeGreaterThan(0.1);
  });
  it('右目用の光は右目用のレンズだけを通り、めがねを傾けても変わらない', () => {
    for (const ang of [-30, 0, 20]) {
      expect(last('glass', { ang, eye: 1 })).toBeCloseTo(0.5, 2);
      expect(last('glass', { ang, eye: -1 })).toBeCloseTo(0, 2);
    }
  });
  it('明るさは 1 を超えず、物を通るたびに増えない', () => {
    for (const id of IDS) {
      if (isScene(id)) continue;
      for (let ang = 0; ang <= 180; ang += 15) {
        const p = powers(id, { ang, lift: 0.42 });
        expect(p[0]).toBeCloseTo(1, 10);
        for (let i = 1; i < p.length; i++) expect(p[i]).toBeLessThanOrEqual(p[i - 1] + 1e-9);
      }
    }
  });
});

describe('図の振動の向き', () => {
  /** 1 周期のうちでいちばん大きい、横と縦の振れ */
  const reach = (g: Parameters<typeof swingAt>[0]): [number, number] => {
    let [x, y] = [0, 0];
    for (let i = 0; i < 24; i++) {
      const [a, b] = swingAt(g, 0, 0, (i / 24) * 2 * Math.PI);
      [x, y] = [Math.max(x, Math.abs(a)), Math.max(y, Math.abs(b))];
    }
    return [x, y];
  };
  it('縦に振動する光は縦に、横に振動する光は横に描く', () => {
    expect(countOf({ un: [0, 1] })).toBe(1);
    expect(reach({ un: [0, 1] })[0]).toBeCloseTo(0, 10);
    expect(reach({ un: [0, 1] })[1]).toBeCloseTo(1, 10);
    expect(reach({ un: [1, 0] })[1]).toBeCloseTo(0, 10);
    expect(countOf({ un: [1, 1] })).toBeGreaterThan(1);
    expect(vibOf([0, 1]).psi).toBeCloseTo(Math.PI / 2, 10);
    expect(vibOf([1, 0]).psi).toBe(0);
    expect(vibOf([1, 1]).p).toBe(0);
  });
  it('反射した光は、水面では横、ショーウィンドウでは縦の振動が大きい', () => {
    const un = (id: SceneId) => beams(id, state(id)).one.at(-1)?.un ?? [0, 0];
    expect(un('pond')[0]).toBeGreaterThan(5 * un('pond')[1]);
    expect(un('shop')[1]).toBeGreaterThan(5 * un('shop')[0]);
    expect(un('sky')[0]).toBeGreaterThan(un('sky')[1]);
  });
  it('どの例でも、波の頂点に数でない値が入らない', () => {
    for (const id of IDS) {
      const s = state(id, { ang: 40, lift: 0.42, pass: [0.3, null] });
      const segs = isScene(id) ? Object.values(beams(id, s)).flat() : solve(s);
      for (const r of waves(segs, 1.7).flat()) expect(r.data.every(Number.isFinite), id).toBe(true);
    }
  });
  it('光は偏光板のまんなかを直角に通る', () => {
    for (const pitch of [30, 37, 75]) {
      const { d } = plateAt('pond', pitch);
      expect(Math.hypot(...d)).toBeCloseTo(1, 10);
      expect(Math.asin(d[1]) / D2R).toBeCloseTo(pitch, 10);
    }
  });
});

describe('景色', () => {
  const col = (m: readonly number[], i: number): P3 => [m[i * 3], m[i * 3 + 1], m[i * 3 + 2]];
  it('カメラの 3 つの向きは直角で、裏返っていない', () => {
    for (const id of ['pond', 'shop', 'sky', 'screen'] as const) {
      const { cam } = shotOf(id, 45);
      const [x, y, z] = [0, 1, 2].map((i) => col(cam, i));
      for (const v of [x, y, z]) expect(Math.hypot(...v)).toBeCloseTo(1, 4);
      expect(dot(x, y)).toBeCloseTo(0, 4);
      expect(dot(cross(x, y), z)).toBeCloseTo(1, 4);
    }
    /* 北を水平に見ると、右が東・上が天頂になる */
    expect(col(look(0, 0), 0)).toBeCloseToArray([1, 0, 0], 1e-9);
    expect(col(look(0, 0), 1)).toBeCloseToArray([0, 0, 1], 1e-9);
  });
  it('見下ろす角度を変えても、水面の同じ所を見る', () => {
    const hit = (pitch: number): number => {
      const { cam, pos } = shotOf('pond', pitch);
      const d = col(cam, 2).map((v) => -v);
      return pos[1] + (d[1] * pos[2]) / -d[2];
    };
    for (const p of [30, 37, 60, 75]) expect(hit(p)).toBeCloseTo(hit(37), 1);
  });
  it('鯉は 10 分泳いでも、見える所から離れすぎない', () => {
    const fs = fishes();
    for (let i = 0; i < 600 * 30; i++) swim(fs, i / 30, 1 / 30);
    for (const f of fs) expect(Math.hypot(f.x, f.y - 2.15)).toBeLessThan(2.4);
  });
});

describe('文と開始の状態', () => {
  it('見本の見どころは、操作できる角度の中にある', () => {
    for (const id of IDS) {
      const { sweep, range } = CASES[id];
      for (const a of sweep) {
        expect(a).toBeGreaterThanOrEqual(range[0]);
        expect(a).toBeLessThanOrEqual(range[1]);
      }
    }
  });
  it('池では、見下ろす角度が合わないときだけ別の文になる', () => {
    expect(sayOf(state('pond'))).toBe(CASES.pond.say);
    expect(sayOf(state('pond', { pitch: 60 }))).toContain('消えきりません');
    expect(sayOf(state('two', { pitch: 60 }))).toBe(CASES.two.say);
  });
  it('しくみの図の割合が、計算と合う', () => {
    const fig = STEPS.find((q) => q.h === 'マリュスの法則')?.fig ?? '';
    for (const a of [0, 45, 90]) expect(fig).toContain(`${Math.round(malus(a) * 100)} %`);
    expect(STEPS.find((q) => q.h === 'ブリュースター角')?.p).toContain(`${Math.round(brewster(N_WATER))}°`);
  });
});

describe('絵の細かさ', () => {
  it('とても遅いコマが続くと、すぐに 2 段下げる', () => {
    const p = new Pace();
    for (let i = 0; i < 7; i++) p.note(0.1);
    expect(p.scale).toBe(0.5);
    const q = new Pace();
    /* 例を開いた直後の 2 コマだけ遅いときは変えない */
    for (let i = 0; i < 40; i++) q.note(i === 6 || i === 7 ? 0.1 : 1 / 60);
    expect(q.scale).toBe(1);
  });
  it('遅いコマが続くと下げ、速ければ変えない', () => {
    const [slow, fast] = [new Pace(), new Pace()];
    for (let i = 0; i < 200; i++) {
      slow.note(0.1);
      fast.note(1 / 60);
    }
    expect(slow.scale).toBeLessThan(0.5);
    expect(fast.scale).toBe(1);
  });
});
