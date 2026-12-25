/** 世界の音階の値と、旋律の置き換え・演奏の進み方・音の波形 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setPerfSource } from '../src/lib/num/clock';
import { type Hit, Player, type Voice } from '../src/tools/scales/player';
import { AREAS, full, SCALES, type Scale } from '../src/tools/scales/scales';
import { centsOf, events, TUNES } from '../src/tools/scales/tunes';
import { BASE, render } from '../src/tools/scales/wave';

const at = (id: string): Scale => {
  const s = SCALES.find((v) => v.id === id);
  if (!s) throw new Error(id);
  return s;
};
const tune = (id: string) => TUNES.find((t) => t.id === id) ?? TUNES[0];
/** 周波数の比をセントに直し、1 オクターブの中に移す */
const ratio = (r: number): number => Math.round((((1200 * Math.log2(r)) % 1200) + 1200) % 1200);
/** 5 度を n 回積み重ねた高さ */
const fifth = (n: number): number => ratio(1.5 ** n);
const asc = (a: number[]): number[] => a.sort((x, y) => x - y);

describe('音階の値', () => {
  it('どの音階も 0 から始まり、番号の順に高くなる。上の音は 1 オクターブに近い', () => {
    expect(new Set(SCALES.map((s) => s.id)).size).toBe(SCALES.length);
    for (const s of SCALES) {
      const f = full(s);
      expect(f[0], s.id).toBe(0);
      for (let i = 1; i < f.length; i++) expect(f[i], s.id).toBeGreaterThan(f[i - 1]);
      expect(Math.abs(s.oct - 1200), s.id).toBeLessThan(25);
      for (const i of [...s.core, ...(s.pick ?? []), ...(s.skip ?? [])]) expect(s.c[i], s.id).toBeDefined();
      for (const d of s.dots ?? []) expect(d.length, s.id).toBe(f.length);
    }
  });
  it('同じ地域の音階は続けて並ぶ', () => {
    expect(SCALES.map((s) => AREAS.indexOf(s.area))).toEqual(asc(SCALES.map((s) => AREAS.indexOf(s.area))));
  });
  it('5 度を積み重ねた値と合う', () => {
    expect(at('gong').c).toEqual(asc([0, 1, 2, 3, 4].map(fifth)));
    expect(at('ritsu').c).toEqual(asc([-1, 0, 1, 2, 3].map(fifth)));
    expect(at('minyo').c).toEqual(asc([-3, -2, -1, 0, 1].map(fifth)));
    expect(at('ryukyu').c).toEqual(asc([-1, 0, 1, 4, 5].map(fifth)));
    expect(at('dorian').c).toEqual(asc([-3, -2, -1, 0, 1, 2, 3].map(fifth)));
    expect(at('phrygian').c).toEqual(asc([-5, -4, -3, -2, -1, 0, 1].map(fifth)));
  });
  it('整数の比の値と合う', () => {
    expect(at('miyako').c).toEqual([1, 16 / 15, 4 / 3, 3 / 2, 8 / 5].map(ratio));
    expect(at('bhupali').c).toEqual([1, 9 / 8, 5 / 4, 3 / 2, 5 / 3].map(ratio));
    expect(at('bhairav').c).toEqual([1, 16 / 15, 5 / 4, 4 / 3, 3 / 2, 8 / 5, 15 / 8].map(ratio));
    expect(at('bhimpalasi').c).toEqual([1, 9 / 8, 6 / 5, 4 / 3, 3 / 2, 27 / 16, 9 / 5].map(ratio));
  });
  it('トルコのラストは、1 オクターブを 53 に分けた 9・8・5・9・9・8 個ずつの所', () => {
    const c = [0, 9, 17, 22, 31, 40, 48].map((n) => Math.round((n * 1200) / 53));
    expect(at('rastt').c).toEqual(c);
    expect(at('rastt').down?.[6]).toBe(Math.round((44 * 1200) / 53));
  });
  it('エジプトの 3 つの音階は、同じカーヌーンの弦から選んだ値になる', () => {
    /* DaMuSc の M0426 の間隔 */
    const s = [0];
    for (const v of [96, 105, 115, 40, 64, 74, 110, 96, 103, 100, 94, 50, 46, 107]) s.push(s[s.length - 1] + v);
    const from = (b: number): number[] => s.map((v) => (v < b ? v + 1200 : v) - b);
    for (const c of [...at('rast').c, at('rast').down?.[6]]) expect(s).toContain(c);
    for (const id of ['bayati', 'hijaz']) for (const c of at(id).c) expect(from(201), id).toContain(c);
  });
  it('実測の平均は、楽器ごとの値の間に入る', () => {
    expect(full(at('slendro'))).toEqual([0, 233, 474, 719, 961, 1214]);
    expect(full(at('pelog'))).toEqual([0, 119, 256, 547, 672, 782, 947, 1215]);
    for (const s of SCALES)
      for (const [i, c] of full(s).entries()) {
        const v = s.dots?.map((d) => d[i]);
        if (!v) continue;
        expect(c, s.id).toBeGreaterThanOrEqual(Math.min(...v));
        expect(c, s.id).toBeLessThanOrEqual(Math.max(...v));
      }
  });
});

describe('旋律の置き換え', () => {
  it('長音階のきらきら星と喜びの歌は、もとの旋律になる', () => {
    const run = (id: string, n: number): number[] =>
      events(tune(id), at('major'))
        .slice(0, n)
        .map((e) => centsOf(at('major'), e) / 100);
    expect(run('star', 14)).toEqual([0, 0, 7, 7, 9, 9, 7, 5, 5, 4, 4, 2, 2, 0]);
    expect(run('joy', 15)).toEqual([4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 4, 2, 2]);
  });
  it('どの音階でも、旋律の拍は同じで、音階にある音だけを使う', () => {
    for (const t of TUNES)
      for (const s of SCALES) {
        const e = events(t, s);
        expect(e.length, `${t.id} ${s.id}`).toBeGreaterThan(8);
        for (const v of e) expect(Number.isFinite(centsOf(s, v))).toBe(true);
        if (t.id === 'star' || t.id === 'joy')
          expect(
            e.map((v) => v.d),
            s.id,
          ).toEqual(events(t, SCALES[0]).map((v) => v.d));
        if (s.pick && t.id !== 'run') for (const v of e) expect([...s.pick, s.c.length], s.id).toContain(v.i);
      }
  });
  it('「上りと下り」は、上りで飛ばす音と、下りで低くなる音を分ける', () => {
    const run = (id: string): number[] => events(tune('run'), at(id)).map((e) => centsOf(at(id), e));
    expect(run('minor')).toEqual([0, 200, 300, 500, 700, 900, 1100, 1200, 1000, 800, 700, 500, 300, 200, 0]);
    expect(run('bhimpalasi').slice(0, 6)).toEqual([0, 316, 498, 702, 1018, 1200]);
    expect(run('bhimpalasi').length).toBe(6 + 7);
  });
});

describe('演奏', () => {
  let ms = 0;
  let log: { cents: number; t: number }[] = [];
  let seen: Hit[] = [];
  const voice: Voice = {
    lag: 0,
    note: (cents, t) => log.push({ cents, t }),
    hush: () => undefined,
    drone: () => undefined,
    cut: (t) => {
      log = log.filter((v) => v.t <= t);
    },
  };
  const make = (): Player => {
    const p = new Player(voice);
    p.onNote = (h) => seen.push(h);
    return p;
  };
  const run = (p: Player, sec: number): void => {
    for (let i = 0; i < sec * 60; i++) {
      ms += 1000 / 60;
      p.step();
    }
  };
  beforeEach(() => {
    ms = 1000;
    log = [];
    seen = [];
    setPerfSource(() => ms);
  });
  afterEach(() => setPerfSource(null));

  it('旋律の順に、拍のとおりの間隔で鳴らす', () => {
    const p = make();
    p.play(true);
    run(p, 5);
    const beat = 60 / TUNES[0].bpm;
    expect(log.slice(0, 7).map((v) => v.cents)).toEqual([0, 0, 700, 700, 900, 900, 700]);
    for (let i = 1; i < 7; i++) expect(log[i].t - log[i - 1].t).toBeCloseTo(beat, 6);
    expect(log[7].t - log[6].t).toBeCloseTo(2 * beat, 6);
    expect(seen.slice(0, 7).map((h) => h.k)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
  it('途中で音階を替えると、旋律は続いたまま次の音から高さが替わる', () => {
    const p = make();
    p.play(true);
    run(p, 1.2);
    const n = log.length;
    p.set(at('miyako'));
    run(p, 1.5);
    const e = events(TUNES[0], at('miyako'));
    expect(log.slice(n, n + 2).map((v) => v.cents)).toEqual(e.slice(n, n + 2).map((v) => centsOf(at('miyako'), v)));
  });
  it('止めると、耳に届いていた音から続ける', () => {
    const p = make();
    p.play(true);
    run(p, 2);
    const k = p.now?.k ?? -1;
    p.play(false);
    ms += 5000;
    seen = [];
    p.play(true);
    run(p, 0.5);
    expect(seen[0].k).toBe(k);
  });
  it('くり返しの頭で、選んだとおりに音階を替える', () => {
    const order = (mode: Player['repeat'], from: string): string[] => {
      const p = make(),
        out: string[] = [];
      p.pick(tune('joy'));
      p.set(at(from));
      p.repeat = mode;
      p.onScale = () => out.push(p.scale.id);
      p.play(true);
      run(p, 60);
      return out.slice(0, 3);
    };
    expect(order('same', 'miyako')).toEqual([]);
    expect(order('vs', 'minyo')).toEqual(['major', 'minyo', 'major']);
    expect(order('next', 'major')).toEqual(SCALES.slice(1, 4).map((s) => s.id));
    expect(order('next', 'blues')[0]).toBe('major');
  });
  it('最後の音の間に選んだ音階は、くり返しの頭でも鳴る', () => {
    for (const mode of ['same', 'vs', 'next'] as const) {
      const p = make();
      p.repeat = mode;
      p.play(true);
      while (p.now?.k !== p.ev.length - 1) run(p, 0.02);
      run(p, 0.3);
      p.set(at('minyo'));
      seen = [];
      run(p, 2);
      expect(p.scale.id, mode).toBe('minyo');
      expect(seen[0].k, mode).toBe(0);
    }
  });
  it('音の数が違う音階に替えてすぐ止めても、同じ拍から続けられる', () => {
    for (const [from, to] of [
      ['major', 'slendro'],
      ['blues', 'bhimpalasi'],
      ['slendro', 'major'],
    ])
      for (let sec = 0.5; sec < 9; sec += 0.4) {
        const p = make();
        p.pick(tune('run'));
        p.set(at(from));
        p.play(true);
        run(p, sec);
        const b = p.now?.b ?? 0;
        p.set(at(to));
        expect(p.now?.i ?? 0).toBeLessThanOrEqual(at(to).c.length);
        p.play(false);
        seen = [];
        p.play(true);
        run(p, 0.3);
        const last = p.ev[p.ev.length - 1].b;
        expect(Math.abs(seen[0].b - Math.min(b, last))).toBeLessThanOrEqual(1);
      }
  });
  it('画面が戻ると、先に予約した音を取り消して、選んだ音階にすぐ替わる', () => {
    const p = make();
    p.repeat = 'next';
    p.play(true);
    run(p, 1.2);
    p.step(2.5);
    ms += 300;
    p.rebook();
    const n = log.length;
    p.set(at('miyako'));
    run(p, 3);
    const e = events(TUNES[0], at('miyako'));
    expect(log.slice(n, n + 4).map((v) => v.cents)).toEqual(e.slice(n, n + 4).map((v) => centsOf(at('miyako'), v)));
    const beat = 60 / TUNES[0].bpm;
    for (let i = 1; i < 7; i++) expect(log[i].t - log[i - 1].t).toBeCloseTo(beat, 6);
  });
  it('くり返しの頭を越えて予約していても、画面が戻ると取り消した音の音階から続ける', () => {
    const p = make();
    p.repeat = 'next';
    p.play(true);
    while (p.now?.k !== p.ev.length - 2) run(p, 0.02);
    p.step(3);
    expect(p.scale.id).toBe('minor');
    p.rebook();
    expect(p.scale.id).toBe('major');
    seen = [];
    run(p, 2);
    expect(seen.slice(0, 2).map((h) => h.k)).toEqual([p.ev.length - 1, 0]);
    expect(p.scale.id).toBe('minor');
  });
  it('見本の動きでは音を出さず、再生すると旋律の頭から始める', () => {
    const p = make();
    p.demo = true;
    run(p, 6);
    expect(log).toEqual([]);
    expect(seen.length).toBeGreaterThan(5);
    p.play(true);
    seen = [];
    run(p, 0.6);
    expect(seen[0].k).toBe(0);
  });
  it('段を押すと、その高さの音を 1 つ鳴らす', () => {
    const p = make();
    p.set(at('slendro'));
    p.tap(5);
    expect(log.map((v) => v.cents)).toEqual([1214]);
    expect(p.playing).toBe(false);
  });
});

describe('音の波形', () => {
  it('頼んだ高さの成分が最も強く、振り切れない', () => {
    const fs = 48000,
      f = BASE * 2 ** (702 / 1200);
    const amp = (x: Float32Array, h: number): number => {
      let a = 0,
        b = 0;
      for (let i = 0; i < fs / 4; i++) {
        a += x[i] * Math.cos((2 * Math.PI * h * i) / fs);
        b += x[i] * Math.sin((2 * Math.PI * h * i) / fs);
      }
      return Math.hypot(a, b);
    };
    for (const k of ['string', 'pipe', 'sine'] as const) {
      const x = render(k, f, 0.5, fs);
      expect(amp(x, f), k).toBeGreaterThan(3 * amp(x, f * 1.06));
      expect(
        x.reduce((m, v) => Math.max(m, Math.abs(v)), 0),
        k,
      ).toBeLessThan(0.7);
      expect(Math.abs(x[x.length - 1]), k).toBeLessThan(1e-3);
    }
  });
});
