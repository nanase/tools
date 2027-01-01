import { describe, expect, it } from 'vitest';
import { coupled, cvec, project } from '../src/lib/acoustics/eig';
import { bassW, phantoms } from '../src/lib/acoustics/piano/bass';
import { type StruckString, strike } from '../src/lib/acoustics/piano/hammer';
import {
  bridgeAdmittance,
  damperRate,
  endLoss,
  firstDecay,
  hammerOf,
  NO_DAMPER,
  strikeKey,
} from '../src/lib/acoustics/piano/model';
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
import { noteName } from '../src/lib/music/note';
import { coefOf, DamperLog, damperFade, envOf, Gliss } from '../src/tools/piano/keys';
import { boardFacts, boardResp } from '../src/tools/piano/plot';
import { cents, FS } from './helpers/audio';
import { boardOf, P, piano, play, soundOf } from './piano-helpers';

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
  const stringOf = (key: number): StruckString => {
      const { s, x0, w, sg } = P.keys[key - KEY_LO];
      return { L: s.L, mu: s.mu, T: s.T, ns: s.ns, x0, w: w[0], s: sg[0] };
    },
    hitString = (key: number, v: number) => strike(stringOf(key), { ...hammerOf(key), v }, FS),
    /** 速さ v で打った弦の力の、f0〜f1 Hz の部分音の、0.15〜1 kHz に対する比 [dB] */
    bright = (key: number, v: number, f0: number, f1: number): number => {
      const k = P.keys[key - KEY_LO],
        c = hitString(key, v);
      let lo = 0,
        hi = 0;
      for (let i = 0; i < k.N; i++) {
        const f = k.w[0][i] / (2 * Math.PI),
          a = (i + 1) ** 2 * (c.q[i] ** 2 + (c.dq[i] / k.w[0][i]) ** 2);
        if (f >= 150 && f < 1000) lo += a;
        else if (f >= f0 && f < f1) hi += a;
      }
      return 10 * Math.log10(hi / lo);
    };
  it('衝突は数 ms で終わり、速く打つほど力が大きく、接触が短い', () => {
    const a = hitString(60, 1),
      b = hitString(60, 5);
    expect(a.tc).toBeGreaterThan(0.5e-3);
    expect(a.tc).toBeLessThan(6e-3);
    expect(b.fmax).toBeGreaterThan(3 * a.fmax);
    expect(b.tc).toBeLessThan(a.tc);
    /* ハンマーは跳ね返る */
    expect(b.vOut).toBeLessThan(0);
  });
  it('高音のハンマーは軽く硬く、接触が短い', () => {
    expect(hammerOf(96).m).toBeLessThan(hammerOf(36).m);
    expect(hitString(96, 3).tc).toBeLessThan(hitString(60, 3).tc);
  });
  it('2 m/s で打ったフェルトの圧縮と接触時間は、柳沢・中村 (1984) の測定（A3〜A5）と 20 % 以内で合う', () => {
    /* [鍵, 測定の圧縮 mm, 測定の接触時間 ms] */
    for (const [key, d, tc] of [
      [57, 0.62, 2.6],
      [69, 0.75, 1.9],
      [81, 0.7, 1.6],
    ]) {
      const c = hitString(key, 2);
      expect(Math.abs((c.dmax * 1000) / d - 1), `鍵 ${key} の圧縮`).toBeLessThan(0.2);
      expect(Math.abs((c.tc * 1000) / tc - 1), `鍵 ${key} の接触時間`).toBeLessThan(0.2);
    }
    /* C7 の接触時間は 1 ms 前後 */
    expect(hitString(96, 2).tc * 1000).toBeLessThan(1.3);
  });
  it('mf（2.5 m/s）の 2〜4 kHz の部分音は、0.15〜1 kHz より低音でも中音でも 18 dB 以上弱い', () => {
    for (const key of [24, 36, 48, 60]) expect(bright(key, 2.5, 2000, 4000)).toBeLessThan(-18);
  });
  it('強く打つほど高い部分音が強まる（中音の 4〜10 kHz の、0.15〜1 kHz に対する比が mf から ff で 10 dB 以上）', () => {
    const [p, mf, ff] = [0.8, 2.5, 6].map((v) => bright(60, v, 4000, 10000));
    expect(ff - mf).toBeGreaterThan(10);
    expect(mf - p).toBeGreaterThan(10);
  });
  it('力積はハンマーの運動量の変化に等しい', () => {
    const m = hammerOf(60).m,
      c = hitString(60, 3);
    let J = 0;
    for (const f of c.force) J += f * c.dtF;
    expect((J * stringOf(60).ns) / m).toBeCloseTo(3 - c.vOut, 2);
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
  it('3 本弦の第 1 部分音は、初めに速く、後で遅く減る（二段減衰）', () => {
    for (const key of [48, 60, 72]) {
      const [fast, slow] = firstDecay(P, key);
      expect(slow).toBeGreaterThan(0);
      expect(fast / slow).toBeGreaterThan(2);
    }
  });
  it('響板の駆動点アドミタンスの実部は正', () => {
    for (const f of [30, 80, 200, 500, 1000, 3000, 8000])
      for (const k of [0, 27, 60, 87])
        expect(bridgeAdmittance(boardOf('concert'), k, k, 2 * Math.PI * f)[0]).toBeGreaterThan(0);
  });
});

describe('響板のパネル', () => {
  it('平均のアドミタンスは 0.4〜0.7 mm/(s·N)。大きいピアノほど、1 kHz より下のモードが多い', () => {
    const [c, g, u] = (['concert', 'grand', 'upright'] as const).map((t) => boardFacts(boardOf(t)));
    for (const { mean } of [c, g, u]) {
      expect(mean).toBeGreaterThan(0.4e-3);
      expect(mean).toBeLessThan(0.7e-3);
    }
    expect(c.modes).toBeGreaterThan(g.modes);
    expect(g.modes).toBeGreaterThan(u.modes);
  });
  it('音圧 ÷ 力は、駒へ力を加えたときの音の計算と同じ', () => {
    const b = soundOf('concert', FS),
      r = boardResp(b, 27),
      o = [0, 0, 0, 0];
    for (const f of [60, 131, 400, 1500, 5000]) {
      b.exact(27, 2 * Math.PI * f, 0, o);
      expect(Math.abs(cents(r.p(f), Math.hypot(...o) / Math.SQRT2))).toBeLessThan(20);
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
    const st = strikeKey(P, { key: 48, v: 2.5, soft: false, free: (k) => k === 60, view: true }, FS),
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
    expect(a1).toBeGreaterThan(20 * a0);
    expect(v.parts.some((p) => p.own.includes(48)) && v.parts.some((p) => p.own.includes(60))).toBe(true);
    /* C3 の持つモードを止めても、C4 の持つモードで揺れ続ける */
    const cut = (o: number) => (o === 48 ? 0 : 1);
    expect(Math.max(...[0, 0.3, 0.6, 0.9].map((dt) => amp(2 + dt / 261.6, 2, cut)))).toBeGreaterThan(2 * a0);
    /* ダンパーの下りた弦は共鳴しない */
    expect(strikeKey(P, { key: 48, v: 2.5, soft: false, free: () => false, view: true }, FS).view.sym).toEqual([]);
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
  it('整音の倍率は硬さにだけ掛かり、ソフトペダルは弦を 1 本減らして硬さを 0.75 倍にする', () => {
    for (const k of [21, 60, 108]) {
      const { K, ...h } = hammerOf(k),
        { K: K2, ...h2 } = hammerOf(k, 1.5);
      expect(K2 / K).toBeCloseTo(1.5, 12);
      expect(h2).toEqual(h);
    }
    for (const [key, n] of [
      [24, 1],
      [40, 1],
      [60, 2],
    ]) {
      const st = strikeKey(P, { key, v: 3, soft: true, free: () => false }, FS);
      expect(st.struck).toBe(n);
      expect(st.hammer.K / hammerOf(key).K).toBeCloseTo(0.75, 12);
    }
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
        const { msg: m, contact: c } = strikeKey(P, { key, v, soft, free: () => pedal }, FS),
          n1 = c.n1,
          f = new Float64Array(n1 + 60);
        f.set(m.att.subarray(0, f.length));
        for (let i = 0; i < m.N; i++)
          for (let t = n1 - 45; t < f.length; t++) {
            const e = Math.exp((-m.s[i] * t) / FS),
              a = (m.w[i] * t) / FS;
            f[t] += e * (m.fr[i] * Math.cos(a) - m.fi[i] * Math.sin(a));
          }
        /* 低い部分音は、駒へ逃げない減り方で戻してある */
        for (const o of m.low)
          for (let t = n1 - 45; t < f.length; t++) {
            const e = Math.exp((-P.keys[key - KEY_LO].sg[o.j][o.n] * t) / FS),
              a = (o.w * t) / FS;
            f[t] += e * (o.fr * Math.cos(a) - o.fi * Math.sin(a));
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
  it('最低音をとても弱く打っても力が有限の値になる', () => {
    const { msg: m, contact: c } = strikeKey(P, { key: 21, v: 0.05, soft: true, free: () => false }, FS);
    expect(c.n1).toBe(Math.ceil(0.012 * FS));
    expect(m.att.every(Number.isFinite)).toBe(true);
  });
});

describe('低音の弦（録音に合わせた成分と補正）', () => {
  const hit = (key: number, v = 6) => strikeKey(P, { key, v, soft: false, free: () => false }, FS).msg;
  it('低音の成分は F♯2 まで全部入れ、E3 から上には入れない', () => {
    expect([21, 42, 47, 52, 60, 108].map(bassW)).toEqual([1, 1, 0.5, 0, 0, 0]);
    expect(phantoms(P.keys[60 - KEY_LO].s, [[], []], 1)).toEqual([]);
  });
  it('駒の端での損失は C6 まで変えず、F♯6 のあたりで最も大きい', () => {
    for (const k of [21, 60, 84]) expect(endLoss(k)).toBe(1);
    expect(endLoss(90)).toBeGreaterThan(endLoss(87));
    expect(endLoss(90)).toBeGreaterThan(endLoss(96));
    expect(endLoss(96)).toBeGreaterThan(endLoss(108));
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
    const m = hit(24);
    for (const n of [10, 15, 20]) {
      const a = m.low.find((o) => o.n === n - 1);
      if (!a) throw new Error(`部分音 ${n} がない`);
      /* 残る成分は、差が 1.5 Hz より小さいモードのうち最も大きいもの */
      const near = Array.from({ length: m.N }, (_, i) => i).filter((i) => Math.abs(m.w[i] - a.w) < 1.5 * 2 * Math.PI),
        size = (i: number) => Math.hypot(m.fr[i], m.fi[i]),
        b = near.reduce((p, q) => (size(q) > size(p) ? q : p)),
        r = size(b) / Math.hypot(a.fr, a.fi);
      expect(r).toBeGreaterThan(0.05);
      expect(r).toBeLessThan(0.3);
      expect(m.s[b]).toBeLessThan(a.s);
      expect(Math.abs(m.w[b] - a.w) / (2 * Math.PI)).toBeGreaterThan(0.05);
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
