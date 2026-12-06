import { describe, expect, it } from 'vitest';
import {
  type Branch,
  branchLength,
  CH0,
  LEGS_P,
  makeChannel,
  shape,
  strikeCount,
  strokeTimes,
  turnAngles,
} from '../src/tools/thunder/channel';

describe('放電路', () => {
  it('同じ種なら同じ形、違う種なら違う形', () => {
    const a = makeChannel(CH0),
      b = makeChannel(CH0),
      c = makeChannel({ ...CH0, seed: 2 });
    expect(Array.from(a[0].p)).toEqual(Array.from(b[0].p));
    expect(Array.from(c[0].p)).not.toEqual(Array.from(a[0].p));
  });
  it('区間の向きの変化の平均は turn（Hill の 16°）に近く、区間の長さは lmin〜lmax で平均 8 m', () => {
    const all: number[] = [],
      lens: number[] = [];
    for (let s = 1; s <= 20; s++)
      for (const b of makeChannel({ ...CH0, seed: s })) {
        all.push(...turnAngles(b.p));
        for (let i = 3; i < b.p.length; i += 3)
          lens.push(Math.hypot(b.p[i] - b.p[i - 3], b.p[i + 1] - b.p[i - 2], b.p[i + 2] - b.p[i - 1]));
      }
    const mean = all.reduce((x, y) => x + y, 0) / all.length;
    expect(mean).toBeGreaterThan(14);
    expect(mean).toBeLessThan(18);
    /* 地面で止めた区間だけ短くなりうる */
    expect(lens.filter((l) => l > CH0.lmax + 1e-9).length).toBe(0);
    expect(lens.filter((l) => l < CH0.lmin - 1e-9).length / lens.length).toBeLessThan(0.01);
    expect(lens.reduce((x, y) => x + y, 0) / lens.length).toBeCloseTo(8, 0);
  });
  it('本流は地面から雲の中まで上がり、雲の中の道はすべて本流につながって向きの長さの合計を保つ', () => {
    const sh = shape(CH0),
      bs = makeChannel({ ...CH0, strokes: 1 }),
      [m] = bs,
      zs = m.p.filter((_, i) => i % 3 === 2),
      cloud = bs.slice(1).filter((b) => b.k === 0 && b.p[b.p.length - 1] > 0),
      points = new Set<string>();
    expect(sh.legs.length).toBe(2);
    expect(m.p[2]).toBe(0);
    expect(Math.max(...zs)).toBeGreaterThanOrEqual(CH0.base);
    for (let i = 0; i < m.p.length; i += 3) points.add(`${m.p[i]},${m.p[i + 1]},${m.p[i + 2]}`);
    /* どの道も、本流かほかの雲の中の道の頂点から始まる */
    for (const b of cloud) for (let i = 0; i < b.p.length; i += 3) points.add(`${b.p[i]},${b.p[i + 1]},${b.p[i + 2]}`);
    for (const b of cloud) expect(points.has(`${b.p[0]},${b.p[1]},${b.p[2]}`)).toBe(true);
    /* 本流の接地から雲の中までの道を除いた長さの合計が、向きの長さの合計以上 */
    const inCloud = cloud.reduce((x, b) => x + branchLength(b.p), 0) + branchLength(m.p) - CH0.base;
    expect(inCloud).toBeGreaterThan(sh.legs[0].len + sh.legs[1].len - CH0.base);
  });
  it('雲を出る時点で複数の枝に分かれ、雲の底の下で横に広がる', () => {
    const counts: number[] = [],
      spreads: number[] = [],
      z = CH0.base - 100;
    for (let seed = 1; seed <= 100; seed++) {
      const xs: number[] = [];
      for (const b of makeChannel({ ...CH0, seed, strokes: 1 }))
        for (let i = 3; i < b.p.length; i += 3)
          if ((b.p[i - 1] - z) * (b.p[i + 2] - z) < 0) {
            xs.push(b.p[i]);
            break;
          }
      counts.push(xs.length);
      spreads.push(Math.max(...xs) - Math.min(...xs));
    }
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(2);
    expect(med(counts)).toBeGreaterThanOrEqual(3);
    expect(med(spreads)).toBeGreaterThan(300);
  });
  it('雲の中の向きの数は LEGS_P に近い', () => {
    const N = 4000,
      legs = [0, 0, 0, 0];
    for (let seed = 1; seed <= N; seed++) legs[shape({ ...CH0, seed }).legs.length]++;
    for (let k = 0; k < legs.length; k++) expect(Math.abs(legs[k] / N - LEGS_P[k])).toBeLessThan(0.03);
  });
  it('本流の接地点が原点で、雲の中へ続く根元は雲の底の高さにある', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const [m] = makeChannel({ ...CH0, seed, strokes: 1, cloud: 100 });
      expect(Array.from(m.p.subarray(0, 3))).toEqual([0, 0, 0]);
      expect(Math.max(...m.p.filter((_, i) => i % 3 === 2))).toBeGreaterThanOrEqual(CH0.base);
    }
  });
  it('止まった枝は地面に届かず、根元が本流かほかの枝の頂点につながる', () => {
    const key = (p: Float64Array, i: number) => `${p[i]},${p[i + 1]},${p[i + 2]}`;
    for (let seed = 1; seed <= 40; seed++) {
      const bs = makeChannel({ ...CH0, seed, strokes: 1 }),
        points = new Set<string>(),
        dead = bs.filter((b) => b.k === 1);
      for (const b of bs) for (let i = 0; i < b.p.length; i += 3) points.add(key(b.p, i));
      expect(dead.length).toBeGreaterThan(0);
      for (const b of dead) {
        expect(b.p[b.p.length - 1]).toBeGreaterThan(0);
        /* 根元の点が、自分のほかの放電路にもある */
        const root = key(b.p, 0),
          shared = bs.some(
            (o) =>
              o !== b && o.p.length && Array.from({ length: o.p.length / 3 }, (_, i) => key(o.p, 3 * i)).includes(root),
          );
        expect(shared).toBe(true);
      }
    }
  });
  it('止まった枝のエネルギーは本流より弱く、合計は枝の形によらず eTree に近い', () => {
    const sums: number[] = [];
    for (let seed = 1; seed <= 200; seed++) {
      const dead = makeChannel({ ...CH0, seed, strokes: 1, cloud: 100 }).filter((b) => b.k === 1);
      let sum = 0;
      for (const b of dead) {
        expect(b.e).toBeLessThanOrEqual(CH0.e * 0.3);
        sum += (b.e / CH0.e) * branchLength(b.p);
      }
      sums.push(sum);
    }
    sums.sort((x, y) => x - y);
    expect(sums[100] / CH0.eTree).toBeGreaterThan(0.9);
    expect(sums[100] / CH0.eTree).toBeLessThan(1.1);
    expect(sums[20] / CH0.eTree).toBeGreaterThan(0.75);
    expect(sums[180] / CH0.eTree).toBeLessThan(1.25);
  });
  it('枝の数と総延長は決めた範囲にあり、接地点は雲の底の真下から離れる', () => {
    const cnt: number[] = [],
      tot: number[] = [],
      side: number[] = [];
    for (let seed = 1; seed <= 200; seed++) {
      const bs = makeChannel({ ...CH0, seed, strokes: 1, cloud: 100 }),
        m = bs[0].p,
        dead = bs.filter((b) => b.k === 1);
      cnt.push(dead.length);
      tot.push(dead.reduce((x, b) => x + branchLength(b.p), 0));
      let i = 0;
      while (i < m.length - 3 && m[i + 2] < CH0.base) i += 3;
      side.push(Math.hypot(m[i], m[i + 1]));
    }
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
    expect(med(cnt)).toBeGreaterThan(12);
    expect(med(cnt)).toBeLessThan(50);
    expect(med(tot)).toBeGreaterThan(5000);
    expect(med(tot)).toBeLessThan(20000);
    expect(med(side)).toBeGreaterThan(50);
    expect(med(side)).toBeLessThan(1500);
  });
  it('地面に届く枝: 割合は測定の 1.3〜15.3 % の中で、本流から離れた所に届く', () => {
    const N = 600;
    let n = 0;
    for (let seed = 1; seed <= N; seed++) {
      const bs = makeChannel({ ...CH0, seed, strokes: 1, cloud: 100 }),
        forks = bs.filter((b) => b.k === 0 && b.p[b.p.length - 1] <= 0);
      expect(strikeCount(bs)).toBe(forks.length + 1);
      if (forks.length) n++;
      for (const f of forks) {
        const k = f.p.length;
        expect(f.p[k - 1]).toBe(0);
        expect(Math.hypot(f.p[k - 3], f.p[k - 2])).toBeGreaterThan(50);
      }
    }
    expect(n / N).toBeGreaterThan(0.05);
    expect(n / N).toBeLessThan(0.153);
  });
  it('雲の中へ進まない雷は、2 回目からも落雷点から雲の底までを通る', () => {
    let seed = 1;
    while (shape({ ...CH0, seed }).legs.length) seed++;
    const bs = makeChannel({ ...CH0, seed }),
      later = bs.filter((b) => b.t > 0);
    expect(later).toHaveLength(CH0.strokes - 1);
    for (const b of later) expect(Array.from(b.p)).toEqual(Array.from(bs[0].p));
  });
  it('多重雷: 2 回目からは本流の根元を通り、雲の中で分かれて grow だけ伸びる。回数を増やしても前の回は変わらない', () => {
    const four = makeChannel(CH0),
      eight = makeChannel({ ...CH0, strokes: 8 }),
      /* 放電ごとの本流（最初の本流と、2 回目からの本流） */
      mains = (bs: Branch[]) => bs.filter((b, i) => i === 0 || b.t > 0);
    expect(strokeTimes(four)).toHaveLength(4);
    expect(strokeTimes(eight)).toHaveLength(8);
    expect(strokeTimes(eight).slice(0, 4)).toEqual(strokeTimes(four));
    expect(
      mains(eight)
        .slice(0, 4)
        .map((b) => Array.from(b.p)),
    ).toEqual(mains(four).map((b) => Array.from(b.p)));
    const [m, ...rest] = mains(four);
    for (const b of rest) {
      expect(Array.from(b.p.subarray(0, 300))).toEqual(Array.from(m.p.subarray(0, 300)));
      expect(b.e).toBeCloseTo(CH0.e * CH0.eSub);
    }
    expect(makeChannel({ ...CH0, strokes: 1 }).filter((b) => b.t > 0)).toHaveLength(0);
  });
  it('放電の間隔の幾何平均は gap（Saba ほか 2006 の 61 ms）に近い', () => {
    const logs: number[] = [];
    for (let seed = 1; seed <= 200; seed++) {
      const t = strokeTimes(makeChannel({ ...CH0, seed, strokes: 8, cloud: 100, grow: 100 }));
      for (let k = 1; k < t.length; k++) logs.push(Math.log(t[k] - t[k - 1]));
    }
    const gm = Math.exp(logs.reduce((x, y) => x + y, 0) / logs.length);
    expect(gm).toBeGreaterThan(CH0.gap * 0.85);
    expect(gm).toBeLessThan(CH0.gap * 1.15);
  });
});
