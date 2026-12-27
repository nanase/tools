import { describe, expect, it } from 'vitest';
import { coupled, cvec, project } from '../src/lib/acoustics/eig';
import { background, bassFilters, bassW, bridgeLoss, phantoms, roomLow } from '../src/lib/acoustics/piano/bass';
import { boardDesc, Engine, minPhaseFir } from '../src/lib/acoustics/piano/engine';
import { type StruckString, strike } from '../src/lib/acoustics/piano/hammer';
import { damperRate, hammerOf, NO_DAMPER, strikeKey } from '../src/lib/acoustics/piano/model';
import { admittance, hfPressure, makeBoard, pressure, radLo, sigma } from '../src/lib/acoustics/piano/soundboard';
import {
  etaOf,
  f0Of,
  inharm,
  KEY_HI,
  KEY_LO,
  keyString,
  noteHz,
  PIANO_TYPES,
  partialHz,
  pianoTypeOf,
  tuning,
} from '../src/lib/acoustics/piano/strings';
import { Reverb, reverbSpec, roomOf } from '../src/lib/audio/reverb';
import { fftArrays } from '../src/lib/dsp/fft';
import { noteName } from '../src/lib/music/note';
import { C } from '../src/lib/num/complex';
import { coefOf, DamperLog, damperFade, envOf, Gliss } from '../src/tools/piano/keys';
import { cents, FS, rmsSec as rms } from './helpers/audio';
import { P, piano, play } from './piano-helpers';

describe('弦', () => {
  it('張力は、硬い弦の第 1 部分音が調律の周波数になる値', () => {
    const t = pianoTypeOf('concert');
    for (const k of [21, 33, 47, 48, 60, 84, 108]) {
      const f = noteHz(k),
        s = keyString(k, t, f);
      expect(partialHz(s, 1)).toBeCloseTo(f, 9);
      expect(s.T).toBeGreaterThan(400);
      expect(s.T).toBeLessThan(2000);
    }
  });
  it('非調和性係数は中音で 10⁻⁴ 台、最高音で 10⁻² 台。巻弦の低音は小さい', () => {
    const B = (k: number) => inharm(P.keys[k - KEY_LO].s);
    expect(B(60)).toBeGreaterThan(1e-4);
    expect(B(60)).toBeLessThan(1e-3);
    expect(B(108)).toBeGreaterThan(5e-3);
    expect(B(108)).toBeLessThan(5e-2);
    expect(B(36)).toBeLessThan(B(60));
  });
  it('小さいピアノほど低音の弦が短く、非調和性が大きい', () => {
    const t0 = pianoTypeOf('concert'),
      t1 = pianoTypeOf('upright'),
      s0 = keyString(21, t0, 27.5),
      s1 = keyString(21, t1, 27.5);
    expect(s1.L).toBeLessThan(s0.L);
    expect(inharm(s1)).toBeGreaterThan(inharm(s0));
    expect(PIANO_TYPES.length).toBe(3);
  });
  it('ストレッチ調律は高音を高く、低音を低くし、A4 は 440 Hz のまま', () => {
    const f = tuning(pianoTypeOf('concert'), 440, true);
    expect(f[69 - KEY_LO]).toBe(440);
    expect(cents(f[108 - KEY_LO], noteHz(108))).toBeGreaterThan(10);
    expect(cents(f[21 - KEY_LO], noteHz(21))).toBeLessThan(0);
    /* オクターブ上の第 1 部分音は、下の第 2 部分音にそろう */
    const s = keyString(84, pianoTypeOf('concert'), f[84 - KEY_LO]);
    expect(Math.abs(cents(f[96 - KEY_LO], partialHz(s, 2)))).toBeLessThan(0.1);
    const e = tuning(pianoTypeOf('concert'), 442, false);
    expect(e[69 - KEY_LO]).toBe(442);
    expect(e[81 - KEY_LO]).toBeCloseTo(884, 9);
  });
  it('弦の数は低音から 1・2・3 本、ダンパーは最高音の側にない', () => {
    expect(P.keys[0].s.ns).toBe(1);
    expect(P.keys[36 - KEY_LO].s.ns).toBe(2);
    expect(P.keys[60 - KEY_LO].s.ns).toBe(3);
    expect(NO_DAMPER).toBeGreaterThan(84);
    expect(NO_DAMPER).toBeLessThanOrEqual(KEY_HI);
    expect(noteName(21)).toBe('A0');
    expect(f0Of(P.keys[0].s)).toBeLessThan(27.5);
  });
});

describe('ハンマー', () => {
  const km = P.keys[60 - KEY_LO],
    st: StruckString = { L: km.s.L, mu: km.s.mu, T: km.s.T, ns: 3, x0: km.x0, w: km.w[0], s: km.sg[0] };
  it('衝突は数 ms で終わり、速く打つほど力が大きく、接触が短い', () => {
    const a = strike(st, { ...hammerOf(60), v: 1 }, FS),
      b = strike(st, { ...hammerOf(60), v: 5 }, FS);
    expect(a.tc).toBeGreaterThan(0.5e-3);
    expect(a.tc).toBeLessThan(6e-3);
    expect(b.fmax).toBeGreaterThan(3 * a.fmax);
    expect(b.tc).toBeLessThan(a.tc);
    /* ハンマーは跳ね返る */
    expect(b.vOut).toBeLessThan(0);
  });
  it('高音のハンマーは軽く硬く、接触が短い', () => {
    const hi = P.keys[96 - KEY_LO],
      sh: StruckString = { L: hi.s.L, mu: hi.s.mu, T: hi.s.T, ns: 3, x0: hi.x0, w: hi.w[0], s: hi.sg[0] };
    expect(hammerOf(96).m).toBeLessThan(hammerOf(36).m);
    expect(strike(sh, { ...hammerOf(96), v: 3 }, FS).tc).toBeLessThan(strike(st, { ...hammerOf(60), v: 3 }, FS).tc);
  });
  it('2 m/s で打ったフェルトの圧縮と接触時間: 録音の音色に合わせて柔らかくした低音〜中音は柳沢・中村 (1984) の測定より大きく、高音ほど測定に近い', () => {
    /* [鍵, 測定の圧縮 mm, 測定の接触時間 ms, 圧縮の比の範囲, 接触時間の比の範囲] */
    for (const [key, d, tc, d0, d1, t0, t1] of [
      [57, 0.62, 2.6, 1.45, 1.8, 1.15, 1.65],
      [69, 0.75, 1.9, 1.45, 1.8, 1.15, 1.65],
      [81, 0.7, 1.6, 1.15, 1.45, 1.0, 1.3],
    ]) {
      const k = P.keys[key - KEY_LO],
        c = strike(
          { L: k.s.L, mu: k.s.mu, T: k.s.T, ns: k.s.ns, x0: k.x0, w: k.w[0], s: k.sg[0] },
          { ...hammerOf(key), v: 2 },
          FS,
        );
      expect(c.dmax * 1000).toBeGreaterThan(d0 * d);
      expect(c.dmax * 1000).toBeLessThan(d1 * d);
      expect(c.tc * 1000).toBeGreaterThan(t0 * tc);
      expect(c.tc * 1000).toBeLessThan(t1 * tc);
    }
    /* C7 より上は柔らかくしない。接触時間は 1 ms 前後 */
    const k = P.keys[96 - KEY_LO],
      c = strike(
        { L: k.s.L, mu: k.s.mu, T: k.s.T, ns: k.s.ns, x0: k.x0, w: k.w[0], s: k.sg[0] },
        { ...hammerOf(96), v: 2 },
        FS,
      );
    expect(c.tc * 1000).toBeLessThan(1.3);
  });
  it('mf（2.5 m/s）の 2〜4 kHz の部分音は、0.15〜1 kHz より中音で 30 dB 以上、低音で 24 dB 以上弱い（録音に合わせる前は約 −22 dB）', () => {
    /* 低音はフェルトを約 3 倍硬くし、代わりに駒の低域通過で 4 kHz から上を落とす */
    for (const [key, lim] of [
      [36, -24],
      [60, -30],
    ]) {
      const k = P.keys[key - KEY_LO],
        c = strike(
          { L: k.s.L, mu: k.s.mu, T: k.s.T, ns: k.s.ns, x0: k.x0, w: k.w[0], s: k.sg[0] },
          { ...hammerOf(key), v: 2.5 },
          FS,
        );
      let lo = 0,
        hi = 0;
      for (let i = 0; i < k.N; i++) {
        const f = k.w[0][i] / (2 * Math.PI),
          a = (i + 1) ** 2 * (c.q[i] ** 2 + (c.dq[i] / k.w[0][i]) ** 2);
        if (f >= 150 && f < 1000) lo += a;
        else if (f >= 2000 && f < 4000) hi += a;
      }
      expect(10 * Math.log10(hi / lo)).toBeLessThan(lim);
    }
  });
  it('強く打つほど高い部分音が強まる（中音の 4〜10 kHz の、0.15〜1 kHz に対する比が mf から ff で 10 dB 以上）', () => {
    const k = P.keys[60 - KEY_LO],
      ratio = (v: number) => {
        const c = strike(
          { L: k.s.L, mu: k.s.mu, T: k.s.T, ns: k.s.ns, x0: k.x0, w: k.w[0], s: k.sg[0] },
          { ...hammerOf(60), v },
          FS,
        );
        let lo = 0,
          hi = 0;
        for (let i = 0; i < k.N; i++) {
          const f = k.w[0][i] / (2 * Math.PI),
            a = (i + 1) ** 2 * (c.q[i] ** 2 + (c.dq[i] / k.w[0][i]) ** 2);
          if (f >= 150 && f < 1000) lo += a;
          else if (f >= 4000 && f < 10000) hi += a;
        }
        return 10 * Math.log10(hi / lo);
      };
    expect(ratio(6) - ratio(2.5)).toBeGreaterThan(10);
    expect(ratio(2.5) - ratio(0.8)).toBeGreaterThan(10);
  });
  it('力積はハンマーの運動量の変化に等しい', () => {
    const h = { ...hammerOf(60), v: 3 },
      c = strike(st, h, FS);
    let J = 0;
    for (const f of c.force) J += f * c.dtF;
    expect((J * st.ns) / h.m).toBeCloseTo(h.v - c.vOut, 2);
  });
});

describe('駒での結合', () => {
  it('固有ベクトルは D + i v vᵀ を満たし、初期値を分けて戻すと元に戻る', () => {
    const n = 4,
      d = cvec(n),
      v = cvec(n);
    for (let j = 0; j < n; j++) {
      d.re[j] = 1000 + 0.7 * j - 1;
      d.im[j] = 0.1 + 0.02 * j;
      v.re[j] = 0.9 + 0.1 * j;
      v.im[j] = 0.2;
    }
    const c = coupled(d, v),
      w0 = cvec(n);
    w0.re.fill(1);
    const cc = project(c, w0);
    for (let m = 0; m < n; m++) {
      const u = c.u[m];
      let sr = 0,
        si = 0;
      for (let j = 0; j < n; j++) {
        sr += v.re[j] * u.re[j] - v.im[j] * u.im[j];
        si += v.re[j] * u.im[j] + v.im[j] * u.re[j];
      }
      for (let j = 0; j < n; j++) {
        const mr = d.re[j] * u.re[j] - d.im[j] * u.im[j] - (v.re[j] * si + v.im[j] * sr),
          mi = d.re[j] * u.im[j] + d.im[j] * u.re[j] + (v.re[j] * sr - v.im[j] * si),
          lr = c.lam.re[m] * u.re[j] - c.lam.im[m] * u.im[j],
          li = c.lam.re[m] * u.im[j] + c.lam.im[m] * u.re[j];
        expect(Math.hypot(mr - lr, mi - li)).toBeLessThan(1e-9);
      }
    }
    for (let j = 0; j < n; j++) {
      let r = 0,
        i = 0;
      for (let m = 0; m < n; m++) {
        r += cc.re[m] * c.u[m].re[j] - cc.im[m] * c.u[m].im[j];
        i += cc.re[m] * c.u[m].im[j] + cc.im[m] * c.u[m].re[j];
      }
      expect(r).toBeCloseTo(1, 9);
      expect(i).toBeCloseTo(0, 9);
    }
  });
  it('3 本弦は、速く減衰するモードと遅く減衰するモードに分かれる（二段減衰）', () => {
    const km = P.keys[60 - KEY_LO],
      m = strikeKey(P, { key: 60, v: 3, soft: false, free: () => false }, FS).msg,
      w1 = km.w[0][0],
      near = Array.from(m.s).filter((_, i) => Math.abs(m.w[i] - w1) < 0.01 * w1 && m.own[i] === 60);
    expect(Math.max(...near) / Math.min(...near)).toBeGreaterThan(2);
  });
  it('響板の駆動点アドミタンスの実部は正', () => {
    const b = makeBoard({ wood: 'spruce', area: 2, h: 9e-3, f1: 70 });
    for (const f of [30, 80, 200, 500, 1000, 3000, 8000])
      expect(admittance(b, C.cx(2 * Math.PI * f)).re).toBeGreaterThan(0);
  });
});

describe('響板の放射', () => {
  const b = makeBoard({ wood: 'spruce', area: 1.9, h: 8e-3, f1: 75 });
  it('響棒の間の導波路は約 1.1 kHz で通り始め、数 kHz まで亜音速のまま（Boutillon・Ege 2013 の値の範囲）', () => {
    expect(b.fgs).toBeGreaterThan(1000);
    expect(b.fgs).toBeLessThan(1400);
    expect(b.fsup).toBeGreaterThan(5000);
    expect(b.fsup).toBeLessThan(9000);
    /* 一様な板の一致周波数（約 2 kHz）よりずっと上 */
    expect(b.fsup).toBeGreaterThan(2.5 * b.fc);
  });
  it('放射効率は 1〜2 kHz の境目で強まり、2〜4 kHz の導波路の領域で下がり、f_sup の上で 1 に近づく', () => {
    const g = makeBoard({ wood: 'spruce', area: 1.9, h: 9e-3, f1: 75 }),
      peak = Math.max(...[1200, 1400, 1600, 1800].map((f) => sigma(g, f)));
    expect(peak).toBeGreaterThan(1.5 * sigma(g, 2500));
    expect(sigma(g, 500)).toBeLessThan(peak);
    /* 一様な板なら一致周波数より上で 1 になる 2.5〜4 kHz で、0.25 より小さい */
    for (const f of [2500, 3000, 4000]) expect(sigma(g, f)).toBeLessThan(0.25);
    expect(sigma(g, 1.3 * g.fsup)).toBeGreaterThan(0.9);
  });
  it('モードの和の帯域の平均は、エネルギーの釣り合いから求めた滑らかな特性と同じ大きさ', () => {
    /* 1〜1.4 kHz で、モードの音圧の 2 乗の平均と、滑らかな特性（境目の重みを除いた値）の 2 乗を比べる */
    const c = makeBoard({ wood: 'spruce', area: 2.4, h: 9e-3, f1: 62 });
    let pm = 0,
      ph = 0;
    for (let f = 1000; f <= 1400; f += 0.5) {
      let r = 0,
        i = 0;
      for (const m of c.modes) {
        const wk = 2 * Math.PI * m.f,
          w = 2 * Math.PI * f,
          dr = wk * wk - w * w,
          di = w * wk * m.eta,
          d = dr * dr + di * di;
        /* G iω / (m (dr + i di)) */
        r += (m.G * w * di) / (m.m * d);
        i += (m.G * w * dr) / (m.m * d);
      }
      pm += r * r + i * i;
      const x = (f / 1600) ** 4;
      ph += (hfPressure(c, f) / (x / (1 + x))) ** 2;
    }
    expect(Math.abs(10 * Math.log10(pm / ph))).toBeLessThan(4);
  });
  it('高い周波数の経路の最小位相の FIR は、表の大きさをなぞる', () => {
    const d = boardDesc(b),
      h = minPhaseFir(d.hf, FS, 128);
    for (const f of [2000, 3000, 5000, 8000]) {
      let r = 0,
        i = 0;
      for (let k = 0; k < h.length; k++) {
        r += h[k] * Math.cos((2 * Math.PI * f * k) / FS);
        i -= h[k] * Math.sin((2 * Math.PI * f * k) / FS);
      }
      expect(Math.abs(20 * Math.log10(Math.hypot(r, i) / hfPressure(b, f)))).toBeLessThan(0.5);
    }
  });
  it('基音の周波数での響板の応答（音圧 ÷ 力）は、隣の鍵の中央値より 6 dB 以上小さい鍵が少ない（駒の近くの直接の放射が谷を埋める）', () => {
    const keys = Array.from({ length: 96 - 33 + 1 }, (_, i) => 33 + i),
      lv = keys.map((k) => {
        const p = pressure(P.board, P.keys[k - KEY_LO].w[0][0] / (2 * Math.PI));
        return 10 * Math.log10(p.re * p.re + p.im * p.im);
      }),
      dev = lv.map((x, i) => x - [...lv.slice(Math.max(0, i - 2), i + 3)].sort((a, b) => a - b)[2]);
    /* 直接の放射を足す前は 9 鍵、最小 −15 dB */
    expect(dev.filter((d) => d < -6).length).toBeLessThanOrEqual(3);
    expect(Math.min(...dev)).toBeGreaterThan(-11);
  });
  it('音を作る部分の響板の応答は、モードの帯域で表示の値と合う（モードの和と直接の放射）', () => {
    const e = new Engine(FS),
      n = 1 << 16,
      y = new Float32Array(n);
    e.setBoard(boardDesc(P.board));
    e.strike({
      key: 60,
      N: 0,
      w: new Float64Array(0),
      s: new Float64Array(0),
      fr: new Float64Array(0),
      fi: new Float64Array(0),
      own: new Int16Array(0),
      sd: new Float64Array(0),
      att: new Float32Array([1]),
      bg: [0, 0],
    });
    for (let i = 0; i < n; i += 128) e.render(y, i, 128);
    for (const f of [62, 110, 220, 440, 880, 1200]) {
      let r = 0,
        i = 0;
      for (let t = 0; t < n; t++) {
        r += y[t] * Math.cos((2 * Math.PI * f * t) / FS);
        i -= y[t] * Math.sin((2 * Math.PI * f * t) / FS);
      }
      const p = pressure(P.board, f);
      expect(Math.abs(20 * Math.log10(Math.hypot(r, i) / Math.hypot(p.re, p.im)))).toBeLessThan(1);
    }
  });
  it('音を作る部分の響板の応答は、2 つの経路の境目でも表示の値と大きく違わない（打ち消し合わない）', () => {
    const e = new Engine(FS),
      n = 1 << 15,
      y = new Float32Array(n),
      att = new Float32Array([1]);
    e.setBoard(boardDesc(P.board));
    e.strike({
      key: 60,
      N: 0,
      w: new Float64Array(0),
      s: new Float64Array(0),
      fr: new Float64Array(0),
      fi: new Float64Array(0),
      own: new Int16Array(0),
      sd: new Float64Array(0),
      att,
      bg: [0, 0],
    });
    for (let i = 0; i < n; i += 128) e.render(y, i, 128);
    for (const f0 of [1800, 2500, 3500]) {
      let pe = 0,
        pd = 0;
      for (let f = f0 / 1.1; f <= f0 * 1.1; f += 4) {
        let r = 0,
          i = 0;
        for (let t = 0; t < n; t++) {
          r += y[t] * Math.cos((2 * Math.PI * f * t) / FS);
          i -= y[t] * Math.sin((2 * Math.PI * f * t) / FS);
        }
        const p = pressure(P.board, f);
        pe += r * r + i * i;
        pd += p.re * p.re + p.im * p.im;
      }
      expect(Math.abs(10 * Math.log10(pe / pd))).toBeLessThan(3);
    }
  });
});

describe('ピアノ線の損失', () => {
  it('Ege・Chaigne の測ったピアノ線（f₁ = 810 Hz）の 3〜4 kHz の減衰率と、2 倍以内で合う', () => {
    /* 外径 0.95 mm、L = 28.1 cm の鋼線を、f₁ = 810 Hz に張る */
    const d = 0.95e-3,
      L = 0.281,
      mu = (7850 * Math.PI * d * d) / 4,
      B = (2e11 * Math.PI * d ** 4) / 64,
      T = 4 * L * L * mu * 810 ** 2 - (Math.PI ** 2 * B) / (L * L),
      s = { key: 78, ns: 1, L, d, dc: d, wound: false, mu, B, T },
      rate = (n: number) => {
        const f =
          n *
          810 *
          Math.sqrt((1 + ((Math.PI ** 2 * B) / (T * L * L)) * n * n) / (1 + (Math.PI ** 2 * B) / (T * L * L)));
        return etaOf(s, n, f) * Math.PI * f;
      };
    for (const [n, a] of [
      [1, 0.43],
      [4, 1.12],
      [5, 1.97],
    ] as const) {
      expect(rate(n)).toBeLessThan(2 * a);
      expect(rate(n)).toBeGreaterThan(a / 2);
    }
  });
});

describe('音', () => {
  it('打つと音が出て減衰し、鍵を離すとダンパーで速く消える', () => {
    const held = play(60, 3, 3),
      rel = play(60, 3, 3, 0.5);
    expect(held.every(Number.isFinite)).toBe(true);
    expect(rms(held, 0, 0.1)).toBeGreaterThan(1e-3);
    expect(rms(held, 2.5, 3)).toBeLessThan(rms(held, 0, 0.5));
    expect(rms(rel, 2.5, 3)).toBeLessThan(rms(held, 2.5, 3) / 30);
  });
  it('ペダルを踏んでいれば、鍵を離しても鳴り続ける', () => {
    const rel = play(48, 3, 2.5, 0.3, false),
      ped = play(48, 3, 2.5, 0.3, true);
    expect(rms(ped, 2, 2.5)).toBeGreaterThan(10 * rms(rel, 2, 2.5));
  });
  it('ダンパーのない高音は、鍵を離しても鳴り続ける', () => {
    const k = NO_DAMPER + 2,
      held = play(k, 3, 1.5),
      rel = play(k, 3, 1.5, 0.2);
    expect(rms(rel, 1, 1.5)).toBeCloseTo(rms(held, 1, 1.5), 6);
  });
  it('リリースは押している鍵もペダルも離して音を減衰させ、あとで同じ鍵を離しても、次のペダルからまた効く', () => {
    const run = (rel: boolean) => {
      const e = new Engine(FS),
        y = new Float32Array(3 * FS);
      e.setBoard(boardDesc(P.board));
      e.setPedal(true);
      for (const k of [48, 55]) e.strike(strikeKey(P, { key: k, v: 3, soft: false, free: () => true }, FS).msg);
      for (let i = 0; i < y.length; i += 128) {
        if (rel && i === 128 * 100) e.releaseAll();
        /* 曲があとで離す鍵（もう離れている） */
        if (rel && i === 128 * 200) e.release(48);
        e.render(y, i, 128);
      }
      return { e, y };
    };
    const held = run(false).y,
      { e, y } = run(true);
    expect(y.every(Number.isFinite)).toBe(true);
    expect(rms(y, 2.5, 3)).toBeLessThan(rms(held, 2.5, 3) / 30);
    /* 次のペダルのイベントから、また離した鍵の音が響き続ける */
    e.setPedal(true);
    e.strike(strikeKey(P, { key: 60, v: 3, soft: false, free: () => true }, FS).msg);
    e.release(60);
    const z = new Float32Array(FS);
    for (let i = 0; i < z.length; i += 128) e.render(z, i, 128);
    expect(rms(z, 0.8, 1)).toBeGreaterThan(rms(z, 0, 0.2) / 10);
  });
  it('鳴っている間に響板を変えても、鍵を離せば音は消える', () => {
    const e = new Engine(FS),
      y = new Float32Array(3 * FS),
      Q = piano('upright');
    e.setBoard(boardDesc(P.board));
    e.strike(strikeKey(P, { key: 50, v: 3, soft: false, free: () => false }, FS).msg);
    for (let i = 0; i < y.length; i += 128) {
      if (i === 128 * 50) e.setBoard(boardDesc(Q.board));
      if (i === 128 * 100) e.release(50);
      e.render(y, i, 128);
    }
    expect(y.every(Number.isFinite)).toBe(true);
    expect(rms(y, 2.5, 3)).toBeLessThan(rms(y, 0, 0.1) / 300);
  });
  it('何も打たなければ無音、すべて止めると消える', () => {
    const e = new Engine(FS),
      y = new Float32Array(FS);
    e.setBoard(boardDesc(P.board));
    for (let i = 0; i < 1024; i += 128) e.render(y, i, 128);
    expect(y.subarray(0, 1024).every((v) => v === 0)).toBe(true);
    e.strike(strikeKey(P, { key: 50, v: 4, soft: false, free: () => false }, FS).msg);
    for (let i = 0; i < 4800; i += 128) e.render(y, i, 128);
    e.stopAll(0.005);
    for (let i = 0; i < y.length; i += 128) e.render(y, i, Math.min(128, y.length - i));
    expect(rms(y, 0.5, 1)).toBeLessThan(1e-6);
  });
  it('ステレオの定位は再生だけに効き、モノラルの音は変わらない', () => {
    const msg = strikeKey(P, { key: 30, v: 3, soft: false, free: () => false }, FS).msg,
      run = (stereo: boolean, pan: number) => {
        const e = new Engine(FS, stereo),
          l = new Float32Array(FS / 2),
          r = new Float32Array(FS / 2);
        e.setBoard(boardDesc(P.board));
        e.strike({ ...msg, att: msg.att.slice() }, pan);
        for (let i = 0; i < l.length; i += 128) e.render(l, i, 128, r);
        return [l, r];
      };
    expect(run(false, -0.8)[0]).toEqual(run(false, 0.5)[0]);
    const [l, r] = run(true, -0.6);
    expect(rms(l, 0, 0.5)).toBeGreaterThan(1.3 * rms(r, 0, 0.5));
  });
});

describe('鍵盤と弦の図', () => {
  it('グリッサンド: 押したまま動かすと、入った鍵を押して前の鍵を離す。ほかの指が押している鍵は打ち直さず、離さない', () => {
    const log: string[] = [],
      g = new Gliss((k, d) => log.push(`${k}${d ? '↓' : '↑'}`));
    g.move(1, 60);
    g.move(1, 60);
    g.move(1, 62);
    g.move(1, null);
    g.move(1, 64);
    g.up(1);
    expect(log).toEqual(['60↓', '60↑', '62↓', '62↑', '64↓', '64↑']);
    log.length = 0;
    g.move(1, 60);
    g.move(2, 64);
    g.move(1, 64);
    g.up(2);
    g.move(1, 65);
    g.up(1);
    expect(log).toEqual(['60↓', '64↓', '60↑', '64↑', '65↓', '65↑']);
    expect(g.size).toBe(0);
  });
  it('ダンパーが下りると、図の弦の振れも音と同じ減衰率で小さくなる（下りるまでは 1）', () => {
    const km = P.keys[60 - KEY_LO],
      sd = damperRate(km, 1),
      s = { damp: 10, sd };
    expect(damperFade(s, 9.5)).toBe(1);
    expect(damperFade(s, 10 + Math.log(1000) / sd)).toBeCloseTo(1e-3, 9);
    expect(damperFade({ damp: Infinity, sd }, 1e6)).toBe(1);
  });
  it('ダンパーの記録: 下りていた時間を区間ごとに足す（初めは下りている）', () => {
    const d = new DamperLog(2);
    d.set(0, false, 1);
    d.set(0, true, 3);
    d.set(0, true, 4);
    d.set(0, false, 5);
    d.set(0, true, 7);
    expect(d.downTime(0, 0, 10)).toBeCloseTo(1 + 2 + 3, 12);
    expect(d.downTime(0, 2, 6)).toBeCloseTo(2, 12);
    expect(d.downTime(1, 0, 10)).toBe(10);
  });
  it('共鳴する弦の表示: 押さえた C4 の弦は、C3 を打つと止まった状態から揺れ始め、C3 のダンパーが下りても揺れ続ける', () => {
    const st = strikeKey(P, { key: 48, v: 2.5, soft: false, free: (k) => k === 60 }, FS),
      sv = st.view.sym ?? [];
    expect(sv.map((v) => v.key)).toEqual([60]);
    const v = sv[0],
      one = () => 1,
      amp = (to: number, td: number, fade: (own: number) => number) => {
        const c = coefOf(v, to, td, fade);
        return Math.hypot(...c);
      },
      a0 = amp(0, 0, one),
      a1 = Math.max(...[0, 0.3, 0.6, 0.9].map((dt) => amp(1 + dt / 261.6, 1, one)));
    /* 打った時刻はモードどうしが打ち消し合って止まっている（上限 envOf より十分小さい） */
    expect(a0).toBeLessThan(0.01 * envOf(v, 0, one));
    expect(a1).toBeGreaterThan(30 * a0);
    expect(v.parts.some((p) => p.own.includes(48)) && v.parts.some((p) => p.own.includes(60))).toBe(true);
    /* C3 の持つモードを止めても、C4 の持つモードで揺れ続ける */
    const cut = (o: number) => (o === 48 ? 0 : 1);
    expect(Math.max(...[0, 0.3, 0.6, 0.9].map((dt) => amp(2 + dt / 261.6, 2, cut)))).toBeGreaterThan(10 * a0);
    /* ダンパーの下りた弦は共鳴しない */
    expect(strikeKey(P, { key: 48, v: 2.5, soft: false, free: () => false }, FS).view.sym).toEqual([]);
  });
});

describe('強打の低音（録音との聴き比べで選んだ調整）', () => {
  it('巻弦の曲げ剛性は芯線だけの値の A0 で 2 倍、G2 から上は 1 倍', () => {
    const t = pianoTypeOf('concert'),
      core = (k: number) => {
        const s = keyString(k, t, noteHz(k));
        return s.B / ((2e11 * Math.PI * s.dc ** 4) / 64);
      };
    expect(core(21)).toBeCloseTo(2, 6);
    expect(core(32)).toBeGreaterThan(1.4);
    expect(core(32)).toBeLessThan(1.6);
    expect(core(43)).toBeCloseTo(1, 6);
    expect(core(45)).toBeCloseTo(1, 6);
    /* 録音から求めた非調和性係数（A0 約 2.8 × 10⁻⁴、E1〜C2 約 1.3〜1.6 × 10⁻⁴）に近い */
    const B = (k: number) => inharm(P.keys[k - KEY_LO].s);
    expect(B(21)).toBeGreaterThan(1.7e-4);
    expect(B(21)).toBeLessThan(3e-4);
    expect(B(36)).toBeGreaterThan(1.2e-4);
    expect(B(36)).toBeLessThan(1.7e-4);
  });
  it('ユニゾンの弦ごとに非調和性が少し違い、第 1 部分音の高さは変えない', () => {
    const Pu = piano('concert', 0),
      km = Pu.keys[60 - KEY_LO];
    expect(km.w[1][0] / km.w[0][0]).toBeCloseTo(1, 12);
    const r = [10, 20, 30].map((n) => km.w[1][n - 1] / km.w[0][n - 1]);
    expect(Math.abs(r[0] - 1)).toBeGreaterThan(1e-6);
    /* 高い部分音ほどずれが大きい（うなりの速さが周波数に比例しない） */
    expect(Math.abs(r[2] - 1)).toBeGreaterThan(Math.abs(r[0] - 1) * 4);
    /* 1 本弦の鍵はそのまま */
    const k0 = Pu.keys[0],
      s = k0.s,
      B = inharm(s);
    expect(k0.w[0][9] / (2 * Math.PI)).toBeCloseTo(partialHz(s, 10), 6);
    expect(B).toBeGreaterThan(0);
  });
  it('中音は mf（2.5 m/s）までフェルトの硬さを変えず、ff（6 m/s）で柔らかくした補正をなくす。低音は速さで硬さを変えない', () => {
    expect(hammerOf(60, 1, 2.5).K).toBe(hammerOf(60).K);
    expect(hammerOf(60, 1, 6).K / hammerOf(60).K).toBeCloseTo(10, 6);
    expect(hammerOf(60, 1, 7).K).toBe(hammerOf(60, 1, 6).K);
    expect(hammerOf(60, 1, 4.25).K / hammerOf(60).K).toBeCloseTo(Math.sqrt(10), 6);
    for (const k of [21, 36, 42]) expect(hammerOf(k, 1, 6).K).toBeCloseTo(hammerOf(k).K, 6);
    /* C7 より上はもともと柔らかくしていない */
    expect(hammerOf(100, 1, 6).K).toBe(hammerOf(100).K);
    /* 打鍵ではハンマーの速さで硬さが決まる */
    const st = strikeKey(P, { key: 60, v: 6, soft: false, free: () => false }, FS);
    expect(st.hammer.K).toBe(hammerOf(60, 1, 6).K);
  });
  it('響板の低い周波数の放射は 110 Hz より下で −10 dB、1 kHz では弱めない', () => {
    const db = (f: number) => {
      const z = radLo(f);
      return 20 * Math.log10(Math.hypot(z.re, z.im));
    };
    expect(db(20)).toBeCloseTo(-10, 0);
    expect(db(110)).toBeCloseTo(-5, 0);
    expect(Math.abs(db(1000))).toBeLessThan(0.3);
  });
});

describe('衝突の間の力から自由振動への切り替わり', () => {
  it('駒の力は、強さ・ソフトペダル・ペダルを変えても跳ばない', () => {
    for (const key of [23, 30, 42, 50, 53, 62, 63, 64, 74, 96])
      for (const [v, soft, pedal] of [
        [0.5, false, false],
        [2, false, false],
        [2, true, true],
        [6, false, true],
      ] as const) {
        const { msg: m, contact: c } = strikeKey(P, { key, v, soft, free: () => pedal, thump: 0 }, FS),
          n1 = c.n1,
          f = new Float64Array(n1 + 60);
        f.set(m.att.subarray(0, f.length));
        for (let i = 0; i < m.N; i++)
          for (let t = n1 - 45; t < f.length; t++) {
            const e = Math.exp((-m.s[i] * t) / FS),
              a = (m.w[i] * t) / FS;
            f[t] += e * (m.fr[i] * Math.cos(a) - m.fi[i] * Math.sin(a));
          }
        /* 3 階差分を、切り替わる n1 の前後と、そのまわりで比べる */
        let at = 0,
          around = 0;
        for (let t = n1 - 40; t < n1 + 50; t++) {
          const d = Math.abs(f[t + 1] - 3 * f[t] + 3 * f[t - 1] - f[t - 2]);
          if (Math.abs(t - n1) <= 2) at = Math.max(at, d);
          else around = Math.max(around, d);
        }
        expect(at / around, `鍵 ${key}、${v} m/s`).toBeLessThan(1.5);
      }
  });
});

describe('接触が計算の上限より長い打鍵', () => {
  it('最低音をとても弱く打っても力と音が有限の値になる', () => {
    const { msg: m, contact: c } = strikeKey(P, { key: 21, v: 0.05, soft: true, free: () => false }, FS);
    expect(c.n1).toBe(Math.ceil(0.012 * FS));
    expect(m.att.every(Number.isFinite)).toBe(true);
    const e = new Engine(FS);
    e.setBoard(boardDesc(P.board));
    e.strike(m);
    const y = new Float64Array(128);
    for (let i = 0; i < 20; i++) e.render(y, 0, 128);
    expect(y.every(Number.isFinite)).toBe(true);
  });
});

describe('低音の弦（録音に合わせた成分と補正）', () => {
  const hit = (key: number, v = 6) => strikeKey(P, { key, v, soft: false, free: () => false }, FS).msg;
  /** 角周波数 w の付近（±df Hz）の、打った鍵のモード（大きい順の [大きさ, 減衰率, Hz]） */
  const near = (m: ReturnType<typeof hit>, f: number, df: number) =>
    Array.from({ length: m.N }, (_, i) => [Math.hypot(m.fr[i], m.fi[i]), m.s[i], m.w[i] / (2 * Math.PI)])
      .filter((x) => Math.abs(x[2] - f) < df)
      .sort((a, b) => b[0] - a[0]);

  it('補正は F♯2 まで全部掛け、E3 から上には掛けない', () => {
    expect([21, 42, 47, 52, 60, 108].map(bassW)).toEqual([1, 1, 0.5, 0, 0, 0]);
    expect([21, 30, 33, 36, 60].map(bridgeLoss)).toEqual([5, 5, 3, 1, 1]);
    expect(bassFilters(52, FS)).toEqual([]);
    expect(bassFilters(36, FS).length).toBe(6);
    expect(background(P.keys[60 - KEY_LO].s)).toEqual([0, 0]);
    expect(phantoms(P.keys[60 - KEY_LO].s, [[], []], 1)).toEqual([]);
  });
  it('同じ鍵を重ねて打った音は、1 打ずつの音の和になる（補正は鍵ごとに共有する）', () => {
    /* 48 は補正が掛かり、力の 2 乗の背景がないプレーン弦 */
    const m = hit(48, 3),
      gap = 128 * 20,
      run = (at: number[]) => {
        const e = new Engine(FS),
          y = new Float64Array(128 * 100);
        e.setBoard(boardDesc(P.board));
        for (let n = 0; n < y.length; n += 128) {
          if (at.includes(n)) e.strike({ ...m, att: m.att.slice() });
          e.render(y, n, 128);
        }
        return y;
      },
      one = run([0]),
      two = run([0, gap]);
    let top = 0,
      off = 0;
    for (let i = 0; i < two.length; i++) {
      top = Math.max(top, Math.abs(two[i]));
      off = Math.max(off, Math.abs(two[i] - one[i] - (i < gap ? 0 : one[i - gap])));
    }
    expect(off / top).toBeLessThan(1e-3);
  });
  it('補正のフィルタは 60〜100 Hz を 15 dB 以上強め、1 kHz を変えず、8 kHz を 20 dB 以上弱める', () => {
    const db = (f: number) => {
      const z = [Math.cos((2 * Math.PI * f) / FS), -Math.sin((2 * Math.PI * f) / FS)],
        z2 = [z[0] * z[0] - z[1] * z[1], 2 * z[0] * z[1]];
      return bassFilters(36, FS).reduce(
        (t, [b0, b1, b2, a1, a2]) =>
          t +
          20 *
            Math.log10(
              Math.hypot(b0 + b1 * z[0] + b2 * z2[0], b1 * z[1] + b2 * z2[1]) /
                Math.hypot(1 + a1 * z[0] + a2 * z2[0], a1 * z[1] + a2 * z2[1]),
            ),
        0,
      );
    };
    expect(db(60)).toBeGreaterThan(20);
    expect(db(100)).toBeGreaterThan(15);
    expect(Math.abs(db(1000))).toBeLessThan(1.5);
    expect(db(8000)).toBeLessThan(-20);
  });
  it('巻弦の弦だけの減衰は、0.5〜1.6 kHz で録音の範囲（約 4〜14 dB/s）', () => {
    for (const key of [24, 33, 36]) {
      const k = P.keys[key - KEY_LO];
      for (let i = 0; i < k.N; i++) {
        const f = k.w[0][i] / (2 * Math.PI);
        if (f < 500 || f > 1600) continue;
        expect(8.686 * k.sg[0][i]).toBeGreaterThan(1);
        expect(8.686 * k.sg[0][i]).toBeLessThan(14);
      }
    }
  });
  it('1 本弦の部分音も、速く減る成分と、少し違う周波数で小さく長く残る成分に分かれる', () => {
    const m = hit(24),
      km = P.keys[24 - KEY_LO];
    for (const n of [10, 15, 20]) {
      const [a, b] = near(m, km.w[0][n - 1] / (2 * Math.PI), 1.5);
      expect(b[0] / a[0]).toBeGreaterThan(0.2);
      expect(b[0] / a[0]).toBeLessThan(1.3);
      expect(Math.max(a[1], b[1]) / Math.min(a[1], b[1])).toBeGreaterThan(1.3);
      expect(Math.abs(a[2] - b[2])).toBeGreaterThan(0.05);
    }
  });
  it('ファントム部分音は番号の近い部分音の和の周波数に並び、もとの部分音の和の速さで減る', () => {
    const s = P.keys[24 - KEY_LO].s,
      f0 = f0Of(s),
      /* 同じ大きさの部分音 40 個 */
      ps = Array.from({ length: 41 }, (_, n) =>
        n ? { w: 2 * Math.PI * partialHz(s, n), s: 0.1 * n, fr: 1, fi: 0, sd: 1 } : undefined,
      ),
      L = phantoms(s, [ps, []], 1),
      amp = (m: number, n: number) => {
        const p = L.find((x) => Math.abs(x.w - 2 * Math.PI * (partialHz(s, m) + partialHz(s, n))) < 1e-6);
        return p ? Math.hypot(p.fr, p.fi) : 0;
      };
    expect(L.length).toBeGreaterThan(50);
    /* 縦のモードより下では、番号の離れた組ほど弱い */
    expect(amp(8, 9)).toBeGreaterThan(3 * amp(5, 12));
    const p = L.find((x) => Math.abs(x.w - 2 * Math.PI * 2 * partialHz(s, 20)) < 1e-6);
    expect(p?.s).toBeCloseTo(4, 9);
    expect(p?.sd).toBe(2);
    /* 40 次の部分音より数 f₀ 低い所に出る（非調和性が 1/4 の列になる） */
    expect(partialHz(s, 40) - 2 * partialHz(s, 20)).toBeGreaterThan(f0);
    /* 力の 2 乗に比例する */
    const twice = phantoms(s, [ps.map((x) => x && { ...x, fr: 2 }), []], 1);
    expect(Math.hypot(twice[0].fr, twice[0].fi) / Math.hypot(L[0].fr, L[0].fi)).toBeCloseTo(4, 9);
  });
  it('強打の C1 の音では、ファントム部分音の線がまわりより 10 dB 以上高い（録音は 16〜19 dB）', () => {
    const y = play(24, 6, 1.2),
      N = FS,
      o = Math.round(0.05 * FS),
      /* ブラックマン窓を掛けた 1 秒の音の、周波数 f の大きさ [dB] */
      lv = (f: number) => {
        let r = 0,
          i = 0;
        for (let t = 0; t < N; t++) {
          const u = (2 * Math.PI * t) / N,
            x = y[o + t] * (0.42 - 0.5 * Math.cos(u) + 0.08 * Math.cos(2 * u)),
            a = (2 * Math.PI * f * t) / FS;
          r += x * Math.cos(a);
          i += x * Math.sin(a);
        }
        return 20 * Math.log10(Math.hypot(r, i) + 1e-12);
      },
      ws = P.keys[24 - KEY_LO].w[0],
      hz = (n: number) => ws[n - 1] / (2 * Math.PI),
      f0 = hz(1),
      d: number[] = [];
    for (let m = 16; m <= 26; m += 2) {
      const f = 2 * hz(m),
        gap = (g: number) => Math.min(...Array.from(ws, (w) => Math.abs(w / (2 * Math.PI) - g)));
      if (gap(f) < 6) continue;
      const bg = [-0.4, -0.28, 0.28, 0.4].map((x) => f + x * f0).filter((g) => gap(g) > 6);
      if (!bg.length) continue;
      const q = bg.map(lv).sort((a, b) => a - b);
      d.push(lv(f) - q[q.length >> 1]);
    }
    expect(d.length).toBeGreaterThan(2);
    d.sort((a, b) => a - b);
    expect(d[d.length >> 1]).toBeGreaterThan(10);
  });
});

describe('部屋ごとの低音の釣り合い', () => {
  const spec = (v: string, r = 4.5) => {
    const s = reverbSpec(roomOf(v), r);
    return { ...s, low: roomLow(s) };
  };
  /** インパルス応答の、中心 f のオクターブの平均の大きさ [dB] */
  function band(v: string, f: number): number {
    const N = 2 ** 18,
      re = new Float64Array(N),
      R = new Float64Array(N),
      im = new Float64Array(N),
      rv = new Reverb(48000);
    re[0] = R[0] = 1;
    rv.set(spec(v));
    rv.process(re, R, 0, N);
    fftArrays(re, im);
    let e = 0,
      n = 0;
    for (let k = Math.ceil((f / Math.SQRT2) * (N / 48000)); k < f * Math.SQRT2 * (N / 48000); k++, n++)
      e += re[k] ** 2 + im[k] ** 2;
    return 10 * Math.log10(e / n);
  }
  it('残響なしと練習室では補正しない', () => {
    expect(spec('off').low).toBeUndefined();
    expect(spec('studio').low).toBeUndefined();
  });
  it('ホールと教会の 63 Hz の弱まりは練習室に近く、中音は変えない', () => {
    const ref = band('studio', 63) - band('studio', 500);
    for (const v of ['small', 'hall', 'church']) {
      expect(Math.abs(band(v, 63) - band(v, 500) - ref)).toBeLessThan(2.5);
      expect(Math.abs(band(v, 500))).toBeLessThan(1.5);
    }
  });
});
