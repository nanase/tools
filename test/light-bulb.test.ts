import { describe, expect, it } from 'vitest';
import { Atoms, flux, GAP, UNIT } from '../src/tools/light-bulb/atoms';
import { layout, uOf, xOf } from '../src/tools/light-bulb/bench';
import { Camera, reach } from '../src/tools/light-bulb/camera';
import { Filament } from '../src/tools/light-bulb/filament';
import { KINDS, LAMPS } from '../src/tools/light-bulb/lamp';
import { visible } from '../src/tools/light-bulb/light';
import { box, poseAt, spotsAt, strip } from '../src/tools/light-bulb/marks';
import { clearOf } from '../src/tools/light-bulb/prism';
import { readout } from '../src/tools/light-bulb/readout';
import { shapeOf } from '../src/tools/light-bulb/shape';
import { ENDS, placeOf, reading, waveAt } from '../src/tools/light-bulb/spectrum';
import { State } from '../src/tools/light-bulb/state';
import { ground, surfaceSpots } from '../src/tools/light-bulb/surface';
import { MELT, T0 } from '../src/tools/light-bulb/tungsten';
import { PRISM_NOTES, ZOOM_NOTES } from '../src/tools/light-bulb/words';
import { lookAt } from '../src/tools/light-bulb/zoom';

describe('フィラメント', () => {
  /* 電球・封入ガス・電圧・温度 [℃]・光束 [lm]・電力 [W]・可視光 [%] */
  const CASES = [
    ['home', true, 40, 1687, 20.0, 13.1, 1.4],
    ['home', true, 80, 2277, 388, 38.2, 6.4],
    ['home', true, 100, 2499, 857, 54.0, 9.3],
    ['home', true, 110, 2599, 1180, 62.6, 10.7],
    ['home', false, 40, 1806, 41.4, 12.2, 2.0],
    ['home', false, 100, 2570, 1076, 52.4, 10.2],
    ['mini', false, 1.5, 1971, 0.863, 0.355, 3.2],
    ['mini', false, 2.5, 2384, 6.56, 0.754, 7.7],
    ['mini', false, 3, 2541, 12.3, 0.99, 9.8],
  ] as const;
  it.each(CASES)('%s・ガス %s・%s V で落ち着いた値', (kind, gas, v, T, lm, W, vis) => {
    const F = new Filament(LAMPS[kind], gas).settle(v);
    expect(Math.abs(F.mid - 273 - T)).toBeLessThan(1.5);
    expect(Math.abs(F.budget().lm / lm - 1)).toBeLessThan(0.01);
    expect(Math.abs((v * F.i) / W - 1)).toBeLessThan(0.01);
    expect(Math.abs(visible(F.mid) * 100 - vis)).toBeLessThan(0.1);
  });
  it('冷えたときの抵抗', () => {
    expect(new Filament(LAMPS.home, true).r).toBeCloseTo(12.27, 1);
    expect(new Filament(LAMPS.mini, false).r).toBeCloseTo(0.765, 2);
  });
  it('落ち着いたとき、電力と出ていく熱が釣り合う', () => {
    for (const kind of KINDS)
      for (const gas of [true, false]) {
        const { volts } = LAMPS[kind];
        const F = new Filament(LAMPS[kind], gas).settle(volts);
        const { rad, gas: lost, end } = F.budget();
        expect((rad + lost + end) / (volts * F.i)).toBeCloseTo(1, 2);
      }
  });
  it('家庭用電球のエネルギーの内訳が資料の割合と合う', () => {
    const F = new Filament(LAMPS.home, true).settle(100);
    const { gas, end, vis } = F.budget();
    const P = 100 * F.i;
    expect(Math.abs(gas / P - 0.135)).toBeLessThan(0.01);
    expect(Math.abs(end / P - 0.012)).toBeLessThan(0.01);
    expect(Math.abs(vis / P - 0.075)).toBeLessThan(0.005);
  });
  it('電圧と光束の関係が、資料の指数 3.38 と合う', () => {
    const lm = (v: number): number => new Filament(LAMPS.home, true).settle(v).budget().lm;
    expect(Math.abs(Math.log(lm(110) / lm(100)) / Math.log(1.1) - 3.38)).toBeLessThan(0.1);
  });
  it('封入ガスがあると温度が下がる', () => {
    for (const kind of KINDS) {
      const at = (gas: boolean): number => new Filament(LAMPS[kind], gas).settle(LAMPS[kind].volts).mid;
      expect(at(true)).toBeLessThan(at(false));
    }
  });
  it('選べる最大の電圧でも、融点に届かない', () => {
    for (const kind of KINDS)
      for (const gas of [true, false])
        expect(new Filament(LAMPS[kind], gas).settle(LAMPS[kind].max).peak).toBeLessThan(MELT);
  });
  it('両端は中央より温度が低い', () => {
    const F = new Filament(LAMPS.mini, false).settle(2.5);
    expect(F.at(0.01)).toBeLessThan(F.at(0.1));
    expect(F.at(0.1)).toBeLessThan(F.at(0.5));
    expect(F.at(0.5)).toBeCloseTo(F.mid, 0);
  });
  it('0 V では室温に戻る', () => {
    const F = new Filament(LAMPS.home, true).settle(100).settle(0);
    expect(F.mid).toBe(T0);
    expect(F.budget().lm).toBeCloseTo(0, 6);
  });
  it('つけてから約 0.1 秒で 90% の明るさになる', () => {
    const goal = new Filament(LAMPS.home, true).settle(100).budget().lm * 0.9;
    const F = new Filament(LAMPS.home, true);
    let t = 0;
    while (F.budget().lm < goal && t < 1) {
      F.step(100, 0.001);
      t += 0.001;
    }
    expect(t).toBeGreaterThan(0.05);
    expect(t).toBeLessThan(0.2);
  });
});

describe('2 つの図で共通の状態', () => {
  const run = (st: State, still = false): number => {
    let n = 0;
    while (st.step(1 / 60, still) && n < 6000) n++;
    return n;
  };
  it('開いた直後は家庭用電球・100 V・アルゴンで、落ち着いている', () => {
    const st = new State();
    expect(st.step(1 / 60, false)).toBe(false);
    expect(readout(st)).toMatchObject({
      volt: '100 V',
      temp: '2,500 ℃',
      lumen: '857 lm',
      power: '54 W',
      vis: '9.3 %',
      ir: '90.7 %',
    });
  });
  it('種類を替えると、電圧と封入ガスがその電球の標準に戻る', () => {
    const st = new State();
    st.set(40);
    st.fill(false);
    st.pick('mini');
    expect([st.volt, st.gas, st.usual]).toEqual([2.5, false, true]);
    expect(readout(st).volt).toBe('2.5 V');
    st.pick('home');
    expect([st.volt, st.gas, st.usual]).toEqual([100, true, true]);
  });
  it('封入ガスを替えた直後は同じ温度で、そこから変わる', () => {
    const st = new State();
    const was = st.F.mid;
    st.fill(false);
    expect(st.F.mid).toBe(was);
    expect(readout(st).power).toBe('54 W');
    expect(st.usual).toBe(false);
    expect(run(st)).toBeGreaterThan(3);
    expect(st.F.mid).toBeGreaterThan(was + 50);
  });
  it('動きを減らす設定では、1 回で落ち着く', () => {
    const [a, b] = [new State(), new State()];
    for (const st of [a, b]) st.set(60);
    expect(run(a, true)).toBe(0);
    run(b);
    expect(Math.abs(a.F.mid - b.F.mid)).toBeLessThan(1);
  });
  it('光らない温度では、割合を表示しない', () => {
    const st = new State();
    st.set(0);
    st.step(1 / 60, true);
    expect(readout(st)).toMatchObject({ temp: '20 ℃', lumen: '0 lm', power: '0.00 W', vis: '—', ir: '—', share: 0 });
  });
});

describe('スペクトル', () => {
  it('位置と波長が互いに戻る', () => {
    expect(placeOf(ENDS[0])).toBe(0);
    expect(placeOf(ENDS[1])).toBe(1);
    for (const nm of [400, 550, 700, 1050, 2000]) expect(Math.abs(waveAt(placeOf(nm)) - nm)).toBeLessThan(2);
  });
  it('温度計の初めの値', () => {
    const { mid } = new Filament(LAMPS.home, true).settle(100);
    const t = [460, 630, 1050].map((nm) => reading(placeOf(nm), mid));
    for (const [i, want] of [20.1, 21.4, 25.9].entries()) expect(Math.abs(t[i] - want)).toBeLessThan(0.06);
  });
  it('温度計の温度が最も高いのは赤の外側', () => {
    const u = Array.from({ length: 201 }, (_, i) => i / 200);
    const top = u.reduce((a, b) => (reading(b, 2772) > reading(a, 2772) ? b : a));
    expect(waveAt(top)).toBeGreaterThan(900);
    expect(waveAt(top)).toBeLessThan(1200);
  });
  it('温度計の目印は、赤外線の目印を避ける', () => {
    expect(clearOf(100, 300)).toBe(100);
    for (const x of [280, 300, 320]) expect(Math.abs(clearOf(x, 300) - 300)).toBeGreaterThanOrEqual(26);
    expect(clearOf(290, 300)).toBeLessThan(300);
    expect(clearOf(310, 300)).toBeGreaterThan(300);
  });
  it.each([286, 378, 1147])('幅 %i でも、光が当たる範囲が図の中に収まる', (w) => {
    const b = layout({ x: 0, y: 0, w, h: 440 });
    expect(b.x0).toBeGreaterThan(b.prism);
    expect(b.x1).toBeLessThan(w);
    expect(uOf(b, xOf(b, 0.3))).toBeCloseTo(0.3, 6);
    expect(uOf(b, -99)).toBe(0);
  });
});

describe('表面の原子', () => {
  it('原子の間隔は約 0.27 nm', () => {
    expect(UNIT * GAP * 1e6).toBeCloseTo(0.274, 3);
  });
  it('封入ガスがあるときだけアルゴンがある', () => {
    expect(new Atoms(true).list).toHaveLength(46);
    expect(new Atoms(false).list).toHaveLength(0);
  });
  it('飛び出す頻度は温度とともに増え、上限で止まる', () => {
    expect(flux('home', 2000)).toBeLessThan(flux('home', 2772));
    expect(flux('home', 3600)).toBe(5);
  });
  it('止めて見せるときも、飛び出した原子が 1 個ある', () => {
    for (const gas of [true, false])
      for (let i = 0; i < 20; i++) {
        const a = new Atoms(gas);
        a.still(2772, flux('home', 2772));
        expect(a.flying()).toBeDefined();
        const n = a.time;
        a.still(2772, flux('home', 2772));
        expect(a.time).toBe(n);
      }
  });
  it('冷えているときは、飛び出した原子を残さない', () => {
    const a = new Atoms(true);
    a.still(2772, 1.5);
    a.still(600, flux('home', 600));
    expect(a.flying()).toBeUndefined();
    expect(a.list).toHaveLength(46);
  });
  it('長く動かしても、原子が増え続けない', () => {
    const a = new Atoms(true);
    for (let i = 0; i < 3600; i++) a.step(1 / 60, 2772, 5);
    expect(a.list.length).toBeLessThan(200);
    expect(a.list.every((p) => Number.isFinite(p.x + p.y))).toBe(true);
  });
});

describe('拡大の図', () => {
  const A = { x: 0, y: 0, w: 1147, h: 540 };
  const turn = { yaw: 0.35, pitch: 0.1 };
  const aim = (kind: (typeof KINDS)[number], z: number, area = A): Camera => {
    const cam = new Camera();
    cam.aim(poseAt(kind, z, turn, area, area.h), area.w, area.h, [0, 0], shapeOf(kind).h * 4);
    return cam;
  };
  it('拡大するほど、見る点に近づく', () => {
    for (const kind of KINDS) {
      let last = Number.POSITIVE_INFINITY;
      for (let z = 0; z <= 3; z += 0.1) {
        const { dist } = poseAt(kind, z, turn, A, A.h);
        expect(dist).toBeLessThan(last);
        last = dist;
      }
    }
  });
  it('「全体」で電球の上端と下端が図に入る', () => {
    for (const kind of KINDS)
      for (const area of [A, { ...A, w: 378, h: 460 }]) {
        const cam = aim(kind, 0, area);
        for (const y of [0, shapeOf(kind).h]) {
          const p = cam.px([0, y, 0]);
          expect(p[1]).toBeGreaterThan(0);
          expect(p[1]).toBeLessThan(area.h);
        }
      }
  });
  it('見る点は図の中央に来て、縮尺が画面の長さと合う', () => {
    const pose = poseAt('home', 1, turn, A, A.h);
    const cam = aim('home', 1);
    const [x, y] = cam.px(pose.to);
    expect(x).toBeCloseTo(A.w / 2, 3);
    expect(y).toBeCloseTo(A.h / 2, 3);
    const [ax] = cam.axes;
    const q = cam.px([pose.to[0] + ax[0] * 0.1, pose.to[1] + ax[1] * 0.1, pose.to[2] + ax[2] * 0.1]);
    expect(Math.hypot(q[0] - x, q[1] - y)).toBeCloseTo(cam.scale(pose.to) * 0.1, 2);
  });
  it('幅に合わせた距離は、狭い図ほど長い', () => {
    expect(reach(10, 1, 0.5)).toBeGreaterThan(reach(10, 1, 2));
  });
  it('段ごとの名前が、解説とちょうど対応する', () => {
    for (const kind of KINDS)
      for (const n of [0, 1, 2]) {
        const ids = new Set(spotsAt(n, kind, aim(kind, n), A).map((s) => s.id));
        expect([...ids].sort()).toEqual(ZOOM_NOTES[kind][n].map((q) => q.id).sort());
      }
  });
  it('名前の位置は図の中にある', () => {
    for (const kind of KINDS)
      for (const area of [A, { ...A, w: 378, h: 460 }, { ...A, w: 378, h: 300 }])
        for (const n of [0, 1, 2])
          for (const { at } of spotsAt(n, kind, aim(kind, n, area), area)) {
            if (!at) continue;
            expect(at[0]).toBeGreaterThanOrEqual(0);
            expect(at[0]).toBeLessThanOrEqual(area.w);
            expect(at[1]).toBeGreaterThan(0);
            expect(at[1]).toBeLessThan(area.h);
          }
  });
  it('解説の目印のボタン（44 px 角）が重ならない', () => {
    for (const kind of KINDS)
      for (const area of [A, { ...A, w: 724, h: 480 }, { ...A, w: 378, h: 460 }, { ...A, w: 286, h: 460 }])
        for (const n of [0, 1, 2]) {
          const dots = spotsAt(n, kind, aim(kind, n, area), area).flatMap((s) =>
            s.dot ? [{ id: s.id, at: s.dot }] : [],
          );
          for (const [i, p] of dots.entries())
            for (const q of dots.slice(i + 1)) {
              const gap = Math.max(Math.abs(p.at[0] - q.at[0]), Math.abs(p.at[1] - q.at[1]));
              expect(gap, `${kind} ${area.w} ${n} ${p.id}-${q.id}`).toBeGreaterThanOrEqual(44);
            }
        }
  });
  it('表面の名前は、封入ガスの有無で変わる', () => {
    for (const gas of [true, false]) {
      const a = new Atoms(gas);
      a.height = 30;
      a.still(2772, 1.5);
      const ids = surfaceSpots(a, ground(1147, 540), 1147, 540, A).map((s) => s.id);
      expect(ids).toContain('surf');
      expect(ids).toContain('fly');
      if (!gas) expect(ids).not.toContain('gas');
    }
  });
  it('ガラスは「フィラメント」までに消える', () => {
    expect(lookAt('home', 0)).toMatchObject({ glass: 1, expo: 4.5, amb: 1 });
    expect(lookAt('home', 1).glass).toBe(0);
    expect(lookAt('home', 2).expo).toBeCloseTo(1.15, 6);
  });
  it('押せる範囲の形', () => {
    expect(box([10, 20], [0, 0], 2)).toEqual([
      [-2, -2],
      [12, -2],
      [12, 22],
      [-2, 22],
    ]);
    const s = strip(
      [
        [0, 0],
        [10, 0],
      ],
      3,
    );
    expect(s.map((p) => Math.abs(p[1]))).toEqual([3, 3, 3, 3]);
  });
});

describe('解説', () => {
  it('同じ段に同じ id がない', () => {
    for (const list of [...ZOOM_NOTES.home, ...ZOOM_NOTES.mini, PRISM_NOTES])
      expect(new Set(list.map((n) => n.id)).size).toBe(list.length);
  });
  it('豆電球では、アンカーとアルゴンの解説を出さない', () => {
    const ids = ZOOM_NOTES.mini.flat().map((n) => n.id);
    expect(ids).not.toContain('anchor');
    expect(ids).not.toContain('gas');
  });
});
