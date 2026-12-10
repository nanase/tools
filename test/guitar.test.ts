import { describe, expect, it } from 'vitest';
import { etaAir } from '../src/lib/acoustics/air';
import { admittance, BODY_TYPES, makeBody } from '../src/lib/acoustics/guitar/body';
import { bodyDesc, Engine, type VibSpec } from '../src/lib/acoustics/guitar/engine';
import {
  bendRatio,
  coefAt,
  type Guitar,
  type Modes,
  modesOf,
  pluckOf,
  shapeOf,
  symOf,
  t60,
  tuneCoupled,
} from '../src/lib/acoustics/guitar/model';
import {
  betaOf,
  f1Of,
  fretX,
  SETS,
  setOf,
  stringPhys,
  tensionFor,
  tuningOf,
} from '../src/lib/acoustics/guitar/strings';
import { Reverb, reverbSpec, roomOf } from '../src/lib/audio/reverb';
import { fft, plan } from '../src/lib/dsp/fft';
import { noteHz, noteName } from '../src/lib/music/note';
import { C } from '../src/lib/num/complex';
import { parse } from '../src/lib/num/parse';
import {
  chordName,
  guessChord,
  nextChords,
  QUALITIES,
  qualityOf,
  ROOTS,
  shapeText,
  voicings,
} from '../src/tools/guitar/chords';
import { slideNoise } from '../src/tools/guitar/noise';
import { DIST } from '../src/tools/guitar/params';
import { accents, finger, midiOf, PIECES, parts, seq } from '../src/tools/guitar/score';
import { cents, FS, rms } from './helpers/audio';

const bodyOf = (v: 'classical' | 'dread') => {
  const t = BODY_TYPES.find((b) => b.v === v);
  if (!t) throw new Error(v);
  return makeBody({ type: v, wood: 'spruce', h: t.h, V: t.V, dh: t.dh });
};
/** 標準の調弦に合わせたギター */
function guitar(v: 'nylon' | 'steel'): Guitar {
  const set = setOf(v),
    notes = tuningOf('std').notes,
    g: Guitar = {
      L: set.L,
      frets: set.frets,
      str: set.strings.map((s, i) => {
        const p = stringPhys(s);
        return { ...p, T: tensionFor(p, set.L, noteHz(notes[i])) };
      }),
      body: bodyOf(v === 'nylon' ? 'classical' : 'dread'),
    };
  g.str = g.str.map((p, i) => ({ ...p, T: tuneCoupled(g, i, noteHz(notes[i])) }));
  return g;
}

describe('弦', () => {
  it('クラシックの線密度は Woodhouse の表（0.38〜6.24 g/m）に 2% で合う', () => {
    const want = [0.38, 0.52, 0.9, 1.95, 3.61, 6.24];
    setOf('nylon').strings.forEach((s, i) => {
      expect(stringPhys(s).mu * 1000).toBeCloseTo(want[i], 1);
      expect(Math.abs(stringPhys(s).mu * 1000 - want[i]) / want[i]).toBeLessThan(0.02);
    });
  });
  it('スチール弦の線密度は D’Addario EJ16 の表に 4% で合う', () => {
    const want = [0.5697, 1.0128, 2.0862, 3.7534, 6.558, 10.172];
    setOf('steel').strings.forEach((s, i) => {
      expect(Math.abs(stringPhys(s).mu * 1000 - want[i]) / want[i]).toBeLessThan(0.04);
    });
  });
  it('調弦に合わせた張力で、第 1 部分音が平均律の音になる（張力はセットの表に 5% で近い）', () => {
    for (const set of SETS)
      set.strings.forEach((s, i) => {
        const f = noteHz(tuningOf('std').notes[i]),
          p = stringPhys(s),
          T = tensionFor(p, set.L, f);
        expect(f1Of({ ...p, T }, set.L)).toBeCloseTo(f, 9);
        expect(Math.abs(T - s.T) / s.T).toBeLessThan(0.05);
      });
  });
  it('非調和性係数は π² EI / (T L²)、フレットの位置は L (1 − 2^(−n/12))', () => {
    const p = { ...stringPhys(setOf('steel').strings[5]), T: 110 };
    expect(betaOf(p, 0.645)).toBeCloseTo((Math.PI ** 2 * p.B) / (110 * 0.645 ** 2), 15);
    expect(fretX(0.65, 12)).toBeCloseTo(0.325, 12);
    expect(fretX(0.65, 0)).toBe(0);
  });
  it('空気の粘性の損失は周波数とともに減り、細く軽い弦ほど大きい', () => {
    expect(etaAir(0.65e-3, 0.38e-3, 330)).toBeGreaterThan(etaAir(0.65e-3, 0.38e-3, 3300));
    expect(etaAir(0.65e-3, 0.38e-3, 330)).toBeGreaterThan(etaAir(1.18e-3, 6.24e-3, 330));
  });
  it('音名', () => {
    expect(noteName(60)).toBe('C4');
    expect(noteName(64)).toBe('E4');
    expect(noteName(37)).toBe('C♯2');
  });
});

describe('胴', () => {
  it('クラシックは Christensen・Vistisen の例（f₋ ≈ 100 Hz、fₕ ≈ 123〜135 Hz、f₊ ≈ 214 Hz）に近い', () => {
    const b = bodyOf('classical');
    expect(b.fm).toBeGreaterThan(95);
    expect(b.fm).toBeLessThan(115);
    expect(b.fh).toBeGreaterThan(120);
    expect(b.fh).toBeLessThan(140);
    expect(b.fpl).toBeGreaterThan(200);
    expect(b.fpl).toBeLessThan(230);
    /* 結合した周波数の 2 乗の和は、結合前の和に等しい */
    expect(b.fm ** 2 + b.fpl ** 2).toBeCloseTo(b.fh ** 2 + b.fp ** 2, 6);
  });
  it('高いモードの平均の間隔は Woodhouse の 38 Hz に近く、同じ設定なら同じ胴になる', () => {
    const b = bodyOf('classical');
    expect(b.df).toBeGreaterThan(32);
    expect(b.df).toBeLessThan(44);
    const c = bodyOf('classical');
    expect(c.stat.map((m) => m.f)).toEqual(b.stat.map((m) => m.f));
  });
  it('統計的なモードは Woodhouse にならい 11 kHz まで、Q は 30〜80、平均の有効質量は周波数によらない', () => {
    const b = bodyOf('classical'),
      top = Math.max(...b.stat.map((m) => m.f)),
      invM = (lo: number, hi: number) => {
        const s = b.stat.filter((m) => m.f >= lo && m.f < hi);
        return s.reduce((a, m) => a + 1 / m.m, 0) / s.length;
      };
    expect(top).toBeGreaterThan(10500);
    expect(top).toBeLessThanOrEqual(11000);
    for (const m of b.stat) {
      expect(1 / m.eta).toBeGreaterThanOrEqual(30);
      expect(1 / m.eta).toBeLessThanOrEqual(80);
    }
    const r = invM(6000, 11000) / invM(1000, 4000);
    expect(r).toBeGreaterThan(0.6);
    expect(r).toBeLessThan(1.6);
  });
  it('表板の木目方向の一致周波数は、厚さ 2.5 mm のスプルースで 4.5〜5.6 kHz', () => {
    const b = bodyOf('classical');
    expect(b.fc).toBeGreaterThan(4500);
    expect(b.fc).toBeLessThan(5600);
  });
  it('容積を大きくするとヘルムホルツ共振が下がり、穴を大きくすると上がる', () => {
    const base = bodyOf('classical'),
      big = makeBody({ ...base.spec, V: 2 * base.spec.V }),
      hole = makeBody({ ...base.spec, dh: 1.2 * base.spec.dh });
    expect(big.fh).toBeLessThan(base.fh);
    expect(hole.fh).toBeGreaterThan(base.fh);
  });
  it('駒のアドミタンスの実部は正（受け身の構造）', () => {
    const b = bodyOf('dread');
    for (const f of [60, 100, 200, 450, 1000, 3000, 5000])
      for (const pol of [0, 1] as const) expect(admittance(b, C.cx(2 * Math.PI * f), pol).re).toBeGreaterThan(0);
  });
});

describe('弦と胴のモード', () => {
  it('胴との結合を補って調弦すると、開放弦の第 1 部分音（垂直と平行の相乗平均）は調弦の音から 0.1 セント以内', () => {
    for (const v of ['nylon', 'steel'] as const) {
      const g = guitar(v);
      for (let si = 0; si < 6; si++) {
        const m = modesOf(g, si, 0, FS);
        const f1 = Math.sqrt(m.w[0] * m.w[m.N]) / (2 * Math.PI);
        expect(Math.abs(cents(f1, noteHz(tuningOf('std').notes[si])))).toBeLessThan(0.1);
      }
    }
  });
  it('12 フレットは 1 オクターブ上、高い部分音は曲げ剛性で整数倍より高い', () => {
    const g = guitar('steel'),
      m0 = modesOf(g, 5, 0, FS),
      m12 = modesOf(g, 5, 12, FS);
    expect(Math.abs(cents(m12.w[0], 2 * m0.w[0]))).toBeLessThan(3);
    expect(m0.w[19] / m0.w[0]).toBeGreaterThan(20);
  });
  it('胴へ逃げる分だけ、垂直の偏波は弦だけより早く減衰する。T60 はもっともらしい範囲', () => {
    const g = guitar('nylon');
    for (let si = 0; si < 6; si++) {
      const m = modesOf(g, si, 0, FS);
      expect(m.s[0]).toBeGreaterThanOrEqual(m.s0[0]);
      expect(t60(m.s[0])).toBeGreaterThan(1);
      expect(t60(m.s[0])).toBeLessThan(20);
      /* 高い部分音ほど早く消える */
      expect(t60(m.s[m.N - 1])).toBeLessThan(t60(m.s0[0]));
    }
  });
  it('弦の長さの 1/5 の点で弾くと、5 倍音（とその倍数）は出ない', () => {
    const g = guitar('nylon'),
      m = modesOf(g, 0, 0, FS),
      pl = pluckOf(g, 0, m, { pos: m.L / 5, amp: 1e-3, width: 0, soft: 0, angle: Math.PI / 2 });
    expect(Math.abs(pl.a[4])).toBeLessThan(1e-12);
    expect(Math.abs(pl.a[9])).toBeLessThan(1e-12);
    expect(Math.abs(pl.a[0])).toBeGreaterThan(1e-4);
    /* 平行の偏波は sin(90°) の向きでは 0 */
    expect(Math.abs(pl.a[m.N])).toBeLessThan(1e-12);
  });
  it('離す瞬間の形は、弾く点を頂点とする三角形（変位 A）', () => {
    const g = guitar('nylon'),
      m = modesOf(g, 2, 0, FS),
      pl = pluckOf(g, 2, m, { pos: 0.13, amp: 1.5e-3, width: 0, soft: 0, angle: Math.PI / 4 }),
      c = coefAt(pl, 0, 0, Math.PI / 4, m.N);
    expect(shapeOf(c, m.L, 0.13)).toBeCloseTo(1.5e-3, 4);
    expect(shapeOf(c, m.L, 0.065)).toBeCloseTo(0.75e-3, 4);
  });
  it('ナイロン芯の巻弦は、高い部分音ほど早く減衰する（録音に合わせた損失）。低い部分音は長く残る', () => {
    const g = guitar('nylon'),
      m = modesOf(g, 5, 0, FS),
      at = (f: number) => {
        let k = 0;
        for (let i = 0; i < m.N; i++)
          if (Math.abs(m.w[i] / (2 * Math.PI) - f) < Math.abs(m.w[k] / (2 * Math.PI) - f)) k = i;
        return t60(m.s0[k]);
      };
    expect(at(2400)).toBeLessThan(1.5);
    expect(at(250)).toBeGreaterThan(4);
  });
  describe('駒での結合の式を解き切る', () => {
    /** モード（偏波 pol の i 番目）を結合の式 ω − ω₀ − i (T/L) Y(ω) に入れた残りの大きさ ÷ ω₀ */
    const residual = (g: Guitar, si: number, m: Modes, i: number, pol: 0 | 1) => {
      const w = C.cx(m.w[pol * m.N + i], m.s[pol * m.N + i]),
        y = admittance(g.body, w, pol),
        k = g.str[si].T / m.L,
        r = C.sub(C.sub(w, C.cx(m.w0[i], m.s0[i])), C.cx(-k * y.im, k * y.re));
      return Math.hypot(r.re, r.im) / m.w0[i];
    };
    it('Newton 法の反復が 8 回を超える場面でも、胴の損失は 0 にならず、第 1 部分音は式を満たす', () => {
      /* 乱数で作った設定から見つけた例。13 回で収束する */
      const body = makeBody({ type: 'classical', wood: 'cedar', h: 1.5723e-3, V: 26.508e-3, dh: 52.784e-3 }),
        p = stringPhys({ m: 'nylonw', d: 0.40135e-3, T: 205.28 }),
        g: Guitar = { L: 0.52112, frets: 20, str: [p], body },
        m = modesOf(g, 0, 5, FS);
      expect(m.s[0]).toBeGreaterThan(m.s0[0] * 1.5);
      expect(residual(g, 0, m, 0, 0)).toBeLessThan(1e-8);
    });
    it('画面で選べる組み合わせ（スチール弦・クラシックの胴・シダー・標準の調弦）の 5 弦 13 フレットの第 2 部分音も式を満たす', () => {
      const set = setOf('steel'),
        notes = tuningOf('std').notes,
        t = BODY_TYPES.find((b) => b.v === 'classical');
      if (!t) throw new Error('classical');
      const g: Guitar = {
        L: set.L,
        frets: set.frets,
        str: set.strings.map((s, i) => {
          const p = stringPhys(s);
          return { ...p, T: tensionFor(p, set.L, noteHz(notes[i])) };
        }),
        body: makeBody({ type: 'classical', wood: 'cedar', h: t.h, V: t.V, dh: t.dh }),
      };
      g.str = g.str.map((p, i) => ({ ...p, T: tuneCoupled(g, i, noteHz(notes[i])) }));
      const m = modesOf(g, 4, 13, FS);
      expect(residual(g, 4, m, 1, 0)).toBeLessThan(1e-8);
    });
  });
  it('指の腹（広く柔らかい）は爪より高い倍音が弱い', () => {
    const g = guitar('steel'),
      m = modesOf(g, 0, 0, FS),
      sp = { pos: 0.1, amp: 1e-3, angle: Math.PI / 2 },
      nail = pluckOf(g, 0, m, { ...sp, width: 3e-3, soft: 3e-3 }),
      flesh = pluckOf(g, 0, m, { ...sp, width: 12e-3, soft: 7.5e-3 });
    expect(Math.abs(flesh.a[40])).toBeLessThan(Math.abs(nail.a[40]) * 0.5);
  });
});

describe('弦の共鳴', () => {
  const sp = { pos: 0.14, amp: 1.2e-3, width: 12e-3, soft: 7.5e-3, angle: Math.PI / 4 },
    f64 = (a: number[]) => Float64Array.from(a);
  it('相手がなければ今までのモードのまま。結合しても、初めの駒の力の和は変わらない', () => {
    const g = guitar('nylon'),
      m = modesOf(g, 5, 5, FS),
      pl = pluckOf(g, 5, m, sp),
      alone = symOf(g, 5, pl, []);
    expect(alone.sym.size).toBe(0);
    expect(alone.main.w).toEqual([...m.w]);
    expect(alone.main.fr).toEqual([...pl.f]);
    const ps = [0, 1, 2, 3, 4].map((j) => ({ si: j, m: modesOf(g, j, 0, FS) })),
      { main, sym } = symOf(g, 5, pl, ps),
      sum = (a: number[]) => a.reduce((x, v) => x + v, 0);
    let fr = sum(main.fr),
      fi = sum(main.fi);
    for (const o of sym.values()) {
      fr += sum(o.fr);
      fi += sum(o.fi);
    }
    expect(fr).toBeCloseTo(sum([...pl.f]), 9);
    expect(fi).toBeCloseTo(0, 9);
    /* 同じ高さ（A2）の 5 弦の開放が共鳴する */
    expect(sym.get(4)?.w.some((w) => Math.abs(w / (2 * Math.PI) - 110) < 1)).toBe(true);
  });
  it('6 弦 5 フレットを弾いて止めても、5 弦の開放が鳴り続ける（共鳴なしなら消える）。共鳴だけの弦は鳴っている弦に数えない', () => {
    const g = guitar('nylon'),
      m = modesOf(g, 5, 5, FS),
      pl = pluckOf(g, 5, m, sp),
      ps = [0, 1, 2, 3, 4].map((j) => ({ si: j, m: modesOf(g, j, 0, FS) })),
      { main, sym } = symOf(g, 5, pl, ps),
      run = (on: boolean) => {
        const e = new Engine(FS),
          y = new Float32Array(FS);
        e.setBody(bodyDesc(g.body));
        e.pluck(
          on
            ? {
                si: 5,
                N: 0,
                w: f64(main.w),
                s: f64(main.s),
                f: f64(main.fr),
                fi: f64(main.fi),
                pol: Uint8Array.from(main.pol),
                sym: [...sym].map(([j, o]) => ({
                  si: j,
                  w: f64(o.w),
                  s: f64(o.s),
                  f: f64(o.fr),
                  fi: f64(o.fi),
                  pol: Uint8Array.from(o.pol),
                  pan: 0,
                })),
              }
            : { si: 5, N: m.N, w: m.w, s: m.s, f: pl.f },
          0,
          1,
        );
        expect([...e.active()]).toEqual([5]);
        for (let i = 0; i < y.length; i += 128) {
          if (i === 128 * 100) e.damp(5, 0.01, 1);
          e.render(y, i, 128);
        }
        let s = 0;
        for (let i = FS / 2; i < FS; i++) s += y[i] * y[i];
        return Math.sqrt((2 * s) / FS);
      };
    /* 共鳴なしで残るのは、離す前の力をゆっくり抜く分だけ */
    expect(run(true)).toBeGreaterThan(20 * run(false));
    expect(run(true)).toBeGreaterThan(1e-3);
  });
  it('曲のように撥弦の番号で指を離すと、その弦に共鳴で乗った振動も止まる（6 弦が鳴り続けない）', () => {
    const g = guitar('steel'),
      open = [0, 0, 0, 0, 0, 0],
      msg = (si: number) => {
        const m = modesOf(g, si, 0, FS),
          pl = pluckOf(g, si, m, sp),
          ps = open.flatMap((f, j) => (j === si ? [] : [{ si: j, m: modesOf(g, j, f, FS) }])),
          { main, sym } = symOf(g, si, pl, ps);
        return {
          si,
          N: 0,
          w: f64(main.w),
          s: f64(main.s),
          f: f64(main.fr),
          fi: f64(main.fi),
          pol: Uint8Array.from(main.pol),
          sym: [...sym].map(([j, o]) => ({
            si: j,
            w: f64(o.w),
            s: f64(o.s),
            f: f64(o.fr),
            fi: f64(o.fi),
            pol: Uint8Array.from(o.pol),
            pan: 0,
          })),
        };
      },
      e = new Engine(FS),
      y = new Float32Array(128),
      strings = () => new Set((e as unknown as { voices: { si: number }[] }).voices.map((v) => v.si));
    e.setBody(bodyDesc(g.body));
    /* 6 弦の E2 を鳴らしている間に 1 弦の E4 を弾き（6 弦に共鳴が乗る）、両方の指を離す */
    e.pluck(msg(5), 0, 1);
    for (let i = 0; i < 375; i++) {
      if (i === 50) e.pluck(msg(0), 0, 2);
      if (i === 100) {
        e.damp(5, 0.01, 1);
        e.damp(0, 0.01, 2);
      }
      e.render(y, 0, 128);
    }
    /* 離した 2 本は止まり、開放のまま触れていない弦の共鳴は残る */
    expect(strings().has(5)).toBe(false);
    expect(strings().has(0)).toBe(false);
    expect(strings().size).toBeGreaterThan(0);
  });
  it('指を離す前に同じ弦を弾き直していたら、古い撥弦の番号で離しても、弾き直した後の共鳴は止めない', () => {
    const g = guitar('steel'),
      open = [0, 0, 0, 0, 0, 0],
      m1 = modesOf(g, 0, 0, FS),
      pl1 = pluckOf(g, 0, m1, sp),
      ps = open.flatMap((f, j) => (j === 0 ? [] : [{ si: j, m: modesOf(g, j, f, FS) }])),
      { main, sym } = symOf(g, 0, pl1, ps),
      s6 = sym.get(5),
      m6 = modesOf(g, 5, 0, FS),
      pl6 = pluckOf(g, 5, m6, sp);
    expect(s6).toBeDefined();
    if (!s6) return;
    const e = new Engine(FS),
      y = new Float32Array(128);
    e.setBody(bodyDesc(g.body));
    e.pluck({ si: 5, N: m6.N, w: m6.w, s: m6.s, f: pl6.f }, 0, 1);
    e.pluck({ si: 5, N: m6.N, w: m6.w, s: m6.s, f: pl6.f }, 0, 2);
    /* 弾き直した後に 1 弦を弾き、6 弦に共鳴が乗る */
    e.pluck(
      {
        si: 0,
        N: 0,
        w: f64(main.w),
        s: f64(main.s),
        f: f64(main.fr),
        fi: f64(main.fi),
        pol: Uint8Array.from(main.pol),
        sym: [
          { si: 5, w: f64(s6.w), s: f64(s6.s), f: f64(s6.fr), fi: f64(s6.fi), pol: Uint8Array.from(s6.pol), pan: 0 },
        ],
      },
      0,
      3,
    );
    e.damp(5, 0.01, 1);
    for (let i = 0; i < 100; i++) e.render(y, 0, 128);
    /* 弾き直した音と共鳴の 2 つが残る */
    const left = (e as unknown as { voices: { si: number }[] }).voices.filter((v) => v.si === 5).length;
    expect(left).toBe(2);
  });
});

describe('音', () => {
  it('1 弦を指で弾くと、2.8〜5.6 kHz の帯は 0.1〜1 kHz の帯の −35 dB より大きい（無響室の録音は約 −23 dB）', () => {
    const g = guitar('nylon'),
      e = new Engine(FS),
      N = 16384,
      y = new Float32Array(N);
    e.setBody(bodyDesc(g.body));
    const m = modesOf(g, 0, 0, FS),
      pl = pluckOf(g, 0, m, { pos: 0.14, amp: 1.2e-3, width: 12e-3, soft: 7.5e-3, angle: Math.PI / 4 });
    e.pluck({ si: 0, N: m.N, w: m.w, s: m.s, f: pl.f });
    for (let i = 0; i < N; i += 128) e.render(y, i, 128);
    const p = plan(N);
    for (let i = 0; i < N; i++) {
      p.re[i] = y[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
      p.im[i] = 0;
    }
    fft(p);
    const band = (lo: number, hi: number) => {
      let s = 0;
      for (let k = Math.ceil((lo * N) / FS); k < (hi * N) / FS; k++) s += p.re[k] ** 2 + p.im[k] ** 2;
      return s;
    };
    expect(10 * Math.log10(band(2800, 5600) / band(100, 1000))).toBeGreaterThan(-35);
  });
  it('弾くと音が出て、減衰し、止めると消える', () => {
    const g = guitar('nylon'),
      e = new Engine(FS);
    e.setBody(bodyDesc(g.body));
    const m = modesOf(g, 4, 2, FS),
      pl = pluckOf(g, 4, m, { pos: 0.13, amp: 1.2e-3, width: 12e-3, soft: 7.5e-3, angle: Math.PI / 4 });
    e.pluck({ si: 4, N: m.N, w: m.w, s: m.s, f: pl.f });
    const y = new Float32Array(FS);
    for (let i = 0; i < y.length; i += 128) e.render(y, i, 128);
    expect(y.every(Number.isFinite)).toBe(true);
    expect(rms(y, 0, 4800)).toBeGreaterThan(1e-3);
    expect(rms(y, 0, 4800)).toBeLessThan(1);
    expect(rms(y, 43200, 48000)).toBeLessThan(rms(y, 0, 4800));
    e.dampAll(0.005);
    for (let i = 0; i < y.length; i += 128) e.render(y, i, 128);
    expect(rms(y, 24000, 48000)).toBeLessThan(1e-5);
  });
  it('指を離すのは、その撥弦だけ（先に同じ弦を弾き直した音は止めない）', () => {
    const g = guitar('nylon'),
      m = modesOf(g, 2, 2, FS),
      pl = pluckOf(g, 2, m, { pos: 0.13, amp: 1.2e-3, width: 12e-3, soft: 7.5e-3, angle: Math.PI / 4 }),
      msg = { si: 2, N: m.N, w: m.w, s: m.s, f: pl.f },
      e = new Engine(FS),
      y = new Float32Array(FS / 4);
    e.setBody(bodyDesc(g.body));
    e.pluck(msg, 0, 1);
    e.render(y, 0, 128);
    e.pluck(msg, 0, 2);
    e.damp(2, 0.005, 1);
    for (let i = 0; i < y.length; i += 128) e.render(y, i, 128);
    expect(rms(y.subarray(y.length / 2))).toBeGreaterThan(1e-3);
    e.damp(2, 0.005, 2);
    const z = new Float32Array(FS);
    for (let i = 0; i < z.length; i += 128) e.render(z, i, 128);
    expect(rms(z.subarray(FS / 2))).toBeLessThan(1e-5);
  });
  it('ステレオの定位は再生だけに効き、モノラルの音は変わらない', () => {
    const g = guitar('nylon'),
      m = modesOf(g, 1, 3, FS),
      pl = pluckOf(g, 1, m, { pos: 0.13, amp: 1.2e-3, width: 12e-3, soft: 7.5e-3, angle: Math.PI / 4 }),
      msg = { si: 1, N: m.N, w: m.w, s: m.s, f: pl.f },
      run = (stereo: boolean, pan: number) => {
        const e = new Engine(FS, stereo),
          l = new Float32Array(FS / 2),
          r = new Float32Array(FS / 2);
        e.setBody(bodyDesc(g.body));
        e.pluck(msg, pan);
        for (let i = 0; i < l.length; i += 128) e.render(l, i, 128, r);
        return [l, r];
      };
    /* モノラルは pan を無視する */
    const [m0] = run(false, 0),
      [m1] = run(false, 0.8);
    expect(m1).toEqual(m0);
    /* 右へ寄せると右が大きい。中央でも胴のモードごとの定位で左右は少し違う */
    const [l, r] = run(true, 0.5);
    expect(rms(r)).toBeGreaterThan(rms(l) * 1.5);
    const [lc, rc] = run(true, 0);
    expect(rms(lc) / rms(rc)).toBeGreaterThan(0.8);
    expect(rms(lc) / rms(rc)).toBeLessThan(1.25);
    expect(lc).not.toEqual(rc);
  });
  it('何も弾かなければ無音', () => {
    const e = new Engine(FS),
      y = new Float32Array(1024);
    e.setBody(bodyDesc(bodyOf('dread')));
    for (let i = 0; i < y.length; i += 128) e.render(y, i, 128);
    expect(y.every((v) => v === 0)).toBe(true);
  });
  it('すべる音は距離に比例して大きく、すべらなければ 0', () => {
    const sp = { wound: true, pw: 0.3e-3, fL: 500, dur: 0.1, level: 1, seed: 1 };
    const a = slideNoise({ ...sp, dist: 0.03 }, FS),
      b = slideNoise({ ...sp, dist: 0.09 }, FS),
      z = slideNoise({ ...sp, dist: 0 }, FS);
    expect(rms(b)).toBeGreaterThan(rms(a));
    expect(rms(z)).toBe(0);
  });
  it('残響は再生の音に足すだけで、なしなら変えない。部屋を選ぶと指を離したあとも響き、ピークは増えない', () => {
    const g = guitar('nylon'),
      /* E の和音（1 弦から 6 弦のフレット）を、6 弦から 20 ms ずつずらして弾き、1 秒で指を離す */
      msgs = [0, 0, 1, 2, 2, 0].map((f, si) => {
        const m = modesOf(g, si, f, FS),
          pl = pluckOf(g, si, m, { pos: 0.13, amp: 1.2e-3, width: 12e-3, soft: 7.5e-3, angle: Math.PI / 4 });
        return { si, N: m.N, w: m.w, s: m.s, f: pl.f };
      }),
      run = (room: string | null) => {
        const e = new Engine(FS, true),
          rv = new Reverb(FS),
          n = 2 * FS,
          L = new Float32Array(n),
          R = new Float32Array(n);
        e.setBody(bodyDesc(g.body));
        if (room) rv.set(reverbSpec(roomOf(room), DIST.v));
        for (let i = 0; i < n; i += 128) {
          for (let k = 0; k < 6; k++) {
            const at = Math.round(k * 0.02 * FS);
            if (at >= i && at < i + 128) e.pluck(msgs[5 - k], 0, k + 1);
          }
          if (i === 375 * 128) e.dampAll(0.01);
          e.render(L, i, 128, R);
          if (room) rv.process(L, R, i, 128);
        }
        return [L, R];
      },
      peak = (a: Float32Array) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0),
      tail = (a: Float32Array) => Math.sqrt(a.subarray(1.5 * FS).reduce((s, v) => s + v * v, 0) / (0.5 * FS));
    const [l, r] = run(null),
      [l0, r0] = run('off'),
      [l1, r1] = run('small');
    expect(l0).toEqual(l);
    expect(r0).toEqual(r);
    expect(l1.every(Number.isFinite) && r1.every(Number.isFinite)).toBe(true);
    expect(tail(l)).toBeLessThan(1e-5);
    expect(tail(l1)).toBeGreaterThan(1e-4);
    expect(tail(r1)).toBeGreaterThan(1e-4);
    expect(Math.max(peak(l1), peak(r1))).toBeLessThan(1.1 * Math.max(peak(l), peak(r)));
  });
});

describe('曲と運指', () => {
  it('音名と列', () => {
    expect(midiOf('C4')).toBe(60);
    expect(midiOf('F#3')).toBe(54);
    expect(midiOf('Bb2')).toBe(46);
    expect(seq(0, 'A4/1 r/1 C5+E5/2', -12)).toEqual([
      { t: 0, d: 1, n: 57 },
      { t: 2, d: 2, n: 60 },
      { t: 2, d: 2, n: 64 },
    ]);
  });
  it('どの曲も全部の音を、その曲の調弦のギターの弦とフレットに置ける', async () => {
    for (const p of PIECES) {
      const open = tuningOf(p.tuning).notes,
        pl = p.load ? (await p.load()).notes : finger(p.notes, open, 19);
      expect(pl.length).toBeGreaterThan(50);
      for (const x of pl) {
        expect(x.s).toBeGreaterThanOrEqual(0);
        expect(x.f).toBeGreaterThanOrEqual(0);
        expect(x.f).toBeLessThanOrEqual(19);
        expect(open[x.s] + x.f).toBe(x.n);
      }
      /* 同時に弾く音は別の弦 */
      const at = new Map<number, Set<number>>();
      for (const x of pl) {
        const s = at.get(x.t) ?? new Set();
        expect(s.has(x.s)).toBe(false);
        s.add(x.s);
        at.set(x.t, s);
      }
    }
  });
  it('小節の長さがそろう（弱起の後は小節の拍の数の倍数で終わる）', async () => {
    for (const p of PIECES) {
      const notes = p.load ? (await p.load()).notes : p.notes,
        end = Math.max(...notes.map((n) => n.t + n.d));
      expect(((end - p.pickup) / p.bar) % 1).toBeCloseTo(0, 9);
    }
  });
  it('シャコンヌ BWV 1004 は弱起 2 拍と 256 小節、原曲（G3〜G6）の 1 オクターブ下で、すべての音を標準の調弦の弦に置く', async () => {
    const p = PIECES.find((x) => x.v === 'bwv1004');
    if (!p?.load) throw new Error('bwv1004');
    const pl = (await p.load()).notes,
      open = tuningOf(p.tuning).notes;
    expect(pl.length).toBeGreaterThan(3000);
    expect(pl.every((n) => n.s >= 0 && n.f >= 0 && n.f <= 19 && n.n === open[n.s] + n.f)).toBe(true);
    expect(Math.max(...pl.map((n) => n.t + n.d))).toBe(2 + 3 * 256);
    expect(Math.min(...pl.map((n) => n.n))).toBeGreaterThanOrEqual(midiOf('G2'));
    expect(Math.max(...pl.map((n) => n.n))).toBeLessThanOrEqual(midiOf('G5'));
    /* 冒頭の和音 D3・F3・A3（少しずらして弾いてもよい） */
    expect(
      pl
        .filter((n) => n.t < 0.1)
        .map((n) => n.n)
        .sort((a, b) => a - b),
    ).toEqual([midiOf('D3'), midiOf('F3'), midiOf('A3')]);
    /* ずらして弾く和音の音は、まだ鳴っている同じ弦の音を止めない */
    for (let s = 0; s < 6; s++) {
      const a = pl.filter((n) => n.s === s).sort((x, y) => x.t - y.t);
      for (let i = 1; i < a.length; i++) {
        const gap = a[i].t - a[i - 1].t;
        expect(gap > 0 && gap <= 0.1 && a[i - 1].d > gap + 1e-9).toBe(false);
      }
    }
  });
  it('前奏曲 BWV 846 は 6 弦を D に下げて D2〜B5 に収まる', () => {
    const p = PIECES.find((x) => x.v === 'bwv846');
    if (!p) throw new Error('bwv846');
    expect(Math.min(...p.notes.map((n) => n.n))).toBe(midiOf('D2'));
    expect(Math.max(...p.notes.map((n) => n.n))).toBe(midiOf('B5'));
  });
});

describe('左手のビブラート', () => {
  /** y の周波数 f の成分の大きさ（Goertzel） */
  const tone = (y: Float32Array, f: number) => {
    const k = 2 * Math.cos((2 * Math.PI * f) / FS);
    let s1 = 0,
      s2 = 0;
    for (const v of y) {
      const s0 = v + k * s1 - s2;
      s2 = s1;
      s1 = s0;
    }
    return Math.sqrt(s1 * s1 + s2 * s2 - k * s1 * s2);
  };
  /** 440 Hz の 1 つのモード（垂直）だけの撥弦 */
  const one = (vib?: VibSpec) => ({
    si: 0,
    N: 1,
    w: Float64Array.of(2 * Math.PI * 440, 2 * Math.PI * 440),
    s: Float64Array.of(1, 1),
    f: Float64Array.of(1, 0),
    vib,
  });
  it('押し上げると、向きによらず音が高くなる。同じ量ならナイロンはスチールよりずっと小さい', () => {
    const ny = guitar('nylon').str[0],
      st = guitar('steel').str[0],
      c = (p: typeof ny, d: number) => 1200 * Math.log2(bendRatio(p, 0.65, 7, d, 0));
    expect(bendRatio(ny, 0.65, 0, 0.01, 0)).toBe(1);
    expect(bendRatio(ny, 0.65, 7, 0, 0)).toBe(1);
    expect(c(ny, 0.005)).toBeGreaterThan(0);
    expect(c(ny, 0.01)).toBeGreaterThan(3 * c(ny, 0.005));
    expect(c(st, 0.01)).toBeGreaterThan(5 * c(ny, 0.01));
    /* スチールの 1 弦を 7 フレットで 1 cm 押し上げると、数十セント（半音より小さい） */
    expect(c(st, 0.01)).toBeGreaterThan(20);
    expect(c(st, 0.01)).toBeLessThan(100);
  });
  it('弦の向きにナット側へ引くと高く、駒の側へ押すと低くなる（小さい動きでは EA u / (2 T L_v) に比例）', () => {
    const p = guitar('nylon').str[0],
      L = 0.65,
      Lv = L - fretX(L, 7),
      EA = (p.mat.Eax * Math.PI * p.dc * p.dc) / 4,
      u = 1e-4;
    expect(bendRatio(p, L, 7, 0, u)).toBeGreaterThan(1);
    expect(bendRatio(p, L, 7, 0, -u)).toBeLessThan(1);
    expect(bendRatio(p, L, 7, 0, u) - 1).toBeCloseTo((EA * u) / (2 * p.T * Lv), 5);
  });
  it('音の高さの比を変えると、鳴っている音の周波数がその比で変わる', () => {
    const e = new Engine(FS),
      r = 2 ** (100 / 1200),
      y = new Float32Array(FS / 2);
    e.setBody(bodyDesc(guitar('nylon').body));
    e.pluck(one());
    e.bend(0, r);
    for (let i = 0; i < y.length; i += 128) e.render(y, i, 128);
    const z = y.subarray(FS / 10);
    expect(tone(z, 440 * r)).toBeGreaterThan(10 * tone(z, 440));
  });
  it('曲のビブラートは掛け始めるまで音を変えず、そのあと音の高さを揺らす', () => {
    const run = (vib?: VibSpec) => {
      const e = new Engine(FS),
        y = new Float32Array(FS);
      e.setBody(bodyDesc(guitar('nylon').body));
      e.pluck(one(vib));
      for (let i = 0; i < y.length; i += 128) e.render(y, i, 128);
      return y;
    };
    const a = run(),
      b = run({ t0: 0.2, t1: 1, hz: 5, cent: 100, up: false });
    for (let i = 0; i < FS * 0.19; i++) expect(b[i]).toBe(a[i]);
    let d = 0;
    for (let i = FS / 2; i < FS; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
    expect(d).toBeGreaterThan(0.1 * Math.max(...a.subarray(FS / 2).map(Math.abs)));
  });
});

describe('曲の強弱', () => {
  it('声部: 鳴り始めに最も高い音が旋律、最も低い音が低音、間が内声。ほかに音がなければ旋律', () => {
    const notes = [
      { t: 0, d: 2, n: 40 },
      { t: 0, d: 2, n: 52 },
      { t: 0.05, d: 1.95, n: 64 },
      { t: 2, d: 1, n: 60 },
    ];
    expect(parts(notes)).toEqual(['bass', 'mid', 'top', 'top']);
  });
  it('拍子と声部の強弱: 小節の頭は拍の裏より強く、内声は旋律より弱い。曲の中央の値を 1 とする', () => {
    const notes = [
      { t: 0, d: 1, n: 64 },
      { t: 0.5, d: 1, n: 65 },
      { t: 1, d: 1, n: 67 },
      { t: 1, d: 1, n: 60 },
      { t: 1, d: 1, n: 48 },
    ];
    const a = accents(notes, 3, 0);
    expect(a[0]).toBeGreaterThan(a[1]);
    expect(a[3]).toBeLessThan(a[2]);
    expect([...a].sort((p, q) => p - q)[2]).toBeCloseTo(1, 12);
  });
});

describe('コードの押さえ方', () => {
  const STD = tuningOf('std').notes;
  const best = (root: number, q: string, open = STD) => {
    const v = voicings(open, 19, root, qualityOf(q));
    return shapeText(v.list[v.best].f);
  };
  it('標準の調弦では、よく使う形になる', () => {
    expect(best(0, 'M')).toBe('x32010');
    expect(best(9, 'm')).toBe('x02210');
    expect(best(7, 'M')).toBe('320003');
    expect(best(2, 'M')).toBe('xx0232');
    expect(best(4, 'M')).toBe('022100');
    expect(best(4, 'm')).toBe('022000');
    expect(best(5, 'M')).toBe('133211');
    expect(best(2, 'm')).toBe('xx0231');
    expect(best(9, 'M')).toBe('x02220');
    expect(best(11, '7')).toBe('x21202');
    expect(best(7, '7')).toBe('320001');
    expect(best(11, 'm')).toBe('x24432');
    expect(best(1, 'm')).toBe('x46654');
  });
  it('どの根音・種類にも押さえ方があり、どれも 4 フレットの幅・最も低い音が根音・省けない音をすべて含む', () => {
    for (const open of [STD, tuningOf('dropd').notes, tuningOf('dadgad').notes, tuningOf('opg').notes])
      for (let root = 0; root < 12; root++)
        for (const q of QUALITIES) {
          const { list, best: b } = voicings(open, 19, root, q);
          expect(list.length, `${ROOTS[root]}${q.sfx}`).toBeGreaterThan(0);
          expect(b).toBeLessThan(list.length);
          for (const v of list) {
            const snd = v.f.flatMap((x, s) => (x >= 0 ? [s] : [])),
              fs = v.f.filter((x) => x > 0),
              pcs = new Set(snd.map((s) => (open[s] + v.f[s] - root + 120) % 12));
            expect(snd.length).toBeGreaterThanOrEqual(4);
            expect((open[snd[snd.length - 1]] + v.f[snd[snd.length - 1]] - root + 120) % 12).toBe(0);
            if (fs.length) expect(Math.max(...fs) - Math.min(...fs)).toBeLessThanOrEqual(3);
            for (const i of q.iv) if (!q.opt.includes(i)) expect(pcs.has(i % 12)).toBe(true);
            /* 鳴らさない弦は太い側に続く */
            const m = v.f.flatMap((x, s) => (x < 0 ? [s] : []));
            if (m.length) expect(Math.min(...m)).toBe(6 - m.length);
          }
        }
  });
});

describe('次によく続くコード', () => {
  const names = (root: number, q: string, n = 3) =>
    nextChords(root, qualityOf(q))
      .slice(0, n)
      .map((x) => chordName(x.root, x.q));
  it('C の次は F・G・Am、G7 の次は C、Dm7 の次は G7、Csus4 の次は C', () => {
    expect(names(0, 'M').sort()).toEqual(['Am', 'F', 'G']);
    expect(names(7, '7', 1)).toEqual(['C']);
    expect(names(2, 'm7', 1)).toEqual(['G7']);
    expect(names(0, 'sus4', 1)).toEqual(['C']);
  });
  it('重みは 1 を最大に大きい順で、今のコードを含まない', () => {
    for (let root = 0; root < 12; root++)
      for (const q of QUALITIES) {
        const nx = nextChords(root, q);
        expect(nx.length).toBeGreaterThan(0);
        expect(nx[0].w).toBe(1);
        for (let i = 1; i < nx.length; i++) expect(nx[i].w).toBeLessThanOrEqual(nx[i - 1].w);
        expect(nx.some((x) => x.root === root && x.q.v === q.v)).toBe(false);
      }
  });
});

describe('鳴っている音からのコードの推定', () => {
  const g = (s: string) => {
    const c = guessChord(s.split(' ').map(midiOf));
    return c ? chordName(c.root, c.q) : null;
  };
  it('三和音・七の和音・転回形を、第一候補 1 つに決める', () => {
    expect(g('C3 E3 G3 C4 E4')).toBe('C');
    expect(g('A2 E3 A3 C4 E4')).toBe('Am');
    expect(g('C3 E3 A3')).toBe('Am');
    expect(g('E2 B2 E3 G3 B3 E4')).toBe('Em');
    expect(g('G2 B2 D3 G3 B3 F4')).toBe('G7');
    expect(g('D3 A3 C4 F♯4')).toBe('D7');
    expect(g('C3 E3 G3 B3')).toBe('CM7');
  });
  it('音名が 3 種類より少ないときと、どのコードにも合わないときは推定しない', () => {
    expect(g('C3 G3 C4')).toBeNull();
    expect(g('C3 C♯3 D3 D♯3')).toBeNull();
  });
});

describe('単位', () => {
  it('張力 N・容積 L・角度 °', () => {
    expect(parse('70.3N', 'N')).toBe(70.3);
    expect(parse('70.3', 'N')).toBe(70.3);
    expect(parse('13L', 'L')).toBe(13);
    expect(parse('13ℓ', 'L')).toBe(13);
    expect(parse('45°', '°')).toBe(45);
    expect(parse('45度', '°')).toBe(45);
    expect(parse('1k', 'N')).toBeNaN();
  });
});
