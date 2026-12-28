import { describe, expect, it } from 'vitest';
import { Cam, IN, OUT, SLOW } from '../src/tools/ballpoint-pen/cam';
import { clickWave } from '../src/tools/ballpoint-pen/click';
import { HOW } from '../src/tools/ballpoint-pen/how';
import {
  airAfter,
  cover,
  GAP,
  INKS,
  type InkKey,
  lipGap,
  type Pressing,
  shearRate,
  spin,
  touchOf,
} from '../src/tools/ballpoint-pen/ink';
import { Replay, type Stroke, Writing } from '../src/tools/ballpoint-pen/writing';

const DEG = Math.PI / 180;
/** 秒速 v [mm/s] で、右へ long [mm] の線を書く */
function write(w: Writing, long: number, v: number): Stroke {
  const h = 0.5,
    x0 = w.pos.x;
  w.v = v;
  w.begin(x0, 10);
  for (let x = h; x <= long + 1e-9; x += h) w.draw(x0 + x, 10, h / v);
  const st = w.strokes.at(-1);
  if (!st) throw new Error('線がない');
  return st;
}
const least = (st: Stroke): number => Math.min(...st.dots.slice(40).map((q) => q.d));

describe('インク', () => {
  it('粘度は資料の範囲に入る', () => {
    expect(INKS.oil.eta(1000)).toBeGreaterThanOrEqual(1000);
    expect(INKS.oil.eta(1000)).toBeLessThanOrEqual(20000);
    expect(INKS.water.eta(1)).toBeLessThanOrEqual(10);
    expect(INKS.gel.eta(1)).toBeGreaterThanOrEqual(10000);
    expect(INKS.gel.eta(1)).toBeLessThanOrEqual(12000);
    expect(INKS.gel.eta(1000)).toBeGreaterThanOrEqual(20);
    expect(INKS.gel.eta(1000)).toBeLessThanOrEqual(40);
  });
  it('動作原理の例の値', () => {
    expect(spin(70, 0.7)).toBeCloseTo(31.83, 2);
    expect(shearRate(70)).toBeCloseTo(70 / GAP);
    expect(lipGap(37 * DEG)).toBeGreaterThan(0);
    expect(lipGap(36 * DEG)).toBeLessThan(0);
  });
  it('ボールが大きいほど線は太く、直径よりは細い', () => {
    for (const { width } of Object.values(INKS)) {
      expect(width['0.5']).toBeLessThan(width['0.7']);
      expect(width['0.7']).toBeLessThan(width['1.0']);
      for (const [ball, w] of Object.entries(width)) expect(w).toBeLessThan(Number(ball));
    }
  });
  it('ふつうの速さと傾きでは切れ目がなく、空気・縁の接触・速すぎる筆記で薄くなる', () => {
    const base: Pressing = { ink: 'gel', v: 50, run: 5, air: 0, touch: 0 };
    for (const ink of ['oil', 'gel', 'water'] as InkKey[]) {
      expect(cover({ ...base, ink })).toBe(1);
      expect(cover({ ...base, ink, air: 1 })).toBeLessThan(0.1);
      expect(cover({ ...base, ink, touch: 1 })).toBeLessThan(0.5);
      expect(cover({ ...base, ink, v: 500 })).toBeLessThan(1);
    }
    expect(touchOf(60 * DEG)).toBe(0);
    expect(touchOf(30 * DEG)).toBeGreaterThan(0.9);
  });
  it('空気は上向きで入り、下向きで少しずつ抜ける', () => {
    expect(airAfter(0, 'gel', true, 14)).toBeCloseTo(0.5);
    expect(airAfter(0, 'oil', true, 14)).toBeLessThan(0.5);
    expect(airAfter(1, 'gel', false, 30)).toBeCloseTo(0.5);
    expect(airAfter(1, 'gel', true, 100)).toBe(1);
  });
});

describe('線を書く', () => {
  it('ボールは、進んだ長さを半径で割った角度だけ回る', () => {
    const w = new Writing();
    let turned = 0;
    w.onRoll = (_, a) => {
      turned += a;
    };
    write(w, 30, 40);
    expect(turned).toBeCloseTo(30 / 0.35, 6);
  });
  it('速さは、動きが届く間隔によらない', () => {
    for (const hz of [60, 120, 250, 1000]) {
      const w = new Writing();
      w.begin(0, 10);
      for (let i = 1; i <= hz; i++) w.draw((70 * i) / hz, 10, 1 / hz);
      expect(w.v, `${hz} Hz`).toBeCloseTo(70, 3);
    }
  });
  it('動かさずに離すと、点を 1 つ書く', () => {
    const w = new Writing();
    w.begin(5, 5);
    expect(w.dot()).toBe(1);
    expect(w.strokes[0].dots).toHaveLength(2);
    expect(w.strokes[0].dots[1].d).toBe(1);
    expect(Replay.able(w.strokes[0])).toBe(false);
    write(w, 5, 40);
    expect(w.dot()).toBe(-1);
  });
  it('上向きに書くと、かすれるまで薄くなる。消すと空気もなくなる', () => {
    const w = new Writing();
    expect(least(write(w, 40, 40))).toBe(1);
    w.up = true;
    expect(least(write(w, 40, 40))).toBeLessThan(0.1);
    w.clear();
    expect(w.air).toBe(0);
    expect(w.strokes).toHaveLength(0);
  });
  it('縁が紙に当たる傾きでは、線が薄くボールも回りにくい', () => {
    const w = new Writing();
    w.tilt = 30 * DEG;
    expect(least(write(w, 20, 40))).toBeLessThan(0.5);
    expect(w.turning).toBeLessThan(0.3);
  });
  it('点の道のりは増え続ける', () => {
    const w = new Writing();
    w.choose('oil');
    w.sample({ left: 4, base: 16, wide: 25, turns: 6, k: 1 });
    const { ink, dots } = w.strokes[0];
    expect(ink).toBe('gel');
    for (let i = 1; i < dots.length; i++) expect(dots[i].s).toBeGreaterThan(dots[i - 1].s);
  });
});

describe('ゆっくり再生', () => {
  it('線の終わりまで一定の速さでたどり、初めに戻る', () => {
    const w = new Writing(),
      st = write(w, 6, 40),
      r = new Replay(st),
      dt = 0.02;
    let last = r.step(dt).x,
      jumps = 0,
      far = 0;
    for (let i = 0; i < 9 / dt; i++) {
      const q = r.step(dt);
      if (q.jump) jumps++;
      else expect(q.x - last).toBeLessThanOrEqual(Replay.SPEED * dt + 1e-9);
      last = q.x;
      far = Math.max(far, q.x);
    }
    expect(jumps).toBe(1);
    expect(far).toBeCloseTo(6, 6);
  });
  it('たどった所までの線は、ペン先の位置で終わる', () => {
    const w = new Writing(),
      r = new Replay(write(w, 6, 40)),
      q = r.step(2);
    expect(r.part(q).dots.at(-1)).toMatchObject({ x: q.x, y: q.y });
    expect(r.part(q).dots.length).toBeLessThan(r.stroke.dots.length);
  });
  it('短すぎる線はたどらない', () => {
    expect(Replay.able(undefined)).toBe(false);
    const w = new Writing();
    w.begin(1, 1);
    expect(Replay.able(w.strokes[0])).toBe(false);
  });
});

describe('ノックのカム', () => {
  /** 動きが止まるまで進め、かかった時間 [s] を返す */
  const settle = (cam: Cam, dt: number): number => {
    let t = 0;
    while (cam.step(dt)) {
      t += dt;
      if (t > 20) throw new Error('止まらない');
    }
    return t;
  };
  for (const [name, dt, slow] of [
    ['60 fps', 1 / 60, false],
    ['30 fps', 1 / 30, false],
    ['120 fps', 1 / 120, false],
    ['ゆっくり', 1 / 60, true],
  ] as const)
    it(`${name}: 1 回のノックで 60° 回り、出た位置と引っ込んだ位置を交互に繰り返す`, () => {
      const cam = new Cam();
      cam.slow = slow;
      const hits: boolean[] = [];
      cam.onHit = (hard) => hits.push(hard);
      for (let i = 1; i <= 6; i++) {
        hits.length = 0;
        cam.press();
        cam.release();
        const t = settle(cam, dt);
        expect(cam.th).toBeCloseTo(60 * i, 1);
        expect(cam.rest).toBe(i % 2 ? 'out' : 'in');
        expect(cam.u).toBeCloseTo(i % 2 ? OUT : IN, 1);
        expect(hits).toEqual([false, true]);
        expect(t).toBeLessThan(slow ? 0.4 / SLOW : 0.4);
      }
    });
  it('押し続けている間は先端が出たままで、離すと止まる位置へ動く', () => {
    const cam = new Cam();
    cam.press();
    settle(cam, 1 / 60);
    expect(cam.rest).toBeNull();
    cam.release();
    settle(cam, 1 / 60);
    expect(cam.rest).toBe('out');
  });
  it('ノック棒を引いても、回転子に触れる位置より先へは出ない', () => {
    const cam = new Cam();
    cam.press();
    cam.release();
    settle(cam, 1 / 60);
    const { p } = cam;
    cam.drag = IN;
    settle(cam, 1 / 60);
    expect(cam.p).toBeCloseTo(p, 6);
  });
  it('ノック棒を押し込んで引き戻すと、離す前でも先端が出る', () => {
    const cam = new Cam();
    for (const to of [-2.5, 6]) {
      cam.drag = to;
      settle(cam, 1 / 60);
    }
    expect(cam.th).toBeCloseTo(60, 0);
    expect(cam.u).toBeCloseTo(OUT, 1);
  });
  it('図の中のノック棒を少しだけ押して離すと、元の位置に戻る', () => {
    const cam = new Cam();
    cam.drag = 5;
    settle(cam, 1 / 60);
    cam.drag = null;
    settle(cam, 1 / 60);
    expect(cam.th).toBe(0);
    expect(cam.rest).toBe('in');
  });
});

describe('ノックの音', () => {
  it('歪まない大きさで、終わりには消える', () => {
    for (const hard of [true, false]) {
      const w = clickWave(hard, 48000),
        peak = Math.max(...w.map(Math.abs));
      expect(peak).toBeGreaterThan(0.1);
      expect(peak * (hard ? 0.5 : 0.32)).toBeLessThan(0.9);
      expect(Math.abs(w[w.length - 1])).toBeLessThan(1e-3);
    }
  });
});

describe('しくみ', () => {
  it('8 段あり、図の中の id は重ならない', () => {
    expect(HOW).toHaveLength(8);
    const ids = HOW.flatMap((s) => [...(s.fig ?? '').matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of HOW) expect(s.fig).not.toMatch(/NaN|undefined|Infinity/);
  });
});
