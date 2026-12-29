/** チューブラーベルの計算: 管の振動とふた、18 本の管の高さ、叩く位置とハンマー、余韻、波形、曲の音域とハンマーの動き */
import { describe, expect, it } from 'vitest';
import { RATE } from '../src/lib/audio/struck-sound';
import { ALL, CORE, HI, into, isCore, kana, LO, NT, tubes } from '../src/tools/tubular-bells/chimes';
import { Hands } from '../src/tools/tubular-bells/hands';
import { STEPS } from '../src/tools/tubular-bells/how';
import { DIST, HANGAT, HIT, LEN, VOL } from '../src/tools/tubular-bells/params';
import { slots, spot } from '../src/tools/tubular-bells/scene';
import { SONGS, songOf, voice } from '../src/tools/tubular-bells/songs';
import { HAMMERS, HANG, level, plain, render, strike } from '../src/tools/tubular-bells/tone';
import { at, hz, makeTube, NP, nodes, pitchOf, TUBE } from '../src/tools/tubular-bells/tube';

const cents = (a: number, b: number): number => 1200 * Math.log2(a / b),
  C4 = tubes[0];

describe('管の振動', () => {
  it('ふたのない細長い管は、両端自由の棒の理論値になる', () => {
    /* 長さに比べて細い管では、せん断と回転の影響が小さく、オイラー梁の値へ近づく */
    const { od, wall, E, rho } = TUBE,
      L = 6,
      r = Math.sqrt((od ** 2 + (od - 2 * wall) ** 2) / 16),
      f1 = (4.730041 ** 2 / (2 * Math.PI * L * L)) * r * Math.sqrt(E / rho),
      { modes } = makeTube(L, 4, 0);
    expect(modes[0].f / f1).toBeCloseTo(1, 2);
    [1, 2.7565, 5.4039, 8.933].forEach((q, i) => {
      expect(modes[i].f / modes[0].f).toBeCloseTo(q, 1);
    });
    const [a, b] = nodes(modes[0].w);
    expect(a).toBeCloseTo(0.2242, 3);
    expect(a + b).toBeCloseTo(1, 6);
  });
  it('k 番目の部分音の節は k + 1 個で、上端は節にならない', () => {
    for (const t of tubes)
      t.modes.slice(0, 8).forEach(({ w }, i) => {
        const top = w.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
        expect(nodes(w)).toHaveLength(i + 2);
        expect(Math.abs(w[0]) / top).toBeGreaterThan(0.3);
      });
  });
  it('ふたはすべての部分音を下げ、低い部分音ほど大きく下げる', () => {
    const bare = makeTube(C4.L, 6, 0),
      down = C4.modes.slice(0, 6).map((m, i) => cents(m.f, bare.modes[i].f));
    down.forEach((v, i) => {
      expect(v).toBeLessThan(-50);
      if (i) expect(v).toBeGreaterThan(down[i - 1]);
    });
  });
  it('割合の位置の振れは点の間を補い、範囲の外では端の値にする', () => {
    const { w } = C4.modes[1];
    expect(at(w, 0)).toBe(w[0]);
    expect(at(w, 1)).toBe(w[NP - 1]);
    expect(at(w, 2)).toBe(w[NP - 1]);
    expect(at(w, 0.5 / (NP - 1))).toBeCloseTo((w[0] + w[1]) / 2, 12);
  });
});

describe('18 本の管', () => {
  it('どの管も、聞こえる高さが音の名前の高さに 1 セント以内で合い、低い管ほど長い', () => {
    expect(tubes).toHaveLength(NT);
    tubes.forEach((t, i) => {
      expect(Math.abs(cents(pitchOf(t), hz(LO + i))), `${LO + i}`).toBeLessThan(1);
      if (i) expect(t.L).toBeLessThan(tubes[i - 1].L);
    });
  });
  it('4・5・6 番目の部分音はおよそ 2 : 3 : 4 に並び、聞こえる高さの部分音はない', () => {
    for (const t of tubes) {
      const p = pitchOf(t);
      expect(Math.abs(t.modes[4].f / p / 3 - 1)).toBeLessThan(0.035);
      expect(Math.abs(t.modes[5].f / p / 4 - 1)).toBeLessThan(0.035);
      for (const { f } of t.modes) expect(Math.abs(cents(f, p))).toBeGreaterThan(200);
    }
    expect(Array.from({ length: 8 }, (_, k) => k).filter(isCore)).toEqual([3, 4, 5]);
    expect(CORE & ALL).toBe(CORE);
  });
  it('解説に書いた C4 の値と合う', () => {
    expect(C4.L * 100).toBeCloseTo(144.8, 1);
    expect(tubes[NT - 1].L * 100).toBeCloseTo(85.9, 1);
    expect(C4.modes.slice(0, 6).map((m) => Math.round(m.f))).toEqual([59, 164, 320, 526, 777, 1071]);
  });
  it('音域の外の音は、同じ名前の音へオクターブ単位で移す', () => {
    for (let n = 0; n < 128; n++) {
      const m = into(n);
      expect(m).toBeGreaterThanOrEqual(LO);
      expect(m).toBeLessThanOrEqual(HI);
      expect(kana(m)).toBe(kana(n));
      if (n >= LO && n <= HI) expect(m).toBe(n);
    }
  });
  it('同じ列の管は重ならず、低い管も床に届かない', () => {
    for (const acc of [false, true]) {
      const row = slots.filter((s) => s.acc === acc);
      for (let i = 1; i < row.length; i++) expect(row[i].x - row[i - 1].x).toBeGreaterThan(TUBE.od * 1000 + 20);
    }
    for (const s of slots) expect(s.y - s.L).toBeGreaterThan(-1560);
  });
});

describe('音', () => {
  it('節を叩くと、その部分音は鳴らない', () => {
    const [n] = nodes(C4.modes[3].w),
      ps = strike(C4, HAMMERS.std, n);
    expect(Math.abs(ps[3].a)).toBeLessThan(Math.abs(strike(C4, HAMMERS.std)[3].a) * 0.02);
    expect(Math.abs(ps[4].a)).toBeGreaterThan(0.05);
  });
  it('節の近くで吊すと余韻が長くなる', () => {
    const [n] = nodes(C4.modes[3].w),
      t60 = (hang: number): number => strike(C4, HAMMERS.std, 0, hang)[3].t60;
    expect(t60(n)).toBeGreaterThan(t60(0.01));
    expect(t60(HANG)).toBeGreaterThan(t60(0.2) * 2);
  });
  it('硬いハンマーほど、高い部分音の割合が大きい', () => {
    const high = (id: keyof typeof HAMMERS): number => {
      const ps = strike(C4, HAMMERS[id]);
      return Math.abs(ps[9].a / ps[3].a);
    };
    expect(high('std')).toBeGreaterThan(high('soft') * 1.5);
    expect(high('hard')).toBeGreaterThan(high('std'));
  });
  it('大きさは余韻の時間で 60 dB 小さくなり、叩く前は鳴っていない', () => {
    const p = { f: 500, a: 0.5, t60: 8 };
    expect(level(p, 0) - level(p, 8)).toBeCloseTo(60, 9);
    expect(level(p, -0.1)).toBeLessThan(-100);
  });
  it('波形はどれも割れず、終わりは 0 で、部分音を外すと短くならずに弱くなる', () => {
    const peak = (o: Float32Array): number => o.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    for (const t of [C4, tubes[9], tubes[NT - 1]])
      for (const h of Object.values(HAMMERS)) {
        const o = render(strike(t, h), h);
        expect(peak(o)).toBeGreaterThan(0.1);
        expect(o.every(Number.isFinite)).toBe(true);
        expect(o[o.length - 1]).toBeCloseTo(0, 6);
        expect(o.length / RATE).toBeLessThanOrEqual(9);
      }
    const ps = strike(C4, HAMMERS.std),
      some = ps.map((p, k) => (isCore(k) ? { ...p, a: 0 } : p));
    expect(peak(render(some, HAMMERS.std))).toBeLessThan(peak(render(ps, HAMMERS.std)));
    expect(peak(plain(442))).toBeLessThan(0.3);
  });
  it('4 番目の部分音の高さの成分が、波形に実際に入っている', () => {
    const o = render(strike(C4, HAMMERS.std), HAMMERS.std),
      n = RATE,
      power = (f: number): number => {
        let re = 0,
          im = 0;
        for (let i = 0; i < n; i++) {
          const x = o[i + 4000] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
          re += x * Math.cos((2 * Math.PI * f * i) / RATE);
          im += x * Math.sin((2 * Math.PI * f * i) / RATE);
        }
        return Math.hypot(re, im);
      };
    expect(power(C4.modes[3].f)).toBeGreaterThan(power(pitchOf(C4)) * 100);
  });
});

describe('曲', () => {
  it('どの曲も音域に入り、曲の長さの中で鳴る', () => {
    for (const s of SONGS) {
      const end = s.line.end;
      expect(s.notes.length, s.id).toBeGreaterThan(15);
      expect(end % s.bar, s.id).toBe(0);
      s.notes.forEach((n, i) => {
        expect(n.n, s.id).toBeGreaterThanOrEqual(LO);
        expect(n.n, s.id).toBeLessThanOrEqual(HI);
        expect(n.t + n.d, s.id).toBeLessThanOrEqual(end);
        if (i) expect(n.t).toBeGreaterThanOrEqual(s.notes[i - 1].t);
      });
      expect(songOf(s.id)).toBe(s);
    }
    expect(songOf('none')).toBe(SONGS[0]);
  });
  it('声部の文字列を読む', () => {
    expect(voice('c4:2 r bb4:.5 | f#5', 0.8, 4)).toEqual([
      { t: 4, d: 2, v: 0.8, n: 60 },
      { t: 8, d: 0.5, v: 0.8, n: 70 },
      { t: 8.5, d: 0.5, v: 0.8, n: 78 },
    ]);
    expect(() => voice('h4')).toThrow('音符を読めません');
  });
});

describe('図と設定', () => {
  it('ハンマーは決めた時刻に管の上端へ届き、叩いた後は引いて休む', () => {
    const h = new Hands(),
      p = spot(3),
      t0 = performance.now() / 1000;
    h.reach(p, t0 + 0.4);
    h.step(t0 + 0.2, 0.05, false);
    expect(h.busy).toHaveLength(1);
    h.step(t0 + 0.4, 0.05, false);
    const [hand] = h.busy;
    expect(Math.hypot(hand.x - p.x, hand.y - p.y, hand.z - p.z)).toBeLessThan(1);
    expect(hand.back).toBeLessThan(1);
    h.step(t0 + 0.7, 0.05, false);
    expect(hand.back).toBeGreaterThan(50);
    for (let i = 0; i < 80; i++) h.step(t0 + 2 + i / 20, 0.05, false);
    expect(h.busy).toHaveLength(0);
  });
  it('続けて叩くと、2 本のハンマーを使い分ける', () => {
    const h = new Hands(),
      t0 = performance.now() / 1000;
    h.reach(spot(4), t0 + 0.1);
    h.reach(spot(6), t0 + 0.2);
    expect(h.busy).toHaveLength(2);
  });
  it('行の既定値は範囲に入り、長さの範囲は楽器のどの管も含む', () => {
    for (const d of [LEN, HIT, HANGAT, DIST, VOL]) {
      expect(d.v).toBeGreaterThanOrEqual(d.min);
      expect(d.v).toBeLessThanOrEqual(d.max);
    }
    expect(LEN.min / 100).toBeLessThan(tubes[NT - 1].L);
    expect(LEN.max / 100).toBeGreaterThan(C4.L);
  });
  it('しくみは 8 つの工程で、図に数でない値が入らない', () => {
    expect(STEPS).toHaveLength(8);
    for (const s of STEPS) expect(s.fig).not.toMatch(/NaN|undefined|Infinity/);
  });
});
