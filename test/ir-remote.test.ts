import { describe, expect, it } from 'vitest';
import { CASES, type CaseId, caseOf } from '../src/tools/ir-remote/cases';
import { BTNS, deviceOf, type Fmt, frameOf, HOME, num, OTHER, POWER, parity, UNIT } from '../src/tools/ir-remote/code';
import { STEPS } from '../src/tools/ir-remote/how';
import { Link, shoot } from '../src/tools/ir-remote/link';
import { rayPath, reachMap, shadowMatrix, sourceOf } from '../src/tools/ir-remote/optics';
import { cast, EYE, ROOM, reach, solids, tip } from '../src/tools/ir-remote/room';
import { decode, minE, pulses, receive, us } from '../src/tools/ir-remote/rx';
import { MAP } from '../src/tools/ir-remote/shaders';
import { Tv } from '../src/tools/ir-remote/tv';
import { Eye } from '../src/tools/ir-remote/view';

const FMTS: readonly Fmt[] = ['nec', 'aeha'];
const DARK = { dc: 0.1, lamp: 0 };
/** 強さ e の光を受けて読む */
const heard = (fmt: Fmt, dev: number, n: number, e: number) => {
  const f = frameOf(fmt, dev, n);
  return decode(fmt, deviceOf(fmt, HOME), receive([{ on: f.on, e }], DARK, f.end + 9000).out);
};

describe('点滅の並び', () => {
  it('NEC 形式は 32 ビットで、番号と反転が並び、長さはボタンによらず 121T', () => {
    for (const { n } of BTNS) {
      const f = frameOf('nec', HOME, n);
      expect(f.bits).toHaveLength(32);
      const byte = (i: number) => num(f.bits.slice(i * 8, i * 8 + 8));
      expect([byte(0), byte(1), byte(2), byte(3)]).toEqual([HOME, 255 - HOME, n, 255 - n]);
      expect(f.end).toBe(121 * UNIT.nec);
      expect(f.on[0]).toEqual([0, 16 * UNIT.nec]);
      expect(f.on[1][0]).toBe(24 * UNIT.nec);
    }
  });
  it('家製協の形式は 48 ビットで、確認の値が合う', () => {
    const f = frameOf('aeha', HOME, 5);
    const g = (i: number, n: number) => num(f.bits.slice(i, i + n));
    expect(f.bits).toHaveLength(48);
    expect(g(0, 16)).toBe(deviceOf('aeha', HOME));
    expect(g(16, 4)).toBe(parity(g(0, 16)));
    expect(g(16, 8) ^ g(24, 8) ^ g(32, 8)).toBe(g(40, 8));
  });
  it('0 と 1 は光る長さが同じで、間隔が 2T と 4T', () => {
    for (const fmt of FMTS) {
      const f = frameOf(fmt, HOME, 9);
      f.cell.forEach(([a, b], i) => {
        expect((b - a) / f.T).toBeCloseTo(f.bits[i] ? 4 : 2);
        expect(f.on[i + 1][1] - f.on[i + 1][0]).toBeCloseTo(f.T);
      });
    }
  });
});

describe('受光部と読み取り', () => {
  it('送った番号と読んだ番号が、すべてのボタンと 2 つの形式で合う', () => {
    for (const fmt of FMTS)
      for (const { n } of BTNS) {
        const r = heard(fmt, HOME, n, 1);
        expect([fmt, n, r.end, r.n]).toEqual([fmt, n, 'ok', n]);
      }
  });
  it('受光部の判定は、送った点滅と 0.4 ms 以内でそろう', () => {
    const f = frameOf('nec', HOME, 5);
    const got = pulses(receive([{ on: f.on, e: 1 }], DARK, f.end + 9000).out);
    expect(got).toHaveLength(f.on.length);
    got.forEach(([a, b], i) => {
      expect(Math.abs(a - f.on[i][0])).toBeLessThan(400);
      expect(Math.abs(b - f.on[i][1])).toBeLessThan(400);
    });
  });
  it('読み取れる最小の強さの前後で結果が変わる', () => {
    const min = minE(DARK.dc);
    expect(heard('nec', HOME, 5, min * 1.4).end).toBe('ok');
    expect(heard('nec', HOME, 5, min * 0.4).end).toBe('none');
    expect(minE(100)).toBeGreaterThan(10 * min);
  });
  it('別の機器の番号は読めても従わない', () => {
    for (const fmt of FMTS) expect(heard(fmt, OTHER, 5, 1)).toMatchObject({ end: 'other', n: 5 });
  });
  it('1 ビットだけ変わった番号は、確認の値で見つかる', () => {
    for (const fmt of FMTS)
      for (const i of [3, 18, 30]) {
        const f = frameOf(fmt, HOME, 5);
        /* i 番目の間隔を逆の長さにし、後ろをずらす */
        const by = (f.bits[i] ? -2 : 2) * f.T;
        const on = f.on.map(([a, b], k): [number, number] => (k > i + 1 ? [a + by, b + by] : [a, b]));
        const { out } = receive([{ on, e: 1 }], DARK, f.end + 9000);
        expect([fmt, i, decode(fmt, deviceOf(fmt, HOME), out).end]).toEqual([fmt, i, 'check']);
      }
  });
  it('光がなければ何も読まない', () => {
    expect(decode('nec', HOME, receive([], DARK, 80000).out)).toMatchObject({ end: 'none', n: -1 });
  });
});

describe('もしも', () => {
  const WANT: Record<CaseId, string> = {
    ok: 'ok',
    away: 'none',
    wall: 'ok',
    box: 'none',
    weak: 'none',
    sun: 'len',
    lamp: 'len',
    two: 'len',
    dev: 'other',
  };
  it('説明のとおりの結果になる。ボタンにも形式にもよらない', () => {
    expect(CASES.map((c) => c.v)).toEqual(Object.keys(WANT));
    for (const fmt of FMTS)
      for (const { v } of CASES)
        for (const n of [1, 5, 8, POWER, 32]) {
          const { end } = shoot(caseOf(v), fmt, n).read;
          expect([fmt, v, n, end === 'ok', end === 'other']).toEqual([fmt, v, n, WANT[v] === 'ok', v === 'dev']);
        }
  });
  it('標準のボタンの、読めない理由が変わらない', () => {
    expect(Object.fromEntries(CASES.map(({ v }) => [v, shoot(caseOf(v), 'nec', 5).read.end]))).toEqual(WANT);
  });
  it('電池が減っていても、テレビに近づけると読める', () => {
    const c = caseOf('weak');
    c.me = { x: 3, z: 1.9, yaw: Math.atan2(EYE[0] - 3, 1.9 - EYE[2]) };
    expect(shoot(c, 'nec', 5).read.end).toBe('ok');
  });
  it('場面を書き換えても、次に選んだときは元の置き方に戻る', () => {
    caseOf('ok').me.x = 4;
    expect(caseOf('ok').me.x).toBe(1.65);
  });
});

describe('部屋の光', () => {
  it('まっすぐ届く強さは、距離の 2 乗に反比例する', () => {
    const at = (z: number) => reach(null, { x: EYE[0], z, yaw: 0 }, 130).direct;
    const [a, b] = [at(2), at(3.5)];
    const d = (z: number) => z - 0.147 - EYE[2];
    expect(a / b / (d(3.5) / d(2)) ** 2).toBeCloseTo(1, 1);
  });
  it('正面から 17° ずれると半分になる', () => {
    const at = (yaw: number) => reach(null, { x: EYE[0], z: 4, yaw }, 130).direct;
    expect(at((17 * Math.PI) / 180) / at(0)).toBeCloseTo(0.5, 1);
  });
  it('どの向きの光も、部屋の中で面に当たる', () => {
    const list = solids(caseOf('box').box);
    for (let i = 0; i < 200; i++) {
      const [a, b] = [i * 2.4, Math.acos(1 - (2 * (i + 0.5)) / 200)];
      const d: [number, number, number] = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)];
      const o: [number, number, number] = [2.6, 1.2, 3.4];
      const { t, n } = cast(list, o, d);
      o.forEach((v, k) => {
        expect(v + d[k] * t).toBeGreaterThan(-1e-6);
        expect(v + d[k] * t).toBeLessThan(ROOM[k] + 1e-6);
      });
      expect(d[0] * n[0] + d[1] * n[1] + d[2] * n[2]).toBeLessThan(0);
    }
  });
  it('描くための地図と線に、数でない値が入らない', () => {
    for (const { v } of CASES) {
      const c = caseOf(v);
      const r = reach(c.box, c.me, c.ie);
      const out = new Float32Array(MAP * MAP);
      for (const s of [0, 1] as const) {
        reachMap(solids(c.box), sourceOf(c.me, r, s === 1), s, out);
        expect(out.every(Number.isFinite)).toBe(true);
      }
      expect(rayPath(c.me, r, 0, 1).every(Number.isFinite)).toBe(true);
    }
    for (const day of [true, false]) expect(shadowMatrix(day).every(Number.isFinite)).toBe(true);
  });
  describe('リモコンを -60°〜60° まで回す', () => {
    const RAD = Math.PI / 180;
    /** テレビに向けた向きから deg だけ回したリモコンと、届く光 */
    const turn = (id: CaseId, deg: number) => {
      const { me, box, ie } = caseOf(id);
      const pose = { ...me, yaw: Math.atan2(EYE[0] - me.x, me.z - EYE[2]) + deg * RAD };
      return { pose, r: reach(box, pose, ie) };
    };
    const range = (step: number) => Array.from({ length: 120 / step + 1 }, (_, i) => i * step - 60);

    it('正面の光線は、いつもリモコンの向きに伸びる', () => {
      for (const id of ['ok', 'wall', 'sun', 'box'] as const)
        for (const deg of range(5)) {
          const { pose, r } = turn(id, deg);
          const o = tip(pose);
          /* 初めの線の、初めの頂点と、線の少し先の点 */
          const v = rayPath(pose, r, 0, 1);
          expect(Math.atan2(v[3] - v[0], v[2] - v[5])).toBeCloseTo(pose.yaw, 5);
          expect(Math.atan2(r.spot[0] - o[0], o[2] - r.spot[2])).toBeCloseTo(pose.yaw, 5);
          /* 高さのずれは 3° まで */
          expect(Math.abs(v[4] - v[1]) / 0.05).toBeLessThan(Math.sin(3 * RAD));
        }
    });
    it('受光部への線は、向きをそらすほどなめらかに薄くなる', () => {
      for (const id of ['ok', 'wall', 'sun'] as const) {
        const s = range(1).map((deg) => turn(id, deg).r.straight);
        const top = s.indexOf(Math.max(...s));
        expect(Math.abs(top - 60)).toBeLessThanOrEqual(1);
        s.slice(1).forEach((v, i) => {
          if (i >= top) expect(v).toBeLessThanOrEqual(s[i]);
          else expect(v).toBeGreaterThanOrEqual(s[i]);
          expect(Math.abs(v - s[i])).toBeLessThan(0.05);
        });
        expect(s[60 + 30] / s[60]).toBeLessThan(0.5);
        expect(s[60 + 60]).toBeLessThan(0.03);
      }
    });
    it('反射した線も、急に現れたり消えたりしない', () => {
      for (const id of ['ok', 'wall', 'sun'] as const) {
        const v = range(0.5).map((deg) => turn(id, deg).r.via);
        expect(v[120]).toBe(0);
        expect(Math.max(...v)).toBeGreaterThan(0.6);
        v.slice(1).forEach((q, i) => {
          expect(Math.abs(q - v[i])).toBeLessThan(0.1);
        });
      }
    });
    it('箱でさえぎられている間は、受光部への線を描かない', () => {
      for (const deg of range(5)) expect(turn('box', deg).r.straight).toBe(0);
      expect(turn('box', 0).r.boxed).toBe(true);
      expect(turn('box', 40).r.boxed).toBe(false);
    });
  });
  it('画面の点と床の点を行き来できる', () => {
    const eye = new Eye();
    eye.set(0.1, 0.05, 900, 392);
    const [u, v] = eye.proj([2, 0.53, 3]);
    const [x, z] = eye.floor(u, v, 0.53);
    expect(x).toBeCloseTo(2);
    expect(z).toBeCloseTo(3);
  });
});

describe('1 回の送信', () => {
  const make = (still = false) => {
    const seen: string[] = [];
    const l = new Link(false, still, { shot: () => seen.push('shot'), tv: () => seen.push('tv') });
    return { l, seen };
  };
  const run = (l: Link, max = 2000) => {
    let i = 0;
    while (l.run && i++ < max) l.step(1 / 60);
    return i / 60;
  };
  it('届き終えるとテレビが動く', () => {
    const { l, seen } = make();
    l.press(7);
    expect(l.run).toBe(true);
    const s = run(l);
    expect(s).toBeGreaterThan(6);
    expect(s).toBeLessThan(9);
    expect(l.tv.ch).toBe(7);
    expect(l.said).toBe('7 チャンネルになりました。');
    expect(seen).toContain('tv');
  });
  it('読めなければテレビは変わらない', () => {
    const { l } = make();
    const { ch } = l.tv;
    l.c = caseOf('away');
    l.press(ch === 7 ? 6 : 7);
    run(l);
    expect(l.tv.ch).toBe(ch);
    expect(l.said).toBe('光が弱くて点滅を見分けられません。');
  });
  it('動きを減らす設定では、すぐに終わった所を見せる', () => {
    const { l } = make(true);
    l.press(3);
    expect([l.run, l.tv.ch]).toEqual([false, 3]);
  });
  it('実際の速さで音量を押し続けると、108 ms ごとに変わる', () => {
    const { l } = make();
    l.pace = 'real';
    l.held = 32;
    const from = l.tv.vol;
    l.press(32);
    for (let i = 0; i < 60; i++) l.step(1 / 60);
    expect(l.tv.vol - from).toBeGreaterThanOrEqual(8);
    expect(l.tv.vol - from).toBeLessThanOrEqual(10);
  });
  it('電源を切ると、番号のボタンを押しても画面は消えたまま', () => {
    const tv = new Tv();
    tv.apply(POWER);
    expect(tv.on).toBe(false);
    tv.apply(4);
    expect(tv.on).toBe(false);
  });
  it('標本の時刻は一定の間隔', () => {
    expect(us(304)).toBeCloseTo(1000);
  });
});

describe('しくみの図', () => {
  it('図の大きさがそろい、数でない値が入らない', () => {
    for (const s of STEPS) expect(s.fig).toMatch(/^<svg viewBox="0 0 160 86"/);
    expect(STEPS.map((s) => s.fig).join('')).not.toMatch(/NaN|undefined/);
  });
});
