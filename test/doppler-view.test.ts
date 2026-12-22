import { describe, expect, it } from 'vitest';
import { Camera, UNITS } from '../src/tools/doppler/camera';
import { dragger } from '../src/tools/doppler/drag';
import { describe as describeHeard, hear, topFreq } from '../src/tools/doppler/heard';
import { emissions, vec } from '../src/tools/doppler/kin';
import { arrange, viewHalf } from '../src/tools/doppler/layout';
import { type KeyPos, Motion } from '../src/tools/doppler/motion';
import { pitchRGB, pitchSign } from '../src/tools/doppler/palette';
import { arrives, joins, pitchRange } from '../src/tools/doppler/record';
import { SIREN } from '../src/tools/doppler/sources';
import { emitted, type Settings, tones } from '../src/tools/doppler/state';
import { poseOf, VIEWS, Viewer } from '../src/tools/doppler/viewer';

const at = (o: Partial<{ xs: number; lx: number; ly: number; half: number }> = {}) => ({
  xs: 0,
  lx: 0,
  ly: 10,
  half: UNITS,
  ...o,
});
const base: Settings = {
  src: 'siren',
  v: 30,
  u: 0,
  dist: 10,
  tone: 1000,
  temp: 20,
  rh: 50,
  absorb: true,
  ground: true,
};

describe('夜の道の配置', () => {
  it('車は左側通行: 右へ走る車の車線は、道の中央より奥にある', () => {
    for (const src of ['siren', 'engine', 'tone'] as const)
      for (const narrow of [false, true])
        for (const ly of [10, -10]) {
          const p = arrange(src, narrow, at({ ly }));
          /* 奥の車線は中央 − 道幅の半分 〜 中央。車はその真ん中を通る */
          expect(p.shift - p.half / 2).toBeCloseTo(0, 12);
          expect(p.car[1]).toBe(0);
        }
  });
  it('電車は線路の中央を走る', () => {
    const p = arrange('horn', false, at());
    expect(p.rail).toBe(true);
    expect(p.shift).toBe(0);
  });
  it('聞き手は、縮尺が小さくても道の外に立つ', () => {
    for (const src of ['siren', 'horn'] as const)
      for (const narrow of [false, true])
        for (const ly of [1, -1, 10, -10, 80, -80]) {
          const p = arrange(src, narrow, at({ ly, half: 1500 })),
            [, y] = p.man;
          expect(Math.sign(y)).toBe(Math.sign(ly));
          expect(Math.abs(y - p.shift)).toBeGreaterThan(p.half);
        }
  });
  it('入る所では、聞き手の位置を縮尺どおりにする', () => {
    const p = arrange('siren', false, at({ lx: 20, ly: 40, half: 110 }));
    expect(p.man[0]).toBeCloseTo(10, 9);
    expect(p.man[1]).toBeCloseTo(20, 9);
  });
  it('図の範囲は、遠い聞き手と速い音源が入る広さになる', () => {
    expect(viewHalf(false, 20, 10)).toBe(UNITS);
    expect(viewHalf(false, 20, -80)).toBeGreaterThan(160);
    expect(viewHalf(true, 500, 10)).toBe(1250);
  });
});

describe('視点', () => {
  const cam = new Camera();
  cam.aim({ az: -0.5, el: 0.5, d: 100, fov: 0.6, at: [3, -2, 4] }, 1000, 480);
  it('注視点は図の中央に来る', () => {
    const p = cam.project([3, -2, 4]);
    expect(p.x).toBeCloseTo(500, 6);
    expect(p.y).toBeCloseTo(240, 6);
  });
  it('地面の点を図へ移して戻すと、元の点になる', () => {
    for (const [x, y] of [
      [0, 0],
      [-30, 12],
      [40, -8],
    ]) {
      const p = cam.project([x, y, 0]),
        g = cam.ground(p.x, p.y);
      expect(g?.[0]).toBeCloseTo(x, 6);
      expect(g?.[1]).toBeCloseTo(y, 6);
    }
  });
  it('空は地面にならず、後ろの点は描かない', () => {
    const low = new Camera();
    low.aim({ az: 0, el: 0.05, d: 50, fov: 0.6, at: [0, 0, 5] }, 1000, 480);
    expect(low.ground(500, 0)).toBeNull();
    expect(low.project([0, 200, 0]).scale).toBe(0);
    expect(low.bearing([0, 200, 0]).ahead).toBeLessThan(0);
  });

  const viewer = (still = false) => new Viewer({ narrow: () => false, rail: () => false, still: () => still });
  const place = arrange('siren', false, at({ xs: -20 }));
  const run = (v: Viewer, s: number) => {
    for (let t = 0; t < s; t += 0.02) v.step(0.02);
  };
  it('どの視点へも 2 秒で移り終わり、その向きから見る', () => {
    const v = viewer();
    for (const [k] of VIEWS) {
      v.go(k);
      run(v, 2);
      if (k === 'eye') continue;
      const p = poseOf(k, false, false);
      expect(v.el).toBeCloseTo(p.el, 9);
      expect(Math.cos(v.shot(place, 2).az)).toBeCloseTo(Math.cos((p.az * Math.PI) / 180), 6);
    }
  });
  it('聞き手の目では、頭の所から音源を見る', () => {
    const v = viewer();
    v.go('eye');
    run(v, 2);
    const c = new Camera();
    c.aim(v.shot(place, 2), 1000, 480);
    expect(Math.hypot(c.eye[0] - place.man[0], c.eye[1] - place.man[1])).toBeLessThan(0.1);
    expect(c.project(place.car).x).toBeCloseTo(500, 0);
  });
  it('動きを減らす設定では、すぐに移る', () => {
    const v = viewer(true);
    v.go('top');
    expect(v.el).toBe(90);
  });
  it('回すと決まった視点から外れ、仰角は地面の下へ行かない', () => {
    const v = viewer();
    v.turn(10, -500);
    expect(v.key).toBeNull();
    expect(v.el).toBe(1);
    v.turn(0, 500);
    expect(v.el).toBe(90);
  });
  it('拡大は範囲に収まる', () => {
    const v = viewer();
    for (let i = 0; i < 20; i++) v.zoom(0.5, true);
    expect(v.dist).toBe(0.45);
    for (let i = 0; i < 20; i++) v.zoom(2, true);
    expect(v.dist).toBe(2.6);
  });
});

describe('音源と聞き手の動き', () => {
  const make = (speed = { v: 30, u: 0 }) => {
    let t = 0;
    const sent: KeyPos[] = [],
      m = new Motion(
        () => t,
        () => speed,
        (k) => sent.push(k),
        10,
      );
    m.setHalf(55);
    m.restart();
    return { m, sent, to: (x: number) => (t = x) };
  };
  it('設定の速さで進み、右の端の外まで行くと左の外から現れる', () => {
    const { m, to } = make();
    m.tick();
    const x0 = m.xs;
    to(1);
    m.tick();
    expect(m.xs - x0).toBeCloseTo(30, 9);
    let jumps = 0;
    for (let t = 1; t < 12; t += 0.05) {
      to(t);
      if (m.tick()) {
        jumps++;
        expect(m.xs).toBeLessThan(-55);
      }
    }
    expect(jumps).toBeGreaterThan(0);
  });
  it('折り返しは、起きる前に 1 回だけ音へ送る', () => {
    const { m, sent, to } = make();
    for (let t = 0; t < 8; t += 0.02) {
      to(t);
      m.schedule();
      m.tick();
    }
    const pre = sent.filter((k) => k.pre);
    expect(pre).toHaveLength(1);
    expect(pre[0]).toMatchObject({ jump: true, cut: true });
  });
  it('波面は出た所を中心に、前で詰まり後ろで開く', () => {
    const { m, to } = make({ v: 100, u: 0 });
    for (let t = 0; t < 1.2; t += 0.01) {
      to(t);
      m.tick();
    }
    const [a, b] = m.waves(340).slice(2);
    expect(b.r).toBeGreaterThan(a.r);
    const front = b.x + b.r - (a.x + a.r),
      back = a.x - a.r - (b.x - b.r);
    expect(front / back).toBeCloseTo((340 - 100) / (340 + 100), 2);
  });
  it('つかんでいる間は止まり、聞き手は反対側へも移せる', () => {
    const { m, to } = make();
    m.held = 'ear';
    m.restart();
    m.dragTo(5, -3);
    to(1);
    m.tick();
    expect([m.lx, m.ly]).toEqual([5, -3]);
    m.dragTo(5, 500);
    expect(m.ly).toBe(80);
    m.held = 'src';
    m.restart();
    expect(m.v).toBe(0);
  });
});

describe('いま聞こえる音', () => {
  const heard = (dx: number, s: Settings = base) =>
    hear(s, emissions(vec(dx, 0), vec(s.v, 0), vec(0, s.dist), vec(0, 0), 343), 0.1);
  it('サイレンは 0.65 秒ごとにピーとポーが替わる', () => {
    expect(emitted(base, 0.1)).toEqual([SIREN.hi]);
    expect(emitted(base, SIREN.half + 0.1)).toEqual([SIREN.lo]);
    expect(emitted(base, -0.1)).toEqual([SIREN.lo]);
    expect(tones(base)).toEqual([SIREN.lo, SIREN.hi]);
  });
  it('近づくときは高い、遠ざかるときは低いと書く', () => {
    const tone: Settings = { ...base, src: 'tone' };
    expect(describeHeard(heard(-200, tone))).toEqual({ text: '元の音（1000 Hz）より 9.6 % 高い', sign: 1 });
    expect(describeHeard(heard(200, tone)).text).toMatch(/低い$/);
    expect(topFreq(heard(-200, tone)[0])).toBe('1096');
  });
  it('音速を超えると、届く前と 2 つ重なる間を書き分ける', () => {
    const fast: Settings = { ...base, v: 600 };
    expect(describeHeard(heard(-200, fast)).text).toBe('まだ届いていない');
    expect(describeHeard(heard(200, fast)).text).toBe('2 つの音が重なっている');
  });
  it('高い音は青、低い音は橙に寄せ、逆回しの音は高さで決める', () => {
    const [r, , b] = pitchRGB(1),
      [r2, , b2] = pitchRGB(-1);
    expect(b).toBeGreaterThan(r);
    expect(r2).toBeGreaterThan(b2);
    expect([pitchSign(-2), pitchSign(1), pitchSign(0.5)]).toEqual([1, 0, -1]);
  });
});

describe('聞こえた音の記録', () => {
  const step = (t: number, n: number, cut = false) => ({ t, cut, sounds: Array(n).fill(0) });
  it('縦の範囲に、聞き手も動くときの音の高さが入る', () => {
    const c = 343;
    for (const v of [10, 28, 83, 250])
      for (const u of [-83, -17, 0, 17, 83]) {
        const [lo, hi] = pitchRange([1000], v / c, u / c);
        for (const dx of [-1000, 1000]) {
          const [e] = emissions(vec(dx, 0), vec(v, 0), vec(0, 10), vec(u, 0), c),
            f = 1000 * e.ratio;
          expect(f).toBeGreaterThan(lo);
          expect(f).toBeLessThan(hi);
        }
      }
  });
  it('無音から 2 つの音へ変わった所を、マッハコーンが届いた所とする', () => {
    expect(arrives(step(1, 0), step(1.02, 2), 1.5)).toBe(true);
    expect(arrives(step(1, 0), step(1.02, 2, true), 1.5)).toBe(false);
    expect(arrives(step(1, 2), step(1.02, 2), 1.5)).toBe(false);
    expect(arrives(step(1, 0), step(1.02, 1), 0.9)).toBe(false);
  });
  it('間が空いた所と、音源が左へ戻った所はつながない', () => {
    expect(joins(step(1, 1), step(1.02, 1))).toBe(true);
    expect(joins(step(1, 1), step(5, 1))).toBe(false);
    expect(joins(step(1, 1), step(1.02, 1, true))).toBe(false);
    expect(joins(step(1, 1), step(1.02, 2))).toBe(false);
  });
});

describe('つかんで動かす量', () => {
  const look = (az: number, el: number) => {
    const c = new Camera();
    c.aim({ az, el, d: 120, fov: 0.6, at: [0, 0, 0] }, 1000, 480);
    return c;
  };
  it('動かさなければ、道の外へずらして描いた聞き手の距離も変わらない', () => {
    const p = arrange('siren', false, at({ half: 1000 })),
      c = look(-0.5, 0.5),
      { x, y } = c.project(p.man),
      to = dragger(c, [x, y], { at: p.man, start: [0, 10], unit: p.unit, flat: false });
    expect(to([x, y])).toEqual([0, 10]);
  });
  it('地面の上を動いた分だけ動く', () => {
    const c = look(-0.5, 0.5),
      a = c.project([0, 5, 0]),
      b = c.project([10, 9, 0]),
      [x, y] = dragger(c, [a.x, a.y], { at: [0, 5, 0], start: [0, 10], unit: 0.5, flat: false })([b.x, b.y]);
    expect(x).toBeCloseTo(20, 6);
    expect(y).toBeCloseTo(18, 6);
  });
  it('水平に見ているときは道に沿って動き、裏側から見ても指の向きに動く', () => {
    for (const az of [0, Math.PI]) {
      const c = look(az, 0.02),
        a = c.project([0, 0, 0]),
        to = dragger(c, [a.x, a.y], { at: [0, 0, 0], start: [0, 10], unit: 1, flat: true }),
        [x, y] = to([a.x + 50, a.y + 30]);
      expect(y).toBe(10);
      expect(c.project([x, 0, 0]).x).toBeCloseTo(a.x + 50, 4);
    }
    const c = look(Math.PI / 2, 0.02);
    expect(dragger(c, [500, 240], { at: [0, 0, 0], start: [3, 10], unit: 1, flat: true })([600, 240])).toEqual([3, 10]);
  });
});
