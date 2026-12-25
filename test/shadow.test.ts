import { describe, expect, it } from 'vitest';
import { orbit } from '../src/tools/shadow/engine';
import { fly } from '../src/tools/shadow/fly';
import { lightView, metres, sunDir } from '../src/tools/shadow/light';
import { apply, project } from '../src/tools/shadow/mat4';
import { cross, dot, Mesh, sub, type V3 } from '../src/tools/shadow/mesh';
import { BIAS, CASES, caseOpt, KERN, optOf, RES } from '../src/tools/shadow/params';
import { SCENES } from '../src/tools/shadow/scenes';
import { type Face, Map1, type P2, penumbra } from '../src/tools/shadow/section';
import { STEPS } from '../src/tools/shadow/steps';
import { STEPS as ORDER, Tour } from '../src/tools/shadow/tour';

describe('断面のシャドウマップ', () => {
  const RAD = Math.PI / 180;
  const FLOOR: Face = [
    [-500, 0],
    [500, 0],
  ];
  /** x = 0 に立てた、厚さのない高さ 40 の板 */
  const BOARD: Face = [
    [0, 0],
    [0, 40],
  ];
  const beam = (n: number, el = 45) => ({ el, at: [20, 10] as P2, cover: 120, n, from: 100 });

  it('遮る物の後ろの床が、光の角度で決まる長さだけ影になる', () => {
    const m = new Map1(beam(4000, 30), [FLOOR, BOARD]);
    const end = 40 / Math.tan(30 * RAD);
    expect(m.lit([-5, 0], 0.1)).toBe(true);
    expect(m.lit([5, 0], 0.1)).toBe(false);
    expect(m.lit([end - 1, 0], 0.1)).toBe(false);
    expect(m.lit([end + 1, 0], 0.1)).toBe(true);
  });
  it('点を画像の位置と深度に直して戻すと、同じ点になる', () => {
    const m = new Map1(beam(16), [FLOOR]);
    const { s, d } = m.where([13, 7]);
    const p = m.point(s, d);
    expect(p[0]).toBeCloseTo(13);
    expect(p[1]).toBeCloseTo(7);
  });
  it('バイアスがないと、平らな床の半分が自分の影に入る', () => {
    const m = new Map1(beam(5), [FLOOR]);
    const xs = Array.from({ length: 800 }, (_, i) => -30 + i / 10);
    const dark = xs.filter((x) => !m.lit([x, 0])).length / xs.length;
    expect(dark).toBeGreaterThan(0.4);
    expect(dark).toBeLessThan(0.6);
  });
  it('バイアスが p ÷ 2 × tan θ より大きければ、しま模様が消える', () => {
    for (const el of [25, 45, 70]) {
      const m = new Map1(beam(5, el), [FLOOR]);
      /* 床に垂直な向きと光の来る向きのなす角 */
      const need = (m.px / 2) * Math.tan((90 - el) * RAD);
      const xs = Array.from({ length: 800 }, (_, i) => -20 + i / 10);
      expect(xs.every((x) => m.lit([x, 0], need * 1.01))).toBe(true);
      expect(xs.every((x) => m.lit([x, 0], need * 0.9))).toBe(false);
    }
  });
  it('板の影は、根元から b cos h だけ離れて始まる', () => {
    const m = new Map1(beam(4000, 40), [FLOOR, BOARD]);
    const gap = 15 * Math.cos(40 * RAD);
    expect(m.lit([gap - 0.3, 0], 15)).toBe(true);
    expect(m.lit([gap + 0.3, 0], 15)).toBe(false);
  });
  it('半影は、遮る物から遠いほど広い', () => {
    expect(penumbra(2, 5, 10)).toBeCloseTo(2);
    expect(penumbra(2, 9, 10)).toBeLessThan(penumbra(2, 5, 10));
    expect(penumbra(2, 10, 10)).toBe(0);
  });
});

describe('光源から見た投影', () => {
  it('注視点は画像の中央に、手前と奥の端は深度の 0 と 1 に写る', () => {
    for (const s of SCENES) {
      const L = lightView(s.light);
      const c = project(L.m, s.light.at);
      expect(c[0]).toBeCloseTo(0, 4);
      expect(c[1]).toBeCloseTo(0, 4);
      expect(metres(L, 0)).toBeCloseTo(L.near, 4);
      expect(metres(L, 1)).toBeCloseTo(L.far, 4);
    }
  });
  it('太陽の向きは、画面の手前が 0° で、上から見て左回りに増える', () => {
    const at = (az: number): V3 => sunDir(0, az);
    expect(at(0)[2]).toBeCloseTo(1);
    expect(at(90)[0]).toBeCloseTo(1);
    expect(sunDir(90, 0)[1]).toBeCloseTo(1);
  });
});

describe('光源の位置への移動', () => {
  const PTS: V3[] = [
    [0, 0, 0],
    [0.5, 0.3, -0.4],
    [-0.6, 0.1, 0.5],
  ];
  it('初めは画面の視点のまま、終わりはシャドウマップと同じ範囲になる', () => {
    for (const s of SCENES) {
      const c = orbit(s.cam.at, s.cam.yaw, s.cam.pitch, s.cam.dist, s.cam.fov);
      const L = lightView(s.light);
      expect(fly(c, L, 0, 1.8, 45).cam).toBe(c);
      const end = fly(c, L, 1, 1.8, 45).cam.m as Float32Array;
      for (const p of PTS) {
        const [a, b] = [project(end, p), project(L.m, p)];
        expect(a[0] * 1.8).toBeCloseTo(b[0], 4);
        expect(a[1]).toBeCloseTo(b[1], 4);
      }
    }
  });
  it('途中も物が視点の前にあり、着く直前から着いた所へ飛ばない', () => {
    for (const s of SCENES) {
      const c = orbit(s.cam.at, s.cam.yaw, s.cam.pitch, s.cam.dist, s.cam.fov);
      const L = lightView(s.light);
      for (let t = 0.05; t < 1; t += 0.05)
        expect(apply(fly(c, L, t, 1.8, s.reach ?? 45).cam.m as Float32Array, s.cam.at)[3]).toBeGreaterThan(0);
    }
  });
  it('着く直前から着いた所へ飛ばない（縦長の画面と、高い太陽でも）', () => {
    for (const s of SCENES)
      for (const el of [undefined, 10, 80, 85])
        for (const asp of [0.6, 0.87, 1.8]) {
          const c = orbit(s.cam.at, s.cam.yaw, s.cam.pitch, s.cam.dist, s.cam.fov);
          const L = lightView(s.light.kind === 'sun' && el ? { ...s.light, el } : s.light);
          const [a, b] = [0.999, 1].map((t) => fly(c, L, t, asp, s.reach ?? 45).cam.m as Float32Array);
          for (const d of PTS) {
            const w: V3 = [s.light.at[0] + d[0], s.light.at[1] + d[1], s.light.at[2] + d[2]];
            const [p, q] = [project(a, w), project(b, w)];
            expect(Math.hypot(p[0] - q[0], p[1] - q[1]), `${s.id} ${el} ${asp}`).toBeLessThan(0.03);
          }
        }
  });
});

describe('順に見せる動き', () => {
  it('深度の記録を見せるまでは細かいシャドウマップで描き、止めると選んだ設定に戻る', () => {
    expect(ORDER.map((s) => s.fine === true)).toEqual([true, true, false, false, false]);
    const t = new Tour();
    expect(t.fine).toBe(false);
    t.play();
    expect(t.fine).toBe(true);
    t.stop();
    expect(t.fine).toBe(false);
  });
  const run = (t: Tour, s: number): string[] => {
    const seen: string[] = [];
    for (let k = 0; k < s * 60; k++) {
      t.step(1 / 60);
      if (t.caption !== seen.at(-1)) seen.push(t.caption);
    }
    return seen;
  };
  it('隠れた面・深度の記録・比較の順に説明し、ふだんの画面へ戻って止まる', () => {
    const t = new Tour();
    t.play();
    expect(run(t, 30)).toEqual([
      '',
      '光源の位置へ移動中',
      '隠れた面が影になる',
      '光源からの深度を記録',
      '画面の視点へ移動中',
      '記録した深度より奥の面が影',
      '',
    ]);
    expect([t.on, t.t, t.show, t.fade]).toEqual([false, 0, '0', [0, 0]]);
    expect(t.step(1 / 60)).toBe(false);
    expect(ORDER.at(-1)).toMatchObject({ at: 'cam', show: '0' });
  });
  it('止めると次の段へ進まない。飛ばすとすぐに着く', () => {
    const t = new Tour();
    t.play();
    run(t, 5);
    t.stop();
    run(t, 10);
    expect([t.at, t.t]).toEqual(['light', 1]);
    t.at = 'cam';
    t.show = '2';
    t.jump();
    expect([t.t, t.fade, t.moving]).toEqual([0, [0, 1], false]);
  });
});

describe('場面の形', () => {
  it('面の表の向きが、頂点の法線とそろう', () => {
    const T: Record<string, Mesh> = {
      棒: new Mesh().rod([0, 0, 0], [0.3, 1, 0.2], 0.1, 0.06, 10, 3),
      箱: new Mesh().box([0, 0, 0], [0.5, 0.2, 0.1]),
      角材: new Mesh().beam([0, 0, 0], [1, 1, 0], 0.1, 0.2),
      球: new Mesh().ball([0, 0, 0], 1),
      地面: new Mesh().ground(0, 1, 4, 0.3),
    };
    for (const [name, m] of Object.entries(T)) {
      const at = (k: number, o: number): V3 => [m.v[k * 12 + o], m.v[k * 12 + o + 1], m.v[k * 12 + o + 2]];
      for (let k = 0; k < m.i.length; k += 3) {
        const [a, b, c] = [m.i[k], m.i[k + 1], m.i[k + 2]];
        const f = cross(sub(at(b, 0), at(a, 0)), sub(at(c, 0), at(a, 0)));
        /* 球の端では面がつぶれて向きがない */
        if (Math.hypot(...f) > 1e-9) expect(dot(f, at(a, 3)), name).toBeGreaterThan(0);
      }
    }
  });
});

describe('場面と見どころ', () => {
  it('どの場面も形を組め、材質の番号と影を落とす範囲が正しい', () => {
    for (const s of SCENES) {
      const m = s.build();
      const n = m.v.length / 12;
      expect(Number.isInteger(n)).toBe(true);
      expect(m.v.every(Number.isFinite)).toBe(true);
      expect(m.i.length % 3).toBe(0);
      expect(m.cast % 3).toBe(0);
      expect(m.cast).toBeLessThanOrEqual(m.i.length);
      expect(m.i.every((k) => k < n)).toBe(true);
      expect(m.tex.length).toBeLessThanOrEqual(8);
      for (let k = 11; k < m.v.length; k += 12)
        if (m.v[k] < 8 && m.v[k] >= m.tex.length) throw new Error(`${s.id}: 材質 ${m.v[k]}`);
    }
  });
  it('見どころの値は、どの場面でも選べる値の中にある', () => {
    for (const s of SCENES)
      for (const c of CASES) {
        const o = caseOpt(c.v, s);
        expect(RES.list).toContain(o.res);
        expect(BIAS.list).toContain(o.bias);
        expect(KERN.list).toContain(o.kern);
      }
    /* 開いたときの値は、HTML に出した既定値と同じ（描き始めに値が動かない） */
    const o = caseOpt('jag', SCENES[0]);
    expect([o.res, o.bias, o.slope, o.filter, o.kern]).toEqual([RES.v, BIAS.v, true, 0, KERN.v]);
  });
  it('長さをメートルに直し、光源の大きさは種類に合わせる', () => {
    const v = { res: 256, bias: 5, kern: 3, el: 40, az: 0, sun: 0.53, bulb: 6 };
    expect(optOf(v, true, 2, false)).toEqual({ n: 256, bias: 0.05, slope: 1, filter: 2, kern: 3, size: 0.53 });
    expect(optOf(v, false, 0, true).size).toBeCloseTo(0.06);
  });
  it('しくみの文は、読点のない短い 1 文にする', () => {
    for (const { p } of STEPS) {
      expect(p).toMatch(/^[^、。]+。$/);
      expect(p.length).toBeGreaterThanOrEqual(25);
      expect(p.length).toBeLessThanOrEqual(45);
    }
  });
});
