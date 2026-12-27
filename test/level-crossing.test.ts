/** 踏切の遮断機の動き: 列車が通る間は踏切に誰も残らないこと、「もしも」が無事に終わること、視点が物の中へ入らないこと */

import { describe, expect, it, vi } from 'vitest';
import { Camera, clearTo, overTrack } from '../src/tools/level-crossing/camera';
import { INFOS, VIEWS, viewsOf } from '../src/tools/level-crossing/catalog';
import { DIM, END, LEN, OPEN, START } from '../src/tools/level-crossing/dims';
import { JOINT, poleM, SIDE } from '../src/tools/level-crossing/gate';
import { sensor, track, trackside, wires } from '../src/tools/level-crossing/ground';
import { apply, clamp, mul, type V3 } from '../src/tools/level-crossing/math';
import { Mesh } from '../src/tools/level-crossing/mesh';
import { DEVICES, type Dev, GATES } from '../src/tools/level-crossing/places';
import { say } from '../src/tools/level-crossing/say';
import { Shots } from '../src/tools/level-crossing/shots';
import { isCar, Sim, type Story } from '../src/tools/level-crossing/sim';
import { bell, thump } from '../src/tools/level-crossing/sound';
import { STEPS } from '../src/tools/level-crossing/steps';
import { type Solid, town } from '../src/tools/level-crossing/town';

const DT = 1 / 60;
/** 線路の上にかかっている長さ。道は y の向きに渡る */
const TRACK = DIM.track + 1.5;
const { solids } = town();

/** 列車の前後の端。道の中（|x| が道の半分以内）にいるか */
const passing = (s: Sim): boolean => s.trains.some((q) => q.s > -DIM.road - 1 && q.s - LEN < DIM.road + 1);
/** 線路にかかっている車・人の数 */
const onTrack = (s: Sim): number =>
  s.movers.filter((m) => m.s > -TRACK && m.s - m.len < TRACK).length +
  s.actors.filter((a) => Math.abs(a.at[1]) < TRACK).length;

describe('ふだんの踏切', () => {
  it('警報から 15 秒ほどで閉じ、35 秒で列車が来て、通過すると上がる', () => {
    const s = new Sim();
    let bad = 0,
      laps = 0,
      from = -1,
      shut = -1;
    const shutAt: number[] = [],
      comeAt: number[] = [];
    for (let i = 0; i < 60 * 60 * 14; i++) {
      s.tick(DT);
      const t = i * DT;
      if (s.alarm === 0) {
        from = t;
        shut = -1;
      }
      if (from >= 0 && shut < 0 && s.th === 0) {
        shut = t;
        shutAt.push(t - from);
      }
      if (from >= 0 && s.trains.some((q) => q.s > 0 && q.s < 0.5) && comeAt.length <= laps) comeAt.push(t - from);
      if (from >= 0 && s.alarm < 0 && s.th === OPEN) {
        laps++;
        from = -1;
      }
      if (passing(s) && (onTrack(s) || s.th > 0)) bad++;
      s.events.length = 0;
      s.hits.length = 0;
    }
    expect(bad).toBe(0);
    expect(laps).toBeGreaterThan(8);
    for (const v of shutAt) {
      expect(v).toBeGreaterThan(14);
      expect(v).toBeLessThan(15.5);
    }
    for (const v of comeAt) expect(v).toBeGreaterThan(34);
  }, 60000);

  it('車も人も重ならない', () => {
    const s = new Sim();
    let worst = 9;
    for (let i = 0; i < 60 * 60 * 4; i++) {
      s.tick(DT);
      s.hits.length = 0;
      const cars = s.movers.filter((m) => isCar(m.kind));
      for (const a of cars)
        for (const b of cars) if (a !== b && a.d === b.d && a.s > b.s) worst = Math.min(worst, a.s - a.len - b.s);
    }
    expect(worst).toBeGreaterThan(0.3);
  }, 30000);

  it('いつ次の列車を呼んでも、通る車と人の上で遮断かんは 2 m より高い', () => {
    const s = new Sim();
    let low = 99,
      calls = 0,
      idle = 0;
    for (let i = 0; i < 60 * 60 * 40; i++) {
      /* 上がり始めから上がりきるまでと、並んだ人が歩き出したあとへ、呼ぶ時をずらす */
      const k = (calls * 0.37) % 1;
      idle = s.alarm < 0 && s.th > OPEN * (0.2 + 0.8 * k) && s.canCall() ? idle + DT : 0;
      if (idle > k * 2) {
        s.call();
        calls++;
      }
      s.tick(DT);
      s.hits.length = 0;
      s.events.length = 0;
      if (s.th > 1.45) continue;
      for (const m of s.movers)
        for (const g of [-1, 1]) {
          const len = isCar(m.kind) ? m.len : 0;
          if (m.s < g * DIM.gate - 0.4 || m.s - len > g * DIM.gate + 0.4) continue;
          /* 遮断かんの付け根から、車や人の近い側までの長さ */
          const from = DIM.hingeX - g * m.d * m.x - (isCar(m.kind) ? 0.85 : 0.25);
          low = Math.min(low, DIM.hingeZ + from * Math.tan(s.th));
        }
    }
    expect(calls).toBeGreaterThan(50);
    expect(low).toBeGreaterThan(2);
  }, 30000);

  it('上がる途中で次の列車が来ると、待たずに下ろし直す', () => {
    const s = new Sim();
    s.call();
    let i = 0;
    while (!(i > 600 && s.alarm < 0 && s.canCall()) && i++ < 60 * 90) s.tick(DT);
    expect(s.th).toBeLessThan(OPEN - 0.2);
    s.call();
    let top = 0;
    for (let k = 0; k < 60 * 30 && !s.trains.some((q) => q.s > -30 && q.s < 0); k++) {
      s.tick(DT);
      if (s.alarm > 0 && s.th > 0 && s.alarm < 6) top = Math.max(top, s.alarm);
    }
    expect(s.th).toBe(0);
    expect(top).toBeGreaterThan(0);
  });
  it('電源を切ると遮断かんが下り、入れると上がる', () => {
    const s = new Sim();
    s.power = false;
    for (let i = 0; i < 60 * 10; i++) s.tick(DT);
    expect(s.th).toBe(0);
    expect(s.motor).toBe(false);
    s.power = true;
    for (let i = 0; i < 60 * 8; i++) s.tick(DT);
    expect(s.th).toBe(OPEN);
  });
});

describe('もしも', () => {
  const play = (k: Story, each: (s: Sim) => void): Sim => {
    const s = new Sim();
    s.start(k);
    for (let i = 0; i < 60 * 120 && !s.done; i++) {
      s.tick(DT);
      each(s);
      s.hits.length = 0;
    }
    return s;
  };
  it('閉じ込められた車は、列車が来る 5 秒以上前に外へ出る', () => {
    let left = -1;
    const s = play('escape', (q) => {
      if (passing(q)) expect(onTrack(q)).toBe(0);
      if (left < 0 && q.hero && q.hero.s - q.hero.len > DIM.gate) left = q.eta() ?? -1;
    });
    expect(s.done).toBe(true);
    expect(left).toBeGreaterThan(5);
  });
  it('列車は動けない車のはるか手前で止まり、車を外へ出してから、警笛を 2 回鳴らして通る', () => {
    let horns = 0,
      min = 1e9;
    const s = play('button', (q) => {
      horns += q.events.filter((e) => e === 'horn').length;
      q.events.length = 0;
      if (passing(q)) expect(onTrack(q)).toBe(0);
      if (q.hero && q.hero.s - q.hero.len < TRACK) min = Math.min(min, -q.trains[0].s);
      expect(q.actors.filter((a) => a.helmet).length).toBeLessThanOrEqual(3);
      expect(q.actors.filter((a) => !a.helmet).length).toBeLessThanOrEqual(1);
    });
    expect(s.done).toBe(true);
    expect(s.stopAt).toBeGreaterThan(200);
    expect(min).toBeGreaterThan(200);
    expect(horns).toBe(2);
  });
  it('どの段階にも文がある', () => {
    for (const k of ['escape', 'button'] as const)
      play(k, (q) => {
        if (q.step) expect(say(q, false, 0)[0]).not.toBe('');
      });
  });
});

describe('視点', () => {
  const inside = ([x, y, z]: V3, s: Solid): boolean =>
    s.r
      ? Math.hypot(x - s.at[0], y - s.at[1], z - s.at[2]) < s.r
      : [x, y, z].every((v, i) => Math.abs(v - s.at[i]) < s.half[i]);
  const clear = (key: string, eye: V3, at: V3): void => {
    expect(
      solids.filter((s) => inside(eye, s)),
      key,
    ).toEqual([]);
    const u = at.map((v, i) => v - eye[i]),
      d = Math.hypot(...u),
      way = u.map((v) => v / d) as unknown as V3;
    /* 手で回すときと同じ余白をとっても、視線をさえぎる物がない */
    expect(clearTo(eye, way, d, solids), key).toBeGreaterThan(d * 0.97);
  };
  it('決めた視点は木にも建物にも入らず、見る物も隠れない', () => {
    for (const [w, h] of [
      [1146, 660],
      [380, 720],
    ])
      for (const tale of [null, 'escape', 'button'] as const) {
        const s = new Sim(),
          q = new Shots(s);
        [q.w, q.h] = [w, h];
        if (tale) s.start(tale);
        else s.call();
        const seen = new Set<string>();
        for (let i = 0; i < 60 * 80; i++) {
          s.tick(DT);
          s.hits.length = 0;
          for (const xray of tale ? [false] : [false, true]) {
            q.xray = xray;
            for (const v of viewsOf(!!tale, xray)) {
              q.choose(v);
              const { key, cam, train } = q.want();
              if (seen.has(key) || train >= 0) continue;
              seen.add(key);
              clear(key, cam.eye, cam.at);
            }
          }
        }
        expect(seen.size).toBeGreaterThan(3);
        if (tale) continue;
        for (const d of Object.keys(DEVICES)) {
          q.sel = d as Dev;
          const { cam } = q.want();
          clear(d, cam.eye, cam.at);
        }
      }
  }, 60000);
  it('手で回しても、木・建物・列車の中へ入らない', () => {
    const c = new Camera(solids, false),
      want = { eye: [-10.6, -16.6, 3.9], at: [0.7, -0.4, 1.75], fov: 0.7 } as const;
    let bad = 0;
    c.aim('a', want, DT);
    for (const zoom of [1, 1.8, 1.8, 0.2, 0.4]) {
      c.zoom(zoom);
      for (let i = 0; i < 700; i++) {
        c.turn(0.03, i % 70 < 35 ? -0.03 : 0.03);
        c.aim('a', want, DT);
        const { eye } = c.cam;
        if (solids.some((s) => inside(eye, s))) bad++;
        if (Math.abs(eye[1]) < TRACK && eye[2] < 4) bad++;
      }
    }
    expect(bad).toBe(0);
  });
  it('場面を始めからにすると、同じ視点でも切り替え、次の移動には残さない', () => {
    const c = new Camera(solids, false),
      a = { eye: [-10, -17, 4], at: [0, 0, 1.5], fov: 0.7 } as const,
      b = { eye: [-8, -12, 3], at: [0, 0, 1.5], fov: 0.7 } as const;
    c.aim('a', a, DT);
    c.jump = true;
    expect(c.aim('a', a, DT)).toBe(true);
    expect(c.aim('b', b, DT)).toBe(false);
    expect(c.settled).toBe(false);
  });
  it('運転台の視点は、列車を乗り換えると名前が変わる', () => {
    const s = new Sim(),
      shots = new Shots(s);
    s.call();
    s.tick(DT);
    shots.choose('driver');
    const { key } = shots.want();
    expect(shots.want().key).toBe(key);
    s.trains.length = 0;
    s.alarm = -1;
    while (!s.trains.length) {
      s.call();
      s.tick(DT);
    }
    expect(shots.want().key).not.toBe(key);
  });
  it('線路から離れた所では目の高さを変えない', () => {
    expect(overTrack([0, -9, 1])).toEqual([0, -9, 1]);
    expect(overTrack([0, 1, 9])).toEqual([0, 1, 9]);
  });
});

describe('設備と文', () => {
  it('設備の解説は位置の表と同じ数だけある', () => {
    expect(INFOS.map((q) => q.id).sort()).toEqual(Object.keys(DEVICES).sort());
    expect(new Set(VIEWS.map((q) => q.v)).size).toBe(VIEWS.length);
    expect(STEPS).toHaveLength(8);
  });
  it('下りた遮断かんは路面から 0.8 m ほどの高さで、道の幅をふさぐ', () => {
    const tip = apply(mul(GATES[0], poleM(0, 0)), [DIM.boom - JOINT, SIDE, 0]);
    expect(tip[2]).toBeGreaterThan(0.75);
    expect(tip[2]).toBeLessThan(0.9);
    expect(tip[0]).toBeGreaterThan(DIM.lane);
    const up = apply(mul(GATES[0], poleM(OPEN, 0)), [DIM.boom - JOINT, SIDE, 0]);
    expect(up[2]).toBeGreaterThan(4.5);
  });
  it('警報開始点は、時速 80 km の列車で 35 秒ほど手前にある', () => {
    expect(START / (80 / 3.6)).toBeGreaterThan(35);
    expect(END).toBeGreaterThan(DIM.road);
  });
  it('架線の端はすべて、柱の金具かほかの線につながる', () => {
    interface Seg {
      a: V3;
      b: V3;
      r: number;
    }
    const segs: Seg[] = [],
      rod = vi.spyOn(Mesh.prototype, 'rod'),
      beam = vi.spyOn(Mesh.prototype, 'beam');
    trackside();
    for (const [a, b, r] of [...rod.mock.calls, ...beam.mock.calls]) segs.push({ a, b, r });
    rod.mockRestore();
    beam.mockRestore();
    const w = wires(),
      from = segs.length;
    for (let i = 0; i < w.length; i += 7)
      segs.push({ a: [w[i], w[i + 1], w[i + 2]], b: [w[i + 3], w[i + 4], w[i + 5]], r: 0.005 });
    const dist = (p: V3, { a, b }: Seg): number => {
      const d = b.map((v, i) => v - a[i]),
        l = d.reduce((u, v) => u + v * v, 0) || 1,
        t = clamp(d.reduce((u, v, i) => u + (p[i] - a[i]) * v, 0) / l);
      return Math.hypot(...d.map((v, i) => p[i] - a[i] - v * t));
    };
    const loose = segs
      .slice(from)
      .flatMap((s) => [s.a, s.b].map((p) => ({ p, s })))
      .filter(({ p, s }) => !segs.some((q) => q !== s && Math.abs(q.a[0] - p[0]) < 90 && dist(p, q) < q.r + 0.03));
    expect(segs.length - from).toBeGreaterThan(100);
    expect(loose.map(({ p }) => p)).toEqual([]);
  });
  it('形に壊れた頂点がない', () => {
    for (const m of [track(), sensor(), trackside()]) expect(m.d.every(Number.isFinite)).toBe(true);
  });
});

describe('音', () => {
  it('打音と警報音は有限で、振り切れない', () => {
    const peak = (x: Float32Array): number => x.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
    expect(peak(bell(48000))).toBeGreaterThan(0.2);
    expect(peak(bell(48000))).toBeLessThan(1);
    for (const k of [1, 2, 3, 4]) {
      const p = peak(thump(48000, k));
      expect(p).toBeGreaterThan(0.3);
      expect(p).toBeLessThan(2.5);
    }
  });
});
