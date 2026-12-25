import { describe, expect, it } from 'vitest';
import { fftArrays } from '../src/lib/dsp/fft';
import { cabs } from '../src/lib/num/complex-pair';
import { STEPS } from '../src/tools/speaker/how';
import { BOX_NAME, BOX_SAY } from '../src/tools/speaker/labels';
import {
  BOXES,
  type Box,
  boxOf,
  corner,
  driveOf,
  level,
  MICRO,
  portLength,
  solve,
  WOOFER,
} from '../src/tools/speaker/model';
import { boostOf, Cell, Clip, slowOf, Tone } from '../src/tools/speaker/motion';
import { Mover } from '../src/tools/speaker/mover';
import { scene } from '../src/tools/speaker/parts';
import { impulse, motionOf, TAPS } from '../src/tools/speaker/response';
import { triangles } from '../src/tools/speaker/shape';
import type { Sound } from '../src/tools/speaker/sound';
import { bass, drums } from '../src/tools/speaker/tones';

const FS = 48000,
  TAU = 2 * Math.PI;
/** 高い音の限界を外した箱。低音の式だけを見る */
const low = (b: Box): Box => ({ ...b, top: 0 });
const most = (a: ArrayLike<number>): number => Array.from(a).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const qts = (WOOFER.qms * WOOFER.qes) / (WOOFER.qms + WOOFER.qes);

describe('低音の計算', () => {
  it('密閉型は、教科書の 2 次の式と同じになる', () => {
    for (const id of ['small', 'large'] as const) {
      const b = low(boxOf(id)),
        k = Math.sqrt(1 + WOOFER.vas / b.vb),
        fc = WOOFER.fs * k,
        q = qts * k;
      for (const f of [20, 50, 100, 300]) {
        const u = fc / f,
          want = 1 / Math.hypot(1 - u * u, u / q);
        expect(cabs(solve(b, f).out)).toBeCloseTo(want, 6);
      }
    }
  });
  it('バスレフ型は、教科書の 4 次の式から箱の損失の分だけ下がり、低い音で 1 オクターブに 24 dB 下がる', () => {
    const b = low(boxOf('reflex'));
    expect(level(b, 10) - level(b, 5)).toBeGreaterThan(21);
    expect(level(b, 10) - level(b, 5)).toBeLessThan(25);
    const a = WOOFER.vas / b.vb;
    for (const f of [60, 100, 200]) {
      const s = WOOFER.fs / f,
        p = b.fb / f,
        /* (1 − s² − j s/Q)(1 − p²) − α s² */
        re = (1 - s * s) * (1 - p * p) - a * s * s,
        im = (-s / qts) * (1 - p * p);
      const loss = 20 * Math.log10(cabs(solve(b, f).out) * Math.hypot(re, im));
      expect(loss).toBeLessThan(0);
      expect(loss).toBeGreaterThan(-1.2);
    }
  });
  it('ポートの共振の近くで、コーンの動きが最も小さくなる', () => {
    const b = boxOf('reflex'),
      x = (f: number): number => cabs(solve(b, f).x);
    expect(x(39)).toBeLessThan(x(30) / 3);
    expect(x(39)).toBeLessThan(x(55) / 2);
    /* 共振より低い音では、ポートの空気がコーンと逆向きに動く */
    const s = solve(b, 15);
    expect(s.port[0] * s.x[0] + s.port[1] * s.x[1]).toBeLessThan(0);
  });
  it('箱のないユニットは、密閉型より 50 Hz が小さく、板を付けると増える', () => {
    const at = (id: Box['id']): number => level(boxOf(id), 50);
    expect(at('bare')).toBeLessThan(at('board') - 8);
    expect(at('board')).toBeLessThan(at('large'));
    expect(at('small')).toBeLessThan(at('large') - 6);
    expect(at('phone')).toBeLessThan(-40);
  });
  it('どの箱も、中音の大きさは 1 にそろう', () => {
    for (const b of BOXES) expect(Math.abs(level(low(b), b.id === 'phone' ? 6000 : 1500))).toBeLessThan(2.5);
  });
  it('公表値から求めた質量と力が、公表値に近い', () => {
    const { mms, bl } = driveOf(WOOFER);
    expect(mms * 1000).toBeGreaterThan(11);
    expect(mms * 1000).toBeLessThan(14);
    expect(Math.abs(bl - 5.4)).toBeLessThan(0.6);
  });
  it('スマートフォンの小型スピーカは、1 cm³ の箱で 800 Hz に共振する', () => {
    expect(MICRO.fs * Math.sqrt(1 + MICRO.vas / 1e-6)).toBeCloseTo(800, -1);
  });
  it('ポートは箱の奥行きに収まる', () => {
    const l = portLength(boxOf('reflex'));
    expect(l).toBeGreaterThan(0.05);
    expect(l).toBeLessThan(0.24);
  });
  it('中音より 3 dB 下がる高さは、大きな箱ほど低い', () => {
    const f = (id: Box['id']): number => corner(boxOf(id), 3);
    expect(f('reflex')).toBeLessThan(f('large'));
    expect(f('large')).toBeLessThan(f('small'));
    expect(f('board')).toBeLessThan(f('bare'));
    expect(f('phone')).toBeGreaterThan(400);
  });
});

describe('音に当てる特性', () => {
  it('インパルス応答の大きさが、計算した特性と合う', () => {
    for (const id of ['large', 'reflex', 'bare', 'phone'] as const) {
      const b = boxOf(id),
        re = Float64Array.from(impulse(b, FS)),
        im = new Float64Array(TAPS);
      fftArrays(re, im);
      for (const k of [8, 17, 60, 340]) {
        const got = 20 * Math.log10(Math.hypot(re[k], im[k]));
        if (level(b, (k * FS) / TAPS) > -40) expect(got, `${id} ${k}`).toBeCloseTo(level(b, (k * FS) / TAPS), 0);
      }
    }
  });
  it('応答の端は 0 に下がり、途切れない', () => {
    for (const b of BOXES) {
      const h = impulse(b, FS);
      expect(Math.abs(h[0])).toBeLessThan(most(h) * 0.02);
      expect(Math.abs(h[TAPS - 1])).toBeLessThan(1e-5);
    }
  });
  it('鳴っている音から求めたコーンの動きが、一定の高さの音の計算と合う', () => {
    const hz = (40 * FS) / 16384,
      b = boxOf('large'),
      s = motionOf(
        Float32Array.from({ length: 16384 }, (_, i) => Math.sin((TAU * hz * i) / FS)),
        FS,
        b,
        1e5,
      );
    expect(s).not.toBeNull();
    /* solve は 4 V の振幅、入力は 1 の振幅 */
    expect(most(s?.x ?? [])).toBeGreaterThan(cabs(solve(b, hz).x) * 0.95);
    expect(most(s?.x ?? [])).toBeLessThan(cabs(solve(b, hz).x) * 1.05);
  });
  it('無音なら動きを返さない', () => {
    expect(motionOf(new Float32Array(16384), FS, boxOf('large'))).toBeNull();
  });
});

describe('図の動き', () => {
  it('ゆっくりの電流では、コーンが電流と同じ向きに動く', () => {
    const t = new Tone(boxOf('bare'), 5);
    for (const a of [0, 0.4, 2.8]) expect(Math.sign(t.at(a).x)).toBe(Math.sign(t.at(a).i));
  });
  it('電池をつなぐと、コーンは片側へ寄って止まる', () => {
    const c = new Cell();
    c.step(3, 0.6);
    const now = c.step(3, 0.05),
      { cms, bl } = driveOf(WOOFER);
    expect(now.x).toBeCloseTo((bl * 3 * cms) / WOOFER.re, 5);
    expect(now.i).toBeCloseTo(3 / WOOFER.re, 3);
    c.reset();
    expect(c.step(-3, 0.6).x).toBeLessThan(0);
  });
  it('倍率を掛けた動きが、目安の大きさを大きく越えない', () => {
    for (const hz of [20, 50, 100, 400, 1000]) {
      const b = boxOf('bare'),
        mm = boostOf(hz, b, 11) * cabs(solve(b, hz).x) * 1000;
      expect(mm).toBeLessThan(13);
      expect(mm).toBeGreaterThan(4);
      expect(Math.abs(Math.log2(slowOf(hz) / (hz * 1.7)))).toBeLessThan(0.6);
    }
  });
  it('曲の一部は、範囲の外の時刻でも端の値を返す', () => {
    const b = boxOf('large'),
      s = motionOf(bass(FS).slice(0, 16384), FS, b);
    if (!s) throw new Error('無音');
    const c = new Clip(s, b, 4.5e-4);
    expect(c.at(-1).x).toBe(c.at(0).x);
    expect(Number.isFinite(c.at(c.span + 1).x)).toBe(true);
    expect(c.gain * most(s.i)).toBeCloseTo(1, 5);
  });
  it('外観のほうが、断面より動きの倍率が大きい', () => {
    const m = new Mover({} as Sound, boxOf('twoway'), 50),
      boost = (cut: boolean): number => m.step(0, { feed: null, live: false, cut }).boost;
    expect(boost(false)).toBeGreaterThan(boost(true));
  });
});

describe('作った音', () => {
  it('ベースと太鼓は、振り切れず、繰り返しのつなぎ目で跳ばない', () => {
    for (const make of [bass, drums]) {
      const d = make(FS);
      expect(most(d)).toBeLessThan(1);
      expect(most(d)).toBeGreaterThan(0.2);
      const step = most(d.slice(1).map((v, i) => v - d[i]));
      expect(Math.abs(d[0] - d[d.length - 1])).toBeLessThan(step);
    }
  });
});

describe('立体の形', () => {
  it('どの種類も、頂点が有限の数で、法線の長さが 1 になる', () => {
    for (const { id } of BOXES)
      for (const { shape } of scene(id).items) {
        const { data } = shape;
        expect(data.length % 18).toBe(0);
        expect(data.every(Number.isFinite)).toBe(true);
        for (let i = 0; i < data.length; i += 6 * 41)
          expect(Math.hypot(data[i + 3], data[i + 4], data[i + 5])).toBeCloseTo(1, 4);
      }
  });
  it('穴のある板を、面積を変えずに三角形へ分ける', () => {
    const sq = (r: number): [number, number][] => [
        [-r, -r],
        [r, -r],
        [r, r],
        [-r, r],
      ],
      sum = triangles(sq(5), [sq(2)]).reduce(
        (s, [a, b, c]) => s + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2,
        0,
      );
    expect(sum).toBeCloseTo(100 - 16, 6);
  });
});

describe('文言', () => {
  it('種類の名前と 1 文がそろい、しくみの文は 1 文に収まる', () => {
    expect(Object.keys(BOX_NAME).sort()).toEqual(BOXES.map((b) => b.id).sort());
    expect(Object.keys(BOX_SAY).sort()).toEqual(BOXES.map((b) => b.id).sort());
    for (const { p, h } of STEPS) {
      const s = String(p);
      expect(s.match(/。/g)?.length, h).toBe(1);
      expect(s.length, h).toBeGreaterThanOrEqual(25);
      expect(s.length, h).toBeLessThanOrEqual(46);
    }
  });
});
