/** テルミンのページ: 静電容量と音の高さ、曲のガイド、和音、音色、オシロスコープの止まり方、しくみ */
import { describe, expect, it } from 'vitest';
import { noteHz } from '../src/lib/music/note';
import { oscTrace } from '../src/lib/plot/osc-trace';
import { chordAt, chordName, drone } from '../src/tools/theremin/chords';
import { FAR, handC, loud, NEAR, Tuning, varHz } from '../src/tools/theremin/field';
import { Guide, HOLD } from '../src/tools/theremin/guide';
import { STEPS } from '../src/tools/theremin/how';
import { SCOPE } from '../src/tools/theremin/params';
import { SONGS } from '../src/tools/theremin/songs';
import { VOICES, waves } from '../src/tools/theremin/tone';

describe('手の位置と音の高さ', () => {
  const t = new Tuning();
  it('手を近づけるほど静電容量が増え、振動は遅くなり、音は高くなる', () => {
    for (let x = NEAR; x < 59; x += 0.5) {
      expect(handC(x)).toBeGreaterThan(handC(x + 0.5));
      expect(varHz(x)).toBeLessThan(varHz(x + 0.5));
      expect(t.beat(x)).toBeGreaterThan(t.beat(x + 0.5));
    }
  });
  it('固定の発振は約 173.4 kHz で、1 インチの高さがサービスノートの範囲に入る', () => {
    expect(t.fix / 1000).toBeCloseTo(173.4, 1);
    expect(t.beat(2.54)).toBeGreaterThan(1100);
    expect(t.beat(2.54)).toBeLessThan(1400);
    expect(t.beat(60)).toBe(0);
  });
  it('使う高さのすべてで、手の距離から元の高さに戻る（1 セント以内）', () => {
    const top = Math.max(...SONGS.flatMap((s) => s.notes.map((n) => n[0]))) + 2;
    for (let m = 54.5; m <= top; m += 0.25) {
      const cents = 1200 * Math.log2(t.beat(t.dist(noteHz(m))) / noteHz(m));
      expect(Math.abs(cents), `${m}`).toBeLessThan(1);
    }
  });
  it('左手は 7.6 cm で音が消え、上げるほど大きくなる', () => {
    expect(loud(7.6)).toBe(0);
    expect(loud(5)).toBe(0);
    for (let h = 8; h < 26; h++) expect(loud(h + 1)).toBeGreaterThan(loud(h));
    expect(loud(26)).toBe(1);
    expect(loud(FAR)).toBe(1);
  });
});

/** 60 コマ/秒で s 秒進め、進んだ回数を返す */
const run = (g: Guide, s: number, on: boolean, m: number, v = 0.6, dt = 1 / 60): number => {
  let n = 0;
  for (let t = 0; t < s; t += dt) if (g.step(dt, on, m, v, 0.5, 0.09)) n++;
  return n;
};
const load = (id: string): Guide => {
  const g = new Guide();
  g.load(SONGS.find((s) => s.id === id) ?? null);
  return g;
};
describe('曲のガイド', () => {
  it.each(SONGS.map((s) => [s.id]))('%s: 丸に合わせていくと最後まで進む', (id) => {
    const g = load(id);
    while (!g.done) {
      const n = g.next;
      if (!n) break;
      const i = g.i;
      expect(run(g, HOLD + 0.1, true, n.m, n.v), `${id} ${i}`).toBe(1);
      expect(g.i).toBe(i + 1);
    }
    expect(g.done).toBe(true);
  });
  it('時間では進まない（待つ・外れた高さを押す・合わせた音を伸ばす）', () => {
    const g = load('grace'),
      m = g.notes[0].m;
    expect(run(g, 30, false, m)).toBe(0);
    expect(run(g, 30, true, m + 1)).toBe(0);
    expect(run(g, 30, true, m)).toBe(1);
    expect(g.i).toBe(1);
  });
  it('同じ高さが続く所は、伸ばしても進まず、押し直すと進む', () => {
    const g = load('star'),
      [a, b] = g.notes;
    expect(a.m).toBe(b.m);
    expect(run(g, 10, true, a.m, a.v)).toBe(1);
    run(g, 0.05, false, a.m, a.v);
    expect(run(g, 1, true, a.m, a.v)).toBe(1);
    /* 離して音は切れているので、もう一度は切らない */
    expect(g.slid).toBe(false);
  });
  it('同じ高さの次の丸へ上下に動かしたときは、音を切る印が付く', () => {
    const g = load('star'),
      [a, b] = g.notes;
    run(g, 1, true, a.m, a.v);
    expect(g.slid).toBe(false);
    expect(run(g, 1, true, b.m, b.v)).toBe(1);
    expect(g.slid).toBe(true);
  });
  it('描画が止まった長い 1 コマだけでは進まない', () => {
    const g = load('grace'),
      m = g.notes[0].m;
    g.step(1 / 60, true, m, 0.6, 0.5, 0.09);
    expect(g.step(0.08, true, m, 0.6, 0.5, 0.09)).toBe(false);
    expect(g.step(1 / 60, true, m, 0.6, 0.5, 0.09)).toBe(false);
  });
  it('速く横切っただけでは進まない', () => {
    const g = load('grace'),
      m = g.notes[0].m;
    for (let k = 0; k < 10; k++)
      for (let i = 0; i <= 12; i++) {
        const u = k % 2 ? 1 - i / 12 : i / 12;
        expect(g.step(1 / 60, true, m + (u - 0.5) * 6, 0.6, 0.5, 0.09)).toBe(false);
      }
  });
});

describe('伴奏', () => {
  it('どの音でも和音があり、旋律の最高音より下に収まる', () => {
    for (const s of SONGS) {
      const g = new Guide(),
        top = Math.max(...s.notes.map((n) => n[0]));
      g.load(s);
      for (const n of g.notes) {
        const c = chordAt(s.id, n.at);
        expect(c.length, `${s.id} ${n.at}`).toBe(4);
        expect(c.every((v) => Number.isInteger(v) && v >= 36 && v < top)).toBe(true);
      }
      expect(drone(s.id)).toHaveLength(3);
      /* 曲の終わりは主和音 */
      expect(chordAt(s.id, g.notes.at(-1)?.at ?? 0)[0] % 12, `${s.id} ${chordName(s.id, 0)}`).toBe(drone(s.id)[0] % 12);
    }
  });
});

describe('オシロスコープ', () => {
  const FS = 48000,
    LEN = Math.round(0.09 * FS);
  /** 音色 id を hz で鳴らした波形。t0 [s] から始める */
  const take = (id: string, hz: number, t0: number): Float32Array => {
    const { re } = waves[id],
      x = new Float32Array(LEN);
    for (let i = 0; i < LEN; i++)
      for (let k = 1; k < re.length && k * hz < FS / 2; k++)
        x[i] += re[k] * Math.cos(2 * Math.PI * k * hz * (t0 + i / FS));
    return x;
  };
  const points = (d: string): number[][] =>
    d
      .split(/[ML]/)
      .filter(Boolean)
      .map((p) => p.split(' ').map(Number));
  const at = (p: number[][], x: number): number => {
    const j = Math.max(
      1,
      p.findIndex((q) => q[0] >= x),
    );
    return p[j - 1][1] + ((p[j][1] - p[j - 1][1]) * (x - p[j - 1][0])) / (p[j][0] - p[j - 1][0]);
  };
  it.each(VOICES.map((v) => [v.id]))('%s: どの時刻に取っても同じ形に見え、左端は立ち上がり', (id) => {
    for (const m of [54.5, 60, 67, 74, 79]) {
      const hz = noteHz(m),
        first = points(oscTrace(take(id, hz, 0), FS, SCOPE.span, 200));
      for (const t0 of [0.0031, 0.0172, 0.0407]) {
        const p = points(oscTrace(take(id, hz, t0), FS, SCOPE.span, 200));
        expect(at(p, 0), `${m}`).toBeCloseTo(50, 0);
        expect(at(p, 1), `${m}`).toBeLessThan(50);
        /* 急な所はサンプルの間の補間でわずかにずれるので、大半の点で比べる */
        let off = 0;
        for (let x = 1; x < 199; x++) if (Math.abs(at(p, x) - at(first, x)) > 3) off++;
        expect(off, `${m} ${t0}`).toBeLessThan(12);
      }
    }
  });
  it('いちばん低い音でも 2 周期が入る', () => {
    expect(SCOPE.span * noteHz(54.5)).toBeGreaterThan(2);
    expect(Number.isInteger(Math.round((SCOPE.span / SCOPE.div) * 1e6) / 1e6)).toBe(true);
  });
});

describe('しくみ', () => {
  it('図に数でない座標がなく、文はですます', () => {
    for (const s of STEPS) {
      expect(s.fig, s.h).not.toMatch(/NaN|undefined|Infinity/);
      expect(s.p, s.h).toMatch(/ます。$/);
    }
  });
});
