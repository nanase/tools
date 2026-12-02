import { describe, expect, it } from 'vitest';
import { parse } from '../src/lib/parse';
import { C } from '../src/tools/guitar/body';
import { barStarts } from '../src/tools/organ/score';
import { coupled, cvec, project } from '../src/tools/piano/eig';
import { boardDesc, Engine, minPhaseFir } from '../src/tools/piano/engine';
import { type StruckString, strike } from '../src/tools/piano/hammer';
import { coefOf, DamperLog, damperFade, envOf, Gliss, ripRadius, ripTime } from '../src/tools/piano/keys';
import { damperRate, hammerOf, makePiano, NO_DAMPER, type Piano, strikeKey } from '../src/tools/piano/model';
import {
  dynamics,
  eventsFrom,
  PIECES,
  type PlayEv,
  pedalPoints,
  pieceOf,
  playEvents,
  TempoMap,
  tempoOf,
  voicing,
} from '../src/tools/piano/score';
import { admittance, hfPressure, makeBoard, pressure, radLo, sigma } from '../src/tools/piano/soundboard';
import {
  etaOf,
  f0Of,
  inharm,
  KEY_HI,
  KEY_LO,
  keyString,
  noteHz,
  noteName,
  PIANO_TYPES,
  partialHz,
  pianoTypeOf,
  tuning,
} from '../src/tools/piano/strings';

const FS = 48000;
const piano = (type = 'concert', unison = 1): Piano =>
  makePiano(
    {
      type: pianoTypeOf(type),
      board: { wood: 'spruce', area: pianoTypeOf(type).area, h: 9e-3, f1: pianoTypeOf(type).f1 },
      a4: 440,
      stretch: true,
      unison,
      hard: 1,
    },
    FS,
  );
const P = piano();
const cents = (a: number, b: number) => 1200 * Math.log2(a / b);
const rms = (y: Float32Array, a: number, b: number) => {
  let s = 0;
  for (let i = Math.round(a * FS); i < Math.round(b * FS); i++) s += y[i] * y[i];
  return Math.sqrt(s / ((b - a) * FS));
};
/** 鍵 key を打って dur 秒ぶん鳴らす（release で鍵を離す時刻、pedal でペダル） */
function play(key: number, v: number, dur: number, release = Infinity, pedal = false): Float32Array {
  const e = new Engine(FS);
  e.setBoard(boardDesc(P.board));
  e.setPedal(pedal);
  e.strike(strikeKey(P, { key, v, soft: false, free: () => pedal }, FS).msg);
  const y = new Float32Array(Math.round(dur * FS));
  for (let i = 0; i < y.length; i += 128) {
    if (i / FS >= release && i / FS < release + 128 / FS) e.release(key);
    e.render(y, i, Math.min(128, y.length - i));
  }
  return y;
}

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
  it('mf（2.5 m/s）の 2〜4 kHz の部分音は、0.15〜1 kHz より 30 dB 以上弱い（録音に合わせる前は約 −22 dB）', () => {
    for (const key of [36, 60]) {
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
      expect(10 * Math.log10(hi / lo)).toBeLessThan(-30);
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
    /* 次のペダルの出来事から、また離した鍵の音が響き続ける */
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

describe('曲のベロシティとペダル', () => {
  it('和音の最も高い右手の音を強く、間の音を弱くする', () => {
    const k = voicing([
      { t: 0, d: 1, n: 48, h: 1 },
      { t: 0, d: 1, n: 60, h: 0 },
      { t: 0, d: 1, n: 64, h: 0 },
      { t: 0, d: 1, n: 67, h: 0 },
    ]);
    expect(k[3]).toBeGreaterThan(k[1]);
    expect(k[0]).toBeGreaterThan(k[2]);
  });
  it('楽譜のベロシティは、曲の中央の値を 1 として、比を縮めた倍率にする。ベロシティのない曲は null', () => {
    const n = (v?: number) => ({ t: 0, d: 1, n: 60, h: 0, ...(v === undefined ? {} : { v }) });
    expect(dynamics([n(), n()])).toBeNull();
    const k = dynamics([n(62), n(62), n(62), n(95), n(123)]) as Float64Array;
    expect(k[0]).toBe(1);
    expect(k[3]).toBeGreaterThan(1.5);
    expect(k[4]).toBeGreaterThan(k[3]);
    /* pp（62）と f（95）の打鍵の速さの比は、強弱の目安（0.8 と 4 m/s）の 5 倍より小さい */
    expect(k[3]).toBeLessThan(2.5);
  });
  it('ジムノペディにはすべての音にベロシティがあり、自動の打鍵の速さは旋律の f で大きく、範囲に収まる', async () => {
    for (const p of PIECES) {
      const { notes } = await p.load(),
        has = notes.filter((x) => x.v !== undefined).length;
      /* ベロシティは、ある曲ではすべての音にある（ジムノペディのほか、MIDI を編集して強弱を付けた曲） */
      expect([0, notes.length]).toContain(has);
      if (p.v.startsWith('gymno')) expect(has).toBe(notes.length);
      const vs = playEvents(p, notes, 2.5, 'auto').flatMap((e) => (e.type === 'on' ? [e.v] : []));
      expect(Math.min(...vs)).toBeGreaterThanOrEqual(0.3);
      expect(Math.max(...vs)).toBeLessThanOrEqual(7);
      if (p.v === 'gymno2') expect(Math.max(...vs) / Math.min(...vs)).toBeGreaterThan(3);
    }
  });
  it('輪の大きさはハンマーの速さとともに増え、pp は mf の半分より小さく、ff は mf の 1.4 倍より小さい', () => {
    for (const [a, b] of [
      [0.3, 0.8],
      [0.8, 1.5],
      [1.5, 2.5],
      [2.5, 4],
      [4, 7],
    ])
      expect(ripRadius(b)).toBeGreaterThan(ripRadius(a));
    expect(ripRadius(0.8) / ripRadius(2.5)).toBeLessThan(0.5);
    expect(ripRadius(6) / ripRadius(2.5)).toBeLessThan(1.4);
  });
  it('輪は強い音ほど長く続き、ff は mf の 1.5 倍より長い。最も弱い音でも 0.25 s は続く', () => {
    for (const [a, b] of [
      [0.8, 1.5],
      [1.5, 2.5],
      [2.5, 4],
      [4, 7],
    ])
      expect(ripTime(b)).toBeGreaterThan(ripTime(a));
    expect(ripTime(2.5)).toBeCloseTo(0.6, 12);
    expect(ripTime(6) / ripTime(2.5)).toBeGreaterThan(1.5);
    expect(ripTime(0.3)).toBe(0.25);
  });
  it('低音の音名が変わる拍で踏みかえる', () => {
    const pts = pedalPoints([
      { t: 0, d: 4, n: 36, h: 1 },
      { t: 0, d: 1, n: 60, h: 0 },
      { t: 1, d: 1, n: 64, h: 0 },
      { t: 4, d: 4, n: 43, h: 1 },
      { t: 8, d: 4, n: 43, h: 1 },
      { t: 12, d: 4, n: 41, h: 1 },
    ]);
    expect(pts).toEqual([0, 4, 12]);
  });
  it('演奏の記録のペダルがある曲（ブゾーニ編のシャコンヌ）は、自動のとき記録のとおりに踏み、踏む・踏まないは今までどおり', async () => {
    const pc = pieceOf('chaconne'),
      { notes, pedal } = await pc.load(),
      ons = (m: 'auto' | 'on' | 'off') =>
        playEvents(pc, notes, 2.5, m, pedal).filter((e) => e.type === 'pedal' && e.on).length;
    expect(pedal?.length).toBeGreaterThan(1000);
    expect(ons('auto')).toBe(pedal?.filter((x) => x[1] === 1).length);
    expect(ons('on')).toBe(1);
    expect(ons('off')).toBe(0);
  });
  it('単位: 速さ m/s・セント', () => {
    expect(parse('2.5m/s', 'm/s')).toBe(2.5);
    expect(parse('1.5セント', 'セント')).toBe(1.5);
    expect(parse('2cents', 'セント')).toBe(2);
  });
  it('テンポの比の表: 比 0.5 の区間は 2 倍の時間がかかり、拍に戻せる', () => {
    const tm = new TempoMap([
      [4, 0.5],
      [6, 1],
    ]);
    expect(tm.tau(4)).toBe(4);
    expect(tm.tau(6)).toBe(8);
    expect(tm.tau(10)).toBe(12);
    for (const b of [0, 3.5, 5, 7.25]) expect(tm.beat(tm.tau(b))).toBeCloseTo(b, 12);
  });
  it('どの曲も、鍵盤の音域に収まり、小節の長さがそろう', async () => {
    const bars: Record<string, number> = {
      bwv846: 35,
      gymno1: 78,
      gymno2: 65,
      gymno3: 60,
      moon1: 69,
      moon3: 264,
      fantaisie: 138,
      campanella: 144,
      jeux: 88,
      arabesque1: 107,
    };
    for (const p of PIECES) {
      const { notes, meter } = await p.load(),
        end = Math.max(...notes.map((x) => x.t + x.d));
      expect(notes.length).toBeGreaterThan(300);
      for (const x of notes) {
        expect(x.n).toBeGreaterThanOrEqual(KEY_LO);
        expect(x.n).toBeLessThanOrEqual(KEY_HI);
        expect(x.d).toBeGreaterThan(0);
        expect([0, 1]).toContain(x.h);
      }
      /* 拍子の変わる曲は、拍子の変化から小節を数える */
      const n = meter ? barStarts(meter, p.pickup, end).length : Math.ceil((end - p.pickup) / p.bar - 1e-9);
      if (bars[p.v]) expect(n).toBe(bars[p.v]);
    }
  });
});

describe('曲の音符がすべて鳴る', () => {
  it('月光 第 1 楽章の 3 連符は途切れない（LilyPond の MIDI で落ちていた小節 9・46 の E4 を戻した）', async () => {
    const { notes } = await pieceOf('moon1').load(),
      on = new Set(notes.map((x) => Math.round(x.t * 3)));
    for (const b of [9, 46])
      expect(notes.some((x) => x.n === 64 && Math.abs(x.t - ((b - 1) * 4 + 2 / 3)) < 1e-6)).toBe(true);
    const last = Math.max(...on);
    for (let k = 1; k < last; k++) if (on.has(k - 1) && on.has(k + 1)) expect(on.has(k)).toBe(true);
  });
  it('アラベスク 第 1 番の小節 38 の E5 は、楽譜のタイのとおり小節 39 で打ち直さない', async () => {
    const { notes } = await pieceOf('arabesque1').load(),
      e5 = notes.filter((x) => x.n === 76 && x.h === 0 && x.t >= 37 * 4 && x.t <= 38 * 4);
    expect(e5.map((x) => x.t)).toEqual([37 * 4]);
    expect(e5[0].d).toBeCloseTo(4 + 1 / 3, 2);
  });
  it('どの曲も、すべての音符に打鍵の出来事がちょうど 1 つあり、同じ鍵の離鍵は打鍵の数だけある', async () => {
    for (const p of PIECES) {
      const { notes } = await p.load(),
        ev = playEvents(p, notes, 2.5, 'auto'),
        ons = ev.filter((e) => e.type === 'on');
      expect(ons.length).toBe(notes.length);
      expect(new Set(ons.map((e) => (e.type === 'on' ? e.i : -1))).size).toBe(notes.length);
      expect(ev.filter((e) => e.type === 'off').length).toBe(notes.length);
    }
  });
  /** 曲の範囲 [b0, b1) 拍を演奏のとおりに予約して鳴らし、打った鍵のモードが 40 ms 後も鳴っていない音符を返す */
  async function silent(v: string, b0: number, b1: number): Promise<number[]> {
    const pc = pieceOf(v),
      data = await pc.load(),
      notes = data.notes,
      ev = playEvents(pc, notes, 2.5, 'auto').filter((e) => e.b >= b0 && e.b < b1),
      tm = new TempoMap(tempoOf(pc, data)),
      spb = 60 / pc.bpm,
      t0 = tm.tau(b0) * spb,
      e = new Engine(FS),
      /* 打鍵ごとの声（Engine の中の配列は、鳴らすたびに作り直される） */
      voices = () => (e as unknown as { voices: { n: number; own: Int16Array }[] }).voices,
      held = new Map<number, number>(),
      wait: { at: number; i: number; key: number; v: { n: number; own: Int16Array } }[] = [],
      bad: number[] = [],
      y = new Float32Array(128);
    let pedal = false,
      k = 0;
    e.setBoard(boardDesc(P.board));
    for (let i = 0; k < ev.length || wait.length; i += 128) {
      const t = t0 + i / FS;
      while (k < ev.length && tm.tau(ev[k].b) * spb <= t) {
        const x = ev[k++];
        if (x.type === 'pedal') {
          pedal = x.on;
          e.setPedal(pedal);
        } else if (x.type === 'off') {
          const c = (held.get(x.key) ?? 1) - 1;
          if (c > 0) held.set(x.key, c);
          else {
            held.delete(x.key);
            e.release(x.key);
          }
        } else {
          held.set(x.key, (held.get(x.key) ?? 0) + 1);
          e.strike(
            strikeKey(P, { key: x.key, v: x.v, soft: false, free: (q) => pedal || held.has(q) || q >= NO_DAMPER }, FS)
              .msg,
          );
          wait.push({ at: t + 0.04, i: x.i, key: x.key, v: voices()[voices().length - 1] });
        }
      }
      e.render(y, 0, 128);
      for (let j = wait.length - 1; j >= 0; j--) {
        const w = wait[j];
        if (w.at > t) continue;
        let own = 0;
        for (let m = 0; m < w.v.n; m++) if (w.v.own[m] === w.key) own++;
        if (!own) bad.push(w.i);
        wait.splice(j, 1);
      }
    }
    return bad;
  }
  it('打った鍵のモードは、刈り込まれずに 40 ms 後も鳴っている（月光 第 1 楽章の小節 9、第 3 楽章の初め）', async () => {
    expect(await silent('moon1', 32, 36)).toEqual([]);
    expect(await silent('moon3', 0, 12)).toEqual([]);
  });
});

describe('途中から弾く', () => {
  const on = (b: number, key: number, i: number): PlayEv => ({ b, type: 'on', key, v: 2, jit: 0.003, i }),
    off = (b: number, key: number): PlayEv => ({ b, type: 'off', key });
  it('その拍より前の出来事を飛ばし、押している鍵だけを打ち直す。ペダルはその時点の状態', () => {
    const ev = [
      on(0, 60, 0),
      { b: 0.12, type: 'pedal', on: true },
      on(1, 62, 1),
      off(1.94, 62),
      on(2, 64, 2),
      off(3.88, 60),
    ];
    const r = eventsFrom(ev as PlayEv[], 2);
    expect(r.pedal).toBe(true);
    expect(r.ev).toEqual([{ ...on(2, 60, 0), jit: 0 }, on(2, 64, 2), off(3.88, 60)]);
  });
  it('同じ鍵を重ねて押していれば 1 回だけ打ち直し、余る離鍵は除く', () => {
    const r = eventsFrom([on(0, 60, 0), on(1, 60, 1), off(1.94, 60), off(3.88, 60)], 1.5);
    expect(r.ev).toEqual([{ ...on(1.5, 60, 1), jit: 0 }, off(3.88, 60)]);
  });
  it('どの曲のどこから弾いても、鍵ごとに打鍵と離鍵の数がそろう', async () => {
    for (const p of PIECES) {
      const { notes } = await p.load(),
        ev = playEvents(p, notes, 2.5, 'auto'),
        end = Math.max(...notes.map((x) => x.t + x.d));
      for (const f of [0.1, 0.37, 0.5, 0.83]) {
        const b0 = end * f,
          r = eventsFrom(ev, b0).ev,
          n = new Map<number, number>();
        for (const e of r) {
          expect(e.b).toBeGreaterThanOrEqual(b0 - 1e-6);
          if (e.type !== 'pedal') n.set(e.key, (n.get(e.key) ?? 0) + (e.type === 'on' ? 1 : -1));
        }
        expect([...n.values()].every((c) => c === 0)).toBe(true);
      }
    }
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
  it('mf（2.5 m/s）まではフェルトの硬さを変えず、ff（6 m/s）で録音に合わせて柔らかくした補正をなくす', () => {
    expect(hammerOf(36, 1, 2.5).K).toBe(hammerOf(36).K);
    expect(hammerOf(36, 1, 6).K / hammerOf(36).K).toBeCloseTo(10, 6);
    expect(hammerOf(36, 1, 7).K).toBe(hammerOf(36, 1, 6).K);
    expect(hammerOf(36, 1, 4.25).K / hammerOf(36).K).toBeCloseTo(Math.sqrt(10), 6);
    /* C7 より上はもともと柔らかくしていない */
    expect(hammerOf(100, 1, 6).K).toBe(hammerOf(100).K);
    /* 打鍵ではハンマーの速さで硬さが決まる */
    const st = strikeKey(P, { key: 36, v: 6, soft: false, free: () => false }, FS);
    expect(st.hammer.K).toBe(hammerOf(36, 1, 6).K);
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
