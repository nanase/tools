/** GPS のページ: 衛星の配置・PRN コード・測位の計算と、シーンの進み方 */
import { describe, expect, it } from 'vitest';
import { clockErr, clockPos } from '../src/tools/gps/dial';
import { solve } from '../src/tools/gps/fix';
import { add, C, dot, len, ORBIT, RE, SPIN, satAt, site, sub, type V3 } from '../src/tools/gps/orbit';
import type { Scene } from '../src/tools/gps/path';
import { chips } from '../src/tools/gps/prn';
import { Show } from '../src/tools/gps/show';
import { Spread } from '../src/tools/gps/spread';
import { STEPS } from '../src/tools/gps/steps';
import type { Box } from '../src/tools/gps/tags';
import { buildTown } from '../src/tools/gps/town';
import { World } from '../src/tools/gps/world';

/** 行列の逆行列の対角から出した HDOP。画面の計算とは別に、余因子で求める */
function hdop(dirs: readonly V3[]): number {
  const A = dirs.map((d) => [-d[0], -d[1], -d[2], 1]),
    M = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => A.reduce((s, r) => s + r[i] * r[j], 0))),
    det = (m: number[][]): number =>
      m.length === 1
        ? m[0][0]
        : m[0].reduce((s, v, c) => s + (c % 2 ? -v : v) * det(m.slice(1).map((r) => r.filter((_, k) => k !== c))), 0),
    q = (k: number): number => det(M.filter((_, i) => i !== k).map((r) => r.filter((_, j) => j !== k))) / det(M);
  return Math.sqrt(q(0) + q(1));
}
const START = 870 * 60;

describe('衛星の配置', () => {
  it('どの衛星も軌道の半径の上にあり、半恒星日で同じ向きに戻る', () => {
    const half = Math.PI / SPIN;
    for (let i = 0; i < 24; i++) {
      expect(len(satAt(i, 12345))).toBeCloseTo(ORBIT, 0);
      /* 地球は半回転しているので、地球に固定した座標では経度だけが 180° 違う */
      const [x, y, z] = satAt(i, 1000),
        b = satAt(i, 1000 + half);
      expect(len(sub(b, [-x, -y, z]))).toBeLessThan(1);
    }
  });
  it('地球のどこでも、いつでも、5° より上に 4 機以上ある', () => {
    let least = 99;
    for (let t = 0; t < 86164; t += 1200)
      for (let lat = -90; lat <= 90; lat += 15)
        for (let lon = -180; lon < 180; lon += 20) {
          const s = site(lat, lon);
          let n = 0;
          for (let i = 0; i < 24; i++) {
            const v = sub(satAt(i, t), s.pos);
            if (dot(v, s.u) / len(v) > Math.sin((5 * Math.PI) / 180)) n++;
          }
          least = Math.min(least, n);
        }
    expect(least).toBeGreaterThanOrEqual(4);
  });
});

describe('PRN コード', () => {
  /** IS-GPS-200N の表 3-Ia の、初めの 10 チップ（8 進）。PRN 1 から順に並べる */
  const FIRST =
    '1440 1620 1710 1744 1133 1455 1131 1454 1626 1504 1642 1750 1764 1772 1775 1776 1156 1467 1633 1715 1746 1763 1063 1706 1743 1761 1770 1774 1127 1453 1625 1712'.split(
      ' ',
    );
  it('初めの 10 チップが仕様の表と合う', () => {
    FIRST.forEach((v, k) => {
      expect(Number.parseInt(chips(k + 1, 10).join(''), 2).toString(8), `PRN ${k + 1}`).toBe(v);
    });
  });
  it('1,023 チップで繰り返し、ずらすか別の衛星と比べるとほとんど一致しない', () => {
    const N = 1023,
      a = chips(21, 2 * N).map((v) => 1 - 2 * v),
      b = chips(27, N).map((v) => 1 - 2 * v),
      sum = (u: number[], v: number[], k: number): number =>
        u.slice(0, N).reduce((s, x, i) => s + x * v[(i + k) % N], 0);
    expect(a.slice(N)).toEqual(a.slice(0, N));
    expect(sum(a, a, 0)).toBe(N);
    for (let k = 1; k < N; k += 7) {
      expect(Math.abs(sum(a, a, k))).toBeLessThanOrEqual(65);
      expect(Math.abs(sum(b, a, k))).toBeLessThanOrEqual(65);
    }
  });
});

describe('測位', () => {
  const w = new World(START),
    four = w.four(w.seen),
    p = four.map((q) => q.pos);
  it('誤差のない擬似距離なら、時計がずれていても元の場所と時計のずれに戻る', () => {
    for (const err of [0, 0.0043, -0.009, 2, -3600]) {
      const f = solve(
        p,
        four.map((q) => q.r + C * err),
        add(w.s.pos, w.s.e, 40e3),
      );
      expect(f, String(err)).not.toBeNull();
      if (!f) continue;
      expect(len(sub(f.x, w.s.pos))).toBeLessThan(0.05);
      expect(f.b / C).toBeCloseTo(err, 9);
    }
  });
  it('地球の中心から解き始めても戻る', () => {
    const f = solve(
      p,
      four.map((q) => q.r + C * 0.002),
      [0, 0, 0],
    );
    expect(len(sub(f?.x ?? [0, 0, 0], w.s.pos))).toBeLessThan(0.05);
  });
  it('3 機では、時計のずれの見込みによって場所が変わる', () => {
    const at = (b: number): V3 =>
      solve(
        p.slice(0, 3),
        four.slice(0, 3).map((q) => q.r + b),
        w.s.pos,
      )?.x ?? [0, 0, 0];
    expect(len(sub(at(0), w.s.pos))).toBeLessThan(0.05);
    expect(len(sub(at(0.001 * C), w.s.pos))).toBeGreaterThan(50e3);
  });
  it('衛星が同じ向きに並ぶと解けない', () => {
    expect(solve([p[0], p[0], p[0], p[0]], [1, 1, 1, 1], w.s.pos)).toBeNull();
  });
});

describe('受信のシーンの誤差', () => {
  const w = new World(START),
    up = w.sats.filter((q) => q.up),
    /** 街の座標と同じ（右・上・手前）の並びにする */
    see = (q: (typeof up)[number]) => ({ i: q.i, dir: [q.dir[0], q.dir[2], -q.dir[1]] as V3 }),
    error = (qs: typeof up): number | null => {
      const s = new Spread(200);
      s.aim(qs.map(see));
      return s.error;
    };
  it('3 機までは決まらず、4 機から誤差が出る', () => {
    expect(error(up.slice(0, 3))).toBeNull();
    expect(error(w.four(up))).not.toBeNull();
  });
  it('HDOP に擬似距離の誤差 1.9 m を掛けた値と合う', () => {
    for (const qs of [up, w.four(up)]) {
      const want = 1.9 * hdop(qs.map((q) => q.dir));
      expect((error(qs) as number) / want).toBeGreaterThan(0.93);
      expect((error(qs) as number) / want).toBeLessThan(1.02);
    }
  });
  it('衛星が空の半分にかたよると誤差が増える', () => {
    const half = up.filter((q) => q.dir[0] < 0.25);
    expect(half.length).toBeGreaterThanOrEqual(4);
    expect(error(half) as number).toBeGreaterThan(1.2 * (error(up) as number));
  });
  it('粒の散らばりが、出している誤差と合う', () => {
    const s = new Spread(1500);
    s.aim(up.map(see));
    s.snap();
    let v = 0;
    for (let k = 0; k < s.n; k++) v += s.now[k * 3] ** 2 + s.now[k * 3 + 2] ** 2;
    expect(Math.sqrt(v / s.n) / (s.error as number)).toBeCloseTo(1, 1);
  });
});

describe('時計のつまみ', () => {
  it('位置と誤差を行き来しても変わらず、両端が 1 時間になる', () => {
    for (let p = -1; p <= 1; p += 0.05) expect(clockPos(clockErr(p))).toBeCloseTo(p, 9);
    expect(clockErr(1)).toBeCloseTo(3600, 6);
    expect(clockErr(-0.6)).toBeCloseTo(-0.009, 9);
  });
});

describe('シーンの進み方', () => {
  const town = buildTown();
  const stage = (w = 1280, h = 640): Show => {
    const s = new Show(new World(START), town);
    s.cam.w = w;
    s.cam.h = h;
    s.tall = w / h < 1.05;
    return s;
  };
  const run = (s: Show, sec: number, dt = 0.05): void => {
    for (let t = 0; t < sec; t += dt) {
      s.step(dt);
      s.shot(1, false);
    }
  };
  const prn = (qs: readonly { prn: number }[]): number[] => qs.map((q) => q.prn).sort((a, b) => a - b);

  it('受信の解説と時刻で、同じ 4 機を使う', () => {
    const s = stage();
    s.explain(1);
    run(s, 14);
    const got = prn(s.fixed.map((i) => s.w.sats[i]));
    expect(got).toHaveLength(4);
    s.explain(0);
    s.go('clock');
    expect(prn(s.main)).toEqual(got);
    expect(prn(stage().main)).toEqual(got);
  });
  it('受信の解説では、3 機で場所が決まらないまま止まる', () => {
    const s = stage();
    s.explain(1);
    run(s, 7.2);
    expect(s.fixed).toHaveLength(3);
    expect(s.error).toBeNull();
    run(s, 5);
    expect(s.fixed).toHaveLength(4);
    expect(s.error).toBeLessThan(10);
  });
  it('時刻では、4 機がそろうと時計が合って元の場所に決まり、1 機を隠すと決まらない', () => {
    const s = stage();
    s.go('clock');
    run(s, 22);
    expect(s.solved).toBe(true);
    expect(s.w.err).toBe(0);
    expect(len(sub(s.found as V3, s.w.s.pos))).toBeLessThan(1);
    s.w.off.add(s.main[0].i);
    run(s, 4);
    expect(s.solved).toBe(false);
  });
  it('時刻で別の場所を選ぶと、そこから見える 4 機に替わる', () => {
    const s = stage();
    s.go('clock');
    run(s, 9);
    s.move(-33.9, 151.2);
    expect(s.main.every((q) => q.el > 0)).toBe(true);
    run(s, 14);
    expect(s.solved).toBe(true);
    expect(len(sub(s.found as V3, site(-33.9, 151.2).pos))).toBeLessThan(1);
  });
  it('軌道の解説は地球をめぐり、閉じるか別のシーンへ移ると元の場所に戻る', () => {
    for (const leave of [(s: Show) => s.explain(0), (s: Show) => s.go('clock')]) {
      const s = stage(),
        home = [s.w.lat, s.w.lon];
      s.go('orbit');
      s.explain(1);
      run(s, 14);
      expect([s.w.lat, s.w.lon]).not.toEqual(home);
      expect(s.w.seen.length).toBeGreaterThanOrEqual(4);
      leave(s);
      expect([s.w.lat, s.w.lon]).toEqual(home);
      expect(s.main.every((q) => q.el > 0)).toBe(true);
    }
  });
  it('信号では、どの衛星の時間も距離を光の速さで割った値で止まる', () => {
    const s = stage();
    s.go('wave');
    run(s, 12);
    for (const t of s.tags.list) if (t.ms !== null) expect(t.ms).toBeCloseTo((s.w.sats[t.i].r / C) * 1000, 6);
    expect(s.tags.list.some((t) => t.ms !== null)).toBe(true);
  });
  it('どのシーンへ移っても、カメラは地面より上にある', () => {
    const s = stage(412, 640);
    for (const to of ['wave', 'rx', 'clock', 'orbit', 'rx'] as Scene[]) {
      s.go(to);
      for (let t = 0; t < 7.5; t += 0.05) {
        s.step(0.05);
        expect(len(s.cam.pos)).toBeGreaterThan(RE);
      }
    }
  });

  /** 札が占める所 [画素] */
  const box = (s: Show, t: { x: number; y: number }): Box => {
    const x = ((t.x + 1) / 2) * s.cam.w,
      y = ((1 - t.y) / 2) * s.cam.h;
    return [x - 15, y - 21, x + 15, y - 1];
  };
  const over = (a: Box, b: Box): boolean => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

  it('受信できている衛星の番号は、狭い画面でもすべて出て、ボタンともほかの番号とも重ならない', () => {
    for (const [w, h, covers] of [
      [
        412,
        638,
        [
          [8, 8, 370, 58],
          [8, 66, 78, 110],
          [8, 580, 318, 630],
          [326, 586, 370, 630],
        ] as Box[],
      ],
      [
        1280,
        640,
        [
          [12, 12, 274, 58],
          [286, 12, 356, 58],
          [12, 580, 396, 628],
          [1090, 584, 1134, 628],
        ] as Box[],
      ],
    ] as const) {
      const s = stage(w, h);
      s.tags.avoid = covers;
      run(s, 16);
      expect(s.fixed.length).toBeGreaterThanOrEqual(6);
      const shown = s.tags.list.map((t) => t.i);
      for (const i of s.fixed) expect(shown, `${w} px の PRN ${s.w.sats[i].prn}`).toContain(i);
      const boxes = s.tags.list.map((t) => box(s, t));
      boxes.forEach((b, k) => {
        expect(b[0]).toBeGreaterThanOrEqual(0);
        expect(b[2]).toBeLessThanOrEqual(w);
        for (const c of covers) expect(over(b, c)).toBe(false);
        for (const o of boxes.slice(k + 1)) expect(over(b, o)).toBe(false);
      });
    }
  });
});

describe('しくみの文', () => {
  it('1 文で終わり、45 字に収まる', () => {
    for (const { h, p } of STEPS) {
      expect(p.match(/。/g), h).toHaveLength(1);
      expect([...p].length, h).toBeLessThanOrEqual(45);
    }
  });
});
