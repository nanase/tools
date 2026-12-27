/** 手ぶれ補正のページの計算: 揺れの速さ、像のずれ、補正の限界と遅れ、写真の切り出し */
import { describe, expect, it } from 'vitest';
import { F, TE } from '../src/tools/image-stabilizer/params';
import {
  BIG,
  blurUm,
  type Case,
  Chaser,
  image,
  LIMIT_MM,
  limitDeg,
  MEAN_RATE,
  type Method,
  type Run,
  sample,
  shiftMm,
  simulate,
  stuck,
} from '../src/tools/image-stabilizer/shake';
import { Shoot, share } from '../src/tools/image-stabilizer/shoot';
import {
  BASE_F,
  cropOf,
  frameOf,
  LEVELS,
  levelFor,
  loupeOf,
  SUBJECTS,
  TRAM,
} from '../src/tools/image-stabilizer/subjects';

const run = (shot: number, o: { kind?: Case; method?: Method; f?: number } = {}): Run =>
  simulate({ shot, kind: 'hand', method: 'lens', f: 200, ...o });
const mean = (a: readonly number[]): number => a.reduce((s, v) => s + v, 0) / a.length;
const SHOTS = Array.from({ length: 40 }, (_, i) => i);
/** 記録の中での、カメラの角速度の大きさの平均 [°/s] */
const speed = (r: Run): number => {
  const h = 0.002,
    n = Math.floor(1.6 / h);
  return mean(
    Array.from({ length: n }, (_, i) => {
      const [a, b] = [sample(r, r.cam, r.t0 + i * h), sample(r, r.cam, r.t0 + (i + 1) * h)];
      return Math.hypot(b[0] - a[0], b[1] - a[1]) / h;
    }),
  );
};

describe('手の揺れ', () => {
  it('角速度の平均は測定値に合い、大きな揺れはその倍率になる', () => {
    expect(mean(SHOTS.map((i) => speed(run(i)))) / MEAN_RATE).toBeCloseTo(1, 0.8);
    expect(speed(run(3, { kind: 'big' })) / speed(run(3))).toBeCloseTo(BIG, 1);
  });
  it('同じ番号なら同じ揺れ、違う番号なら違う揺れになり、焦点距離では変わらない', () => {
    const a = run(5),
      b = run(5, { f: 85, method: 'sensor' });
    expect([...a.cam]).toEqual([...b.cam]);
    expect([...run(6).cam]).not.toEqual([...a.cam]);
  });
});

describe('像のずれ', () => {
  it('f tan θ になる', () => {
    expect(shiftMm(200, 0.01)).toBeCloseTo(0.0349, 4);
    expect(shiftMm(50, 45)).toBeCloseTo(50, 9);
  });
  it('補正なしのぶれは焦点距離に比例し、シャッターを長く開けるほど大きい', () => {
    for (const i of [0, 8, 21]) {
      const r = run(i);
      expect(blurUm(r, 400, 1 / 15, false) / blurUm(r, 50, 1 / 15, false)).toBeCloseTo(8, 2);
      const by = [1 / 1000, 1 / 125, 1 / 30, 1 / 8, 1 / 2].map((te) => blurUm(r, 200, te, false));
      expect(by).toEqual([...by].sort((a, b) => a - b));
    }
  });
  it('一定の速さで回る間のぶれは、1/焦点距離 秒で約 0.03 mm になる', () => {
    for (const f of [50, 200, 400]) expect(shiftMm(f, 1.667 / f)).toBeCloseTo(0.029, 3);
  });
  it('細かい振動で長く露光しても、ぶれの山を逃さない', () => {
    for (const i of [8, 57]) {
      const r = run(i, { kind: 'fast' }),
        te = 1 / 2,
        p = Array.from({ length: 2001 }, (_, k) => image(r, 200, (te * k) / 2000, true));
      let far = 0;
      for (const a of p) far = Math.max(far, ...p.map((b) => Math.hypot(a[0] - b[0], a[1] - b[1])));
      expect(blurUm(r, 200, te, true) / (far * 1000)).toBeGreaterThan(0.995);
    }
  });
  it('補正なしとありの像は、露光の始まりで同じ所にある', () => {
    const r = run(8);
    for (const on of [false, true]) for (const v of image(r, 200, 0, on)) expect(v).toBeCloseTo(0, 9);
  });
});

describe('補正', () => {
  it('部品は目標の位置へ約 0.013 秒で 2 % 以内に近づく', () => {
    const c = new Chaser(),
      h = 0.00001,
      at = Array.from({ length: 3000 }, () => c.step(1, h));
    expect(at.slice(1300).every((v) => Math.abs(v - 1) < 0.02)).toBe(true);
    /* その少し前には、目標を行き過ぎて戻る途中にある */
    expect(at[1200] - 1).toBeGreaterThan(0.02);
  });
  it('センサーを動かす方式の限界は焦点距離が長いほど小さい', () => {
    expect(limitDeg('lens', 50)).toBe(limitDeg('lens', 400));
    expect(shiftMm(400, limitDeg('sensor', 400))).toBeCloseTo(LIMIT_MM, 9);
    expect(limitDeg('sensor', 400)).toBeCloseTo(0.215, 3);
  });
  it('ふつうの手持ちでは、ぶれを 1/5 以下に抑える', () => {
    const k = mean(SHOTS.map((i) => blurUm(run(i), 200, 1 / 15, true) / blurUm(run(i), 200, 1 / 15, false)));
    expect(k).toBeLessThan(0.2);
  });
  it('大きな揺れでは限界に当たり、限界を超えて動かない', () => {
    const r = run(8, { kind: 'big' }),
      ts = Array.from({ length: 200 }, (_, i) => i / 200);
    expect(ts.some((t) => stuck(r, t))).toBe(true);
    for (const t of ts) expect(Math.hypot(...sample(r, r.fix, t))).toBeLessThan(r.limit * 1.06);
    expect(ts.some((t) => stuck(run(8), t))).toBe(false);
  });
  it('細かく速い揺れでは遅れて、手持ちより多く残る', () => {
    const left = (kind: Case): number => mean(SHOTS.map((i) => blurUm(run(i, { kind }), 200, 1 / 15, true)));
    expect(left('fast')).toBeGreaterThan(left('hand') * 2);
  });
});

describe('撮影', () => {
  it('動く被写体だけが、カメラの揺れと別に動く', () => {
    const s = new Shoot();
    expect(s.flow(s.te)).toBeCloseTo(0, 9);
    s.update({ subject: 'tram', f: 100, te: 1 / 10 });
    expect(s.flow(s.te) - s.flow(0)).toBeCloseTo((-100 * TRAM.speed) / TRAM.away / 10, 9);
  });
  it('センサーの横と縦の長さが、写真の 1 になる', () => {
    expect(share([36, 24])).toEqual([1, 1]);
  });
});

describe('シャッター速度の入力', () => {
  it('いちばん近い値にし、変えたときは入れた値を知らせる', () => {
    expect(TE.fix?.(0.0667)).toEqual([1 / 15, '']);
    expect(TE.fix?.(0.23)).toEqual([1 / 4, '0.23 秒は選べないため 1/4 秒にしました。']);
    expect(TE.fix?.(3)?.[0]).toBe(1 / 2);
  });
});

describe('写真の切り出し', () => {
  it('焦点距離の範囲で、写る範囲は写真に収まる', () => {
    expect(F.min).toBe(BASE_F);
    for (const s of SUBJECTS)
      for (const f of [50, 70, 100, 135, 200, 300, 400]) {
        const a = frameOf(s, f);
        expect(a.size).toBeCloseTo(BASE_F / f, 9);
        for (const v of [a.x, a.y, 1 - a.x - a.size, 1 - a.y - a.size]) expect(v).toBeGreaterThanOrEqual(-1e-9);
      }
  });
  it('細かい段ほど、粗い段の内側にある', () => {
    for (const s of SUBJECTS)
      for (let k = 1; k < LEVELS.length; k++) {
        const [a, b] = [cropOf(s, k - 1), cropOf(s, k)];
        for (const v of [b.x - a.x, b.y - a.y, a.x + a.size - b.x - b.size, a.y + a.size - b.y - b.size])
          expect(v).toBeGreaterThanOrEqual(-1e-9);
      }
  });
  it('ぶれが小さければ細かい段、大きければ全体の段を使う', () => {
    for (const s of SUBJECTS) {
      expect(levelFor(s, frameOf(s, 400), 1, 0.02)).toBe(3);
      expect(levelFor(s, frameOf(s, 200), 1, 0.02)).toBe(2);
      expect(levelFor(s, frameOf(s, 50), 1, 0)).toBe(0);
      expect(levelFor(s, frameOf(s, 400), 1, 9)).toBe(0);
      /* 拡大は、写っている範囲の内側を見る */
      const [a, z] = [frameOf(s, 100), loupeOf(s, 100, 8)];
      expect(z.x).toBeGreaterThan(a.x);
      expect(z.x + z.size).toBeLessThan(a.x + a.size);
    }
  });
});
