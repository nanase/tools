import { describe, expect, it } from 'vitest';
import { build } from '../src/tools/rolling-shutter/bake/build';
import { cells, STREET_LABELS } from '../src/tools/rolling-shutter/bake/labels';
import { FLOATS, Mesh, mat, STRIDE } from '../src/tools/rolling-shutter/bake/mesh';
import { poly2, polygonize, sBall } from '../src/tools/rolling-shutter/bake/sdf';
import {
  fastest,
  flicker,
  G,
  GOLF_V0,
  golfAngles,
  golfPoints,
  type Inputs,
  MOTO,
  MOTO_W,
  metrics,
  motoPose,
  SUBJECTS,
  T_RANGE,
} from '../src/tools/rolling-shutter/motion';
import { CAMS, PARAMS, SUBJECT_ROWS, shutter, sig3 } from '../src/tools/rolling-shutter/params';
import { SUBJECT_ID } from '../src/tools/rolling-shutter/shader';

const base: Inputs = { tr: 19.4e-3, te: 1 / 2000, t: 0, rps: 40, nb: 2, kmh: 120, bike: 18, vs: 40, rotor: 6.5 };

describe('ローリングシャッターの題材', () => {
  it('題材・シェーダの番号・入力の行がそろう', () => {
    const keys = SUBJECTS.map(([k]) => k);
    expect(Object.keys(SUBJECT_ID).sort()).toEqual([...keys].sort());
    expect(Object.keys(SUBJECT_ROWS).sort()).toEqual([...keys].sort());
    const pk = new Set(PARAMS.map((d) => d.k));
    for (const rows of Object.values(SUBJECT_ROWS))
      for (const r of rows) if (r !== 'nb' && r !== 'rev') expect(pk.has(r)).toBe(true);
  });

  it('入力の既定値が範囲に入り、時刻の既定値は題材の時刻の範囲に入る', () => {
    for (const d of PARAMS) {
      expect(d.v).toBeGreaterThanOrEqual(d.min);
      expect(d.v).toBeLessThanOrEqual(d.max);
    }
    const tg = PARAMS.find((d) => d.k === 'tg');
    const [a, b] = T_RANGE.golf ?? [0, 0];
    expect(tg?.min).toBe(a);
    expect(tg?.max).toBe(b);
  });

  it('機種の走査時間は小さい順で、グローバルは 0', () => {
    expect(CAMS[0][2]).toBe(0);
    for (let i = 1; i < CAMS.length; i++) expect(CAMS[i][2]).toBeGreaterThan(CAMS[i - 1][2]);
  });
});

describe('ゆがみの量', () => {
  it('プロペラ: 1 走査の回転は ω·Tr', () => {
    const m = metrics('prop', base);
    expect(m[0][1]).toBeCloseTo(40 * 19.4e-3, 10);
    expect(m[1][1]).toBeCloseTo(2 * 40 * 19.4e-3, 10);
  });

  it('電車: ずれは v·Tr、傾きは arctan(v·Tr / H)', () => {
    const m = metrics('train', base);
    const d = (120 / 3.6) * 19.4e-3;
    expect(m[0][1]).toBeCloseTo(d, 10);
    expect(m[1][1]).toBeCloseTo((Math.atan(d / 10.6875) * 180) / Math.PI, 8);
  });

  it('左→右の走査: 右へ動くものは傾かずに伸び、追い越すと値なし', () => {
    const d = (120 / 3.6) * 19.4e-3;
    expect(metrics('train', { ...base, dir: 1 })[1][1]).toBeCloseTo(1 / (1 - d / 19), 10);
    expect(metrics('car', { ...base, kmh: 200, tr: 0.299, dir: 1 })[1][1]).toBeNull();
  });

  it('グローバルシャッターではゆがまない', () => {
    for (const [s] of SUBJECTS) expect(metrics(s, { ...base, tr: 0 })[0][1]).toBeCloseTo(0, 12);
  });

  it('ゴルフ: インパクトのヘッドスピードは入力の値になる', () => {
    for (const vs of [30, 40, 50]) expect(metrics('golf', { ...base, vs })[2][1]).toBeCloseTo(vs, 3);
    expect(GOLF_V0).toBeGreaterThan(30);
    expect(GOLF_V0).toBeLessThan(50);
  });

  it('ゴルフ: トップでクラブは腕より遅れ、インパクトでヘッドは地面の近く', () => {
    const [pa, pc] = golfAngles(-0.3);
    expect(pc).toBeLessThan(pa - 1.2);
    const { head } = golfPoints(0);
    expect(head[1]).toBeGreaterThan(0);
    expect(head[1]).toBeLessThan(0.12);
  });

  it('モトクロス: 着地で 1 回転し、頂上の時刻は vy / g', () => {
    expect(motoPose(MOTO.flight).a - motoPose(0).a).toBeCloseTo(MOTO.pitch1 - MOTO.pitch0, 10);
    expect(MOTO_W).toBeGreaterThan(0);
    const top = MOTO.vy / G;
    expect(motoPose(top).y).toBeGreaterThan(motoPose(top - 0.05).y);
    expect(motoPose(top).y).toBeGreaterThan(motoPose(top + 0.05).y);
  });

  it('速さと明暗の変わる回数は正', () => {
    for (const [s] of SUBJECTS) {
      const [v, h] = fastest(s, base);
      expect(v).toBeGreaterThan(0);
      expect(h).toBeGreaterThan(0);
      expect(flicker(s, base)).toBeGreaterThanOrEqual(0);
    }
    expect(flicker('prop', base)).toBe(80);
  });
});

describe('表記', () => {
  it('シャッター速度は 1/n', () => {
    expect(shutter(1 / 2000)).toBe('1/2000');
    expect(shutter(1 / 125)).toBe('1/125');
  });
  it('計算結果は有効数字 3 桁で末尾の 0 を残す', () => {
    expect(sig3(0.5)).toBe('0.500');
    expect(sig3(1690.4)).toBe('1690');
    expect(sig3(0)).toBe('0');
  });
});

describe('立体', () => {
  it('球を三角形にすると、頂点は表面に乗り、法線は外を向く', () => {
    const { pos, nrm, idx } = polygonize(sBall([0.1, 0, 0], 0.5), [-0.6, -0.6, -0.6], [0.8, 0.6, 0.6], 0.05);
    expect(idx.length).toBeGreaterThan(3000);
    for (let i = 0; i < pos.length; i += 3) {
      const p = [pos[i] - 0.1, pos[i + 1], pos[i + 2]];
      expect(Math.hypot(...p)).toBeCloseTo(0.5, 3);
      expect(p[0] * nrm[i] + p[1] * nrm[i + 1] + p[2] * nrm[i + 2]).toBeCloseTo(0.5, 3);
    }
    // どの辺も、向きを変えてちょうど 2 枚の三角形が使う（穴がない）
    const edge = new Map<string, number>();
    for (let i = 0; i < idx.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [idx[i + k], idx[i + ((k + 1) % 3)]];
        const key = a < b ? `${a} ${b}` : `${b} ${a}`;
        edge.set(key, (edge.get(key) ?? 0) + (a < b ? 1 : -1));
      }
    expect([...edge.values()].every((v) => v === 0)).toBe(true);
  });

  it('多角形までの距離は、内側で負になる', () => {
    const d = poly2([
      [0, 0],
      [2, 0],
      [2, 1],
      [0, 1],
    ]);
    expect(d(1, 0.5)).toBeCloseTo(-0.5, 12);
    expect(d(3, 0.5)).toBeCloseTo(1, 12);
    expect(d(3, 2)).toBeCloseTo(Math.SQRT2, 12);
  });

  it('GPU へ送る形に詰めても、値が残る', () => {
    const M = new Mesh();
    M.tri([0, 0, -2], [1, 0, 3], [0, 1, 0], mat('#ff8000', 0.25, 0.5, 9));
    const { data, count, z } = M.pack();
    expect([count, z, data.byteLength]).toEqual([3, [-2, 3], 3 * STRIDE]);
    const v = new DataView(data, STRIDE);
    expect([v.getFloat32(0, true), v.getFloat32(8, true)]).toEqual([1, 3]);
    for (let k = 0; k < 3; k++) {
      expect(v.getInt16(12 + 2 * k, true) / 32767).toBeCloseTo(M.data[FLOATS + 3 + k], 4);
      expect(v.getUint16(20 + 2 * k, true) / 65535).toBeCloseTo(M.data[FLOATS + 6 + k], 4);
    }
    expect(v.getInt16(18, true) / 32767).toBeCloseTo(0.5, 4);
    expect(v.getUint16(26, true) / 65535).toBeCloseTo(0.25, 4);
    expect(v.getUint8(32)).toBe(9);
  });

  it('文字の行の範囲は重ならず、絵の中に収まる', () => {
    const c = cells(STREET_LABELS);
    c.forEach(([u0, v0, u1, v1], i) => {
      expect([u0, v0]).toEqual([0, i / c.length]);
      expect(u1).toBeLessThanOrEqual(1);
      expect(v1).toBeCloseTo((i + 1) / c.length, 12);
    });
  });

  it.each(SUBJECTS.map(([k]) => k))('%s の立体は、どの部品も数でない値を含まない', { timeout: 60_000 }, (s) => {
    for (const [name, p] of Object.entries(build(s))) {
      expect(p.count, name).toBeGreaterThan(300);
      expect(p.count % 3, name).toBe(0);
      const F = new Float32Array(p.data);
      let ok = true;
      for (let i = 0; i < p.count; i++) for (let k = 0; k < 3; k++) ok &&= Number.isFinite(F[(i * STRIDE) / 4 + k]);
      expect(ok, name).toBe(true);
    }
  });
});
