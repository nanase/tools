/**
 * piano の計算の固定。strings（弦のスケーリング・調律）・hammer（衝突）・eig（結合したモード）・
 * model（ピアノ 1 台の組み立てと打鍵 1 回）・board-data と board（響板の表とその応答）・low・resonance・attack・send（音を出すスレッドへ
 * 渡す値）・file（MIDI から曲）・score（声部・強弱・ペダル・演奏の出来事）・keys の式と Gliss・DamperLog・kbview の式・strgraph の目盛り。
 * 標本化周波数は 16 kHz にして重さを抑える。アップライトの値は固定しない。
 * Engine（音を作るクラス）・Keys・KbCanvas・StrGraph（描画）・audio・synth・worker・worklet・
 * 曲の音符（scores/ と PIECES の中身）・client・view・play・midi（ページの状態と画面の操作）は対象外
 */

import { coupled, csqrt, cvec, project } from '../../../src/lib/acoustics/eig';
import { bassW } from '../../../src/lib/acoustics/piano/bass';
import { splineWeights } from '../../../src/lib/acoustics/piano/board-data';
import { type HammerSpec, type StruckString, strike, strikeWeights } from '../../../src/lib/acoustics/piano/hammer';
import {
  bridgeAdmittance,
  damperRate,
  endLoss,
  firstDecay,
  hammerOf,
  KEYS,
  makePiano,
  NO_DAMPER,
  type Piano,
  type Strike,
  strikeKey,
  strikeRatio,
} from '../../../src/lib/acoustics/piano/model';
import { sendSpec } from '../../../src/lib/acoustics/piano/send';
import {
  COPPER,
  etaOf,
  f0Of,
  inharm,
  KEY_HI,
  KEY_LO,
  keyString,
  lengthOf,
  noteHz,
  PIANO_TYPES,
  partialHz,
  pianoTypeOf,
  STEEL,
  tuning,
} from '../../../src/lib/acoustics/piano/strings';
import { dynamics } from '../../../src/lib/music/expression';
import type { FilePart } from '../../../src/lib/music/midi-file';
import { isBlack, noteName } from '../../../src/lib/music/note';
import { CC, OFF, ON, type Smf } from '../../../src/lib/music/smf';
import { fileSong, HI, LO } from '../../../src/tools/piano/file';
import { levelOf, pedalSpans, ROLL_S, type RollNote, rollWindow } from '../../../src/tools/piano/kbview';
import {
  coefOf,
  DamperLog,
  damperFade,
  envOf,
  FIG_H,
  FIG_KY,
  FIG_W,
  Gliss,
  keyAtX,
  keyMid,
  keyRect,
  ripRadius,
  ripTime,
  velOf,
} from '../../../src/tools/piano/keys';
import {
  eventsFrom,
  type Piece,
  pedalPoints,
  pieceOf,
  playEvents,
  type ScoreNote,
  tempoOf,
  voicing,
} from '../../../src/tools/piano/score';
import { linTicks, logTicks } from '../../../src/tools/piano/strgraph';
import { blow, rigOf, soundOf, specOf } from '../../piano-helpers';
import { r9, type Scenes, strTol } from '../support';

const FS = 16000;
/** 値を固定する種類 */
const TYPES = PIANO_TYPES.filter((t) => t.v !== 'upright');
const SAMPLE_KEYS = [21, 33, 45, 60, 72, 84, 96, 108];

/** 作ったモデルのキャッシュ（同じ設定から同じものができる純粋な計算なので、場面をまたいで使い回す。中身は書き換えない） */
const pianos = new Map<string, Piano>();
function pianoOf(type: 'concert' | 'grand', stretch = true): Piano {
  const k = `${type}${stretch}`;
  let p = pianos.get(k);
  if (!p) {
    p = makePiano({ ...specOf(type), stretch }, soundOf(type, FS).d, FS);
    pianos.set(k, p);
  }
  return p;
}

/** 数と文字を 1 行にする（数は有効 9 桁） */
const row = (...xs: (number | string | boolean)[]): string =>
  xs.map((x) => (typeof x === 'number' ? r9(x) : String(x))).join(' ');

/** 数の列を 1 行にまとめる: 長さ・最小・最大・RMS・4 等分した区間ごとの平均（要約より短い） */
function dg(a: ArrayLike<number>): string {
  if (!a.length) return '0個';
  let am = 0;
  for (let i = 0; i < a.length; i++) if (Number.isFinite(a[i])) am = Math.max(am, Math.abs(a[i]));
  const v = Array.from(a, (x) => r9(x, am * 1e-12));
  const n = v.length,
    rms = Math.sqrt(v.reduce((s, x) => s + x * x, 0) / Math.max(1, n)),
    means = [0, 1, 2, 3].map((k) => {
      const part = v.slice(Math.floor((n * k) / 4), Math.floor((n * (k + 1)) / 4));
      return r9(part.reduce((s, x) => s + x, 0) / Math.max(1, part.length), am * 1e-12);
    });
  return `${n}個 ${r9(Math.min(...v))}〜${r9(Math.max(...v))} rms ${r9(rms)} [${means.join(' ')}]`;
}

const scenes: Scenes = {};

/* ---------- strings ---------- */
scenes['strings/定数と型'] = () => ({
  KEY_LO,
  KEY_HI,
  KEYS,
  STEEL,
  COPPER,
  PIANO_TYPES: TYPES,
  知らない型: pianoTypeOf('x').v,
  グランド: pianoTypeOf('grand').v,
});
scenes['strings/音名と周波数'] = () => ({
  noteHz: [21, 33, 57, 60, 69, 81, 108].map((n) => noteHz(n)),
  a4_442: [60, 69, 81].map((n) => noteHz(n, 442)),
  noteName: [21, 22, 59, 60, 61, 69, 108, -1].map(noteName),
  黒鍵: Array.from({ length: 24 }, (_, i) => (isBlack(21 + i) ? 1 : 0)).join(''),
  黒鍵の負の数: [isBlack(-1), isBlack(-2)],
});
scenes['strings/弦の寸法'] = () => {
  const out: Record<string, string[]> = {};
  for (const t of TYPES) {
    const f = tuning(t, 440, false);
    out[t.v] = (t.v === 'grand' ? SAMPLE_KEYS.concat([30, 31, 45, 46]) : [21, 45, 60, 96]).map((k) => {
      const s = keyString(k, t, f[k - KEY_LO]);
      return row(
        `鍵${k}`,
        `ns${s.ns}`,
        s.wound ? '巻' : '平',
        `L`,
        s.L,
        `d`,
        s.d,
        `dc`,
        s.dc,
        `mu`,
        s.mu,
        `B`,
        s.B,
        `T`,
        s.T,
        `inh`,
        inharm(s),
        `f0`,
        f0Of(s),
        `部分音`,
        partialHz(s, 1),
        partialHz(s, 2),
        partialHz(s, 8),
        partialHz(s, 20),
        `eta`,
        etaOf(s, 1, f[k - KEY_LO]),
        etaOf(s, 10, 10 * f[k - KEY_LO]),
      );
    });
  }
  return out;
};
scenes['strings/lengthOf 全鍵'] = () =>
  Object.fromEntries(TYPES.map((t) => [t.v, Float64Array.from({ length: KEYS }, (_, i) => lengthOf(KEY_LO + i, t))]));
scenes['strings/tuning'] = () => {
  const t = pianoTypeOf('grand');
  const eq = tuning(t, 440, false),
    st = tuning(t, 440, true);
  return {
    平均律: eq,
    ストレッチ: st,
    ずれのセント: Float64Array.from(st, (f, i) => 1200 * Math.log2(f / eq[i])),
    ストレッチの要所: [21, 40, 56, 57, 69, 70, 84, 108].map((k) => [k, eq[k - KEY_LO], st[k - KEY_LO]]),
    a4を変える: tuning(t, 415, true).slice(40, 52),
    コンサートグランド: Float64Array.from(
      tuning(pianoTypeOf('concert'), 440, true),
      (f, i) => 1200 * Math.log2(f / eq[i]),
    ),
  };
};

/* ---------- hammer ---------- */
/** 打鍵の試験用の弦（鍵 key の弦を fs で数十モード） */
function struck(key: number, ns = 2, N = 40): StruckString {
  const t = pianoTypeOf('grand'),
    f = tuning(t, 440, false)[key - KEY_LO],
    s = keyString(key, t, f),
    f0 = f0Of(s),
    B = inharm(s);
  return {
    L: s.L,
    mu: s.mu,
    T: s.T,
    ns,
    x0: strikeRatio(key) * s.L,
    w: Float64Array.from({ length: N }, (_, i) => 2 * Math.PI * (i + 1) * f0 * Math.sqrt(1 + B * (i + 1) ** 2)),
    s: Float64Array.from({ length: N }, (_, i) => 0.5 + 0.2 * i),
  };
}
scenes['hammer/strikeWeights'] = () => {
  const s = struck(60);
  return { 幅6mm: strikeWeights(s, 6e-3), 幅0: strikeWeights(s, 0), 幅広い: strikeWeights(s, 0.05) };
};
scenes['hammer/strike 鍵と速さ'] = () => {
  const out: Record<string, unknown> = {};
  for (const [key, v] of [
    [33, 2.5],
    [60, 0.8],
    [60, 2.5],
    [60, 6],
    [84, 2.5],
  ] as const) {
    const h: HammerSpec = { ...hammerOf(key), v },
      c = strike(struck(key), h, FS);
    out[`鍵${key} v${v}`] = row(
      'n1',
      c.n1,
      'tc',
      c.tc,
      'fmax',
      c.fmax,
      'dmax',
      c.dmax,
      'vOut',
      c.vOut,
      'dtF',
      c.dtF,
      'q',
      dg(c.q),
      'dq',
      dg(c.dq),
      'fb',
      dg(c.fb),
      'force',
      dg(c.force),
    );
  }
  return out;
};
scenes['hammer/strike 弦の本数'] = () => {
  const h: HammerSpec = { ...hammerOf(60), v: 2.5 };
  return [1, 2, 3].map((ns) => {
    const c = strike(struck(60, ns), h, FS);
    return { ns, n1: c.n1, tc: c.tc, fmax: c.fmax, vOut: c.vOut };
  });
};

/* ---------- eig ---------- */
scenes['eig/csqrt と cvec'] = () => ({
  csqrt: [
    [4, 0],
    [-4, 0],
    [0, 2],
    [0, -2],
    [3, 4],
    [3, -4],
    [-3, -4],
    [0, 0],
  ].map(([re, im]) => csqrt(re, im)),
  cvec: cvec(3),
});
scenes['eig/coupled と project'] = () => {
  const n = 4,
    d = cvec(n),
    v = cvec(n),
    w0 = cvec(n);
  for (let j = 0; j < n; j++) {
    d.re[j] = 1000 + 3.7 * j + 0.4 * j * j;
    d.im[j] = 0.5 + 0.1 * j;
    v.re[j] = 1.5 + 0.2 * j;
    v.im[j] = 0.1 * (j % 2);
    w0.re[j] = 1 - 0.3 * j;
    w0.im[j] = 0.2 * j;
  }
  const c = coupled(d, v),
    p = project(c, w0);
  return { lamRe: c.lam.re, lamIm: c.lam.im, u: c.u.map((x) => ({ re: x.re, im: x.im })), c: { re: p.re, im: p.im } };
};
scenes['eig/結合が 0 と 1 本'] = () => {
  const one = coupled(
      { re: Float64Array.of(500), im: Float64Array.of(1) },
      { re: Float64Array.of(2), im: Float64Array.of(0) },
    ),
    zero = coupled(cvec(2), cvec(2));
  return {
    一本: { lamRe: one.lam.re, lamIm: one.lam.im },
    結合なし: { lamRe: zero.lam.re.length, ok: [...zero.lam.re, ...zero.lam.im].every(Number.isFinite) },
  };
};

/* ---------- model ---------- */
scenes['model/鍵ごとの値'] = () => ({
  strikeRatio: Array.from({ length: KEYS }, (_, i) => strikeRatio(KEY_LO + i)),
  endLoss: Array.from({ length: KEYS }, (_, i) => endLoss(KEY_LO + i)),
  bassW: [21, 42, 45, 50, 52, 108].map(bassW),
  NO_DAMPER,
});
scenes['model/hammerOf'] = () => ({
  標準: SAMPLE_KEYS.map((k) => {
    const h = hammerOf(k);
    return row(`鍵${k}`, h.m, h.p, h.K, h.alpha, h.w);
  }),
  硬さ倍率: SAMPLE_KEYS.map((k) => hammerOf(k, 1.5).K / hammerOf(k).K),
});
scenes['model/bridgeAdmittance と firstDecay'] = () => {
  const p = pianoOf('grand');
  return {
    駆動点: SAMPLE_KEYS.map((k) => bridgeAdmittance(p.board, k - KEY_LO, k - KEY_LO, 2 * Math.PI * 440)),
    別の鍵: [30, 100, 1000, 5000, 15000].map((f) => bridgeAdmittance(p.board, 30, 39, 2 * Math.PI * f)),
    firstDecay: SAMPLE_KEYS.map((k) => firstDecay(p, k)),
  };
};
scenes['model/damperRate'] = () => {
  const p = pianoOf('grand');
  return SAMPLE_KEYS.concat([89, 90, 108]).map((k) => ({
    k,
    n: [1, 2, 3, 7, 10].map((n) => damperRate(p.keys[k - KEY_LO], n)),
    水平: damperRate(p.keys[k - KEY_LO], 3, 0.3),
  }));
};
scenes['model/makePiano'] = () => {
  const out: Record<string, unknown> = {};
  for (const [t, st, keys] of [
    ['grand', true, [21, 45, 72, 105]],
    ['concert', true, [33, 84]],
    ['grand', false, [60]],
  ] as const) {
    const p = pianoOf(t, st);
    out[`${t} ${st ? 'ストレッチ' : '平均律'}`] = {
      f1: dg(p.f1),
      N: dg(Int32Array.from(p.keys, (k) => k.N)),
      ns: dg(Int8Array.from(p.keys, (k) => k.s.ns)),
      x0: dg(Float64Array.from(p.keys, (k) => k.x0)),
      cents: SAMPLE_KEYS.map((k) => p.keys[k - KEY_LO].cents.map((c) => r9(c)).join(' ')),
      鍵のモード: keys.map((k) => {
        const km = p.keys[k - KEY_LO];
        return row(
          `鍵${k}`,
          `N${km.N}`,
          'w0',
          dg(km.w[0]),
          'sg0',
          dg(km.sg[0]),
          'yr',
          dg(km.yr),
          'yi',
          dg(km.yi),
          'w末',
          dg(km.w[km.s.ns - 1]),
        );
      }),
      共鳴の表: row(p.sym.f.length, 'f', dg(p.sym.f), 'key', dg(p.sym.key), 'j', dg(p.sym.j), 'n', dg(p.sym.n)),
      響板のモード数: p.board.n,
    };
  }
  return out;
};
scenes['model/makePiano ユニゾンと硬さ'] = () => {
  const { d } = soundOf('grand', FS),
    a = makePiano(specOf('grand', 0), d, 8000),
    b = makePiano({ ...specOf('grand', 4), hard: 2 }, d, 8000);
  return {
    ずれなし: SAMPLE_KEYS.map((k) => a.keys[k - KEY_LO].cents),
    ずれ4: SAMPLE_KEYS.map((k) => b.keys[k - KEY_LO].cents),
    低い標本化周波数のN: dg(Int32Array.from(a.keys, (k) => k.N)),
    硬さ: [a.spec.hard, b.spec.hard],
  };
};

/** 打鍵の結果を、数の列の要約と少数の成分にまとめる */
function strikeText(st: Strike) {
  const { msg, view, contact, hammer } = st;
  const part = (i: number): string => {
    const p = view.parts[i];
    return p
      ? row(
          `n${p.n}`,
          'ar',
          p.ar.map((x) => r9(x)).join(','),
          'ai',
          p.ai.map((x) => r9(x)).join(','),
          'lr',
          p.lr.map((x) => r9(x)).join(','),
          'li',
          p.li.map((x) => r9(x)).join(','),
          'own',
          p.own.join(','),
        )
      : '-';
  };
  return {
    msg: row(
      `鍵${msg.key}`,
      `N${msg.N}`,
      'w',
      dg(msg.w),
      's',
      dg(msg.s),
      'fr',
      dg(msg.fr),
      'fi',
      dg(msg.fi),
      'own',
      dg(msg.own),
      'sd',
      dg(msg.sd),
      'att',
      dg(msg.att),
    ),
    低い部分音: row(
      msg.low.length,
      'w',
      dg(msg.low.map((o) => o.w)),
      's',
      dg(msg.low.map((o) => o.s)),
      'fr',
      dg(msg.low.map((o) => o.fr)),
      'fi',
      dg(msg.low.map((o) => o.fi)),
    ),
    contact: row('n1', contact.n1, 'tc', contact.tc, 'fmax', contact.fmax, 'dmax', contact.dmax, 'vOut', contact.vOut),
    hammer: row('m', hammer.m, 'p', hammer.p, 'K', hammer.K, 'alpha', hammer.alpha, 'w', hammer.w, 'v', hammer.v),
    view: row(`鍵${view.key}`, 'L', view.L, 'x0', view.x0, `部分音${view.parts.length}`),
    第1: part(0),
    第2: part(1),
    共鳴: row(
      (view.sym ?? []).length,
      (view.sym ?? [])
        .slice(0, 8)
        .map((x) => `${x.key}:${x.parts.map((p) => p.n).join(',')}`)
        .join(' '),
    ),
  };
}
const ALL_FREE = () => true,
  NONE_FREE = () => false;
scenes['model/strikeKey 鍵と速さ'] = () => {
  const P = pianoOf('grand'),
    out: Record<string, unknown> = {};
  for (const [key, v] of [
    [24, 2.5],
    [60, 0.8],
    [60, 6],
    [105, 2.5],
  ] as const)
    out[`鍵${key} v${v}`] = strikeText(strikeKey(P, { key, v, soft: false, free: NONE_FREE, view: true }, FS));
  return out;
};
scenes['model/strikeKey ダンパーとソフトペダル'] = () => {
  const P = pianoOf('grand'),
    out: Record<string, unknown> = {};
  out.全部上げて共鳴 = strikeText(strikeKey(P, { key: 48, v: 2.5, soft: false, free: ALL_FREE, view: true }, FS));
  out.ソフト = strikeText(strikeKey(P, { key: 60, v: 2.5, soft: true, free: NONE_FREE, view: true }, FS));
  return out;
};
scenes['model/strikeKey known の衝突を使う'] = () => {
  const P = pianoOf('grand', false),
    sp = { key: 55, v: 3, soft: false, free: NONE_FREE },
    a = strikeKey(P, sp, FS),
    b = strikeKey(P, sp, FS, a.contact);
  return {
    同じ衝突: b.contact === a.contact,
    同じモード数: b.msg.N === a.msg.N,
    fr差: Math.max(...Array.from(b.msg.fr, (x, i) => Math.abs(x - a.msg.fr[i]))),
  };
};

/* ---------- 響板の表と、音を出すスレッドへ渡す値 ---------- */
scenes['board-data/splineWeights'] = () => splineWeights([0, 2, 5, 9], 0, 9);
scenes['board-data/parseBoard'] = () =>
  Object.fromEntries(
    (['concert', 'grand'] as const).map((type) => {
      const { d } = soundOf(type, FS),
        wave = (w: typeof d.h0) => [`fs ${w.fs} len ${w.len}`, ...[0, 39, 87].map((k) => dg(w.rows[k] ?? []))];
      return [
        type,
        {
          n: d.n,
          f: dg(d.f),
          eta: dg(d.eta),
          rad: d.rad.map(dg),
          pb: [0, 39, 87].map((k) => dg(d.pb[k])),
          pe: [0, 39, 87].map((k) => dg(d.pe[k])),
          pu: dg(d.pu),
          rest: [d.rest.n, d.rest.len, dg(d.rest.mix), dg(d.rest.fir)],
          h0: wave(d.h0),
          h1: wave(d.h1),
          h2: dg(d.h2.rows[0]),
          打った直後: [d.tb, d.a, d.t0, ...d.lp],
          bal: [d.bal.k, d.bal.f, ...d.bal.t],
        },
      ];
    }),
  );
scenes['board/応答'] = () =>
  Object.fromEntries(
    (['concert', 'grand'] as const).map((type) => {
      const B = soundOf(type, FS),
        o = [0, 0, 0, 0];
      return [
        type,
        {
          len: B.len,
          フィルタ: [B.filters.dec, B.filters.half, dg(B.filters.up), dg(B.filters.down)],
          極: [dg(B.lr), dg(B.li), dg(B.share)],
          exact: [5, 39, 75].map((k) =>
            [100, 440, 1500, 5000].map((f) => {
              B.exact(k, 2 * Math.PI * f, 2, o);
              return row(`鍵${k + KEY_LO} ${f} Hz`, ...o);
            }),
          ),
          early: B.early(39).map((h) => [dg(h.re), dg(h.im)]),
          thump: [dg(B.thump().re), dg(B.thump().im)],
          補正: [5, 39, 75].map((k) => B.corAt(k, 2 * Math.PI * 1000)),
        },
      ];
    }),
  );
scenes['low と resonance/渡す値'] = () =>
  Object.fromEntries(
    (['concert', 'grand'] as const).map((type) => {
      const { low: q, ring } = rigOf(type, FS).engine;
      return [
        type,
        {
          低い側: [q.dec, q.steps, q.n, q.M],
          w: dg(q.w),
          s: dg(q.s),
          回転: [dg(q.cr), dg(q.ci), dg(q.dr), dg(q.di), dg(q.kick)],
          gN: dg(q.gN),
          cs: dg(q.cs),
          負荷: [dg(q.load0), dg(q.load[0]), dg(q.load[39])],
          共鳴: [ring.n, dg(ring.key), dg(ring.w), dg(ring.s), dg(ring.sd), dg(ring.ur), dg(ring.ui)],
        },
      ];
    }),
  );
scenes['attack/Hit'] = () => {
  const r = rigOf('grand', FS),
    out: Record<string, unknown> = {};
  for (const [name, b] of [
    ['鍵24', blow(24, 2.5)],
    ['鍵60', blow(60, 2.5)],
    ['鍵60 ペダル', blow(60, 2.5, 'all')],
    ['鍵100 鍵盤の音なし', blow(100, 2.5, [], { thump: 0 })],
  ] as const) {
    const { hit: h } = r.strike(b);
    out[name] = {
      打った直後: [dg(h.wl), dg(h.wr)],
      弦: [dg(h.w), dg(h.s), dg(h.ar), dg(h.ai), dg(h.ur), dg(h.ui), dg(h.own), dg(h.sd)],
      響板: [dg(h.qr), dg(h.qi)],
      低い側: [dg(h.low.ix), dg(h.low.x), dg(h.low.e), dg(h.low.sub), dg(h.low.si), dg(h.low.sx)],
      共鳴: [dg(h.ring.ix), dg(h.ring.a)],
    };
  }
  return out;
};
scenes['send/sendSpec'] = () =>
  (['concert', 'grand'] as const).map((type) => {
    const s = sendSpec(soundOf(type, FS).d.send, 48000);
    return [s.hi, dg(s.h)];
  });

/* ---------- file ---------- */
const smfOf = (ev: Smf['ev'], starts: number[]): Smf => ({
  ev,
  bpm: 96,
  tempo: [
    [0, 1],
    [8, 0.8],
  ],
  starts,
  end: starts[starts.length - 1] + 4,
  chans: [0, 1],
  names: [],
  sig: [],
});
const part = (id: string, tr: number, ch: number, notes: FilePart['notes'], mean: number): FilePart => ({
  id,
  tr,
  ch,
  name: id,
  drum: false,
  notes,
  lo: Math.min(...notes.map((x) => x.n)),
  hi: Math.max(...notes.map((x) => x.n)),
  mean,
});
scenes['file/fileSong'] = () => {
  const p1 = part(
      '0:0',
      0,
      0,
      [
        { t: 0, d: 1, n: 72, v: 90 },
        { t: 1, d: 1, n: 64, v: 70 },
        { t: 1, d: 2, n: 50, v: 60 },
        { t: 4, d: 1, n: 10, v: 100 },
        { t: 5, d: 1, n: 120, v: 40 },
      ],
      63,
    ),
    p2 = part(
      '1:1',
      1,
      1,
      [
        { t: 0, d: 4, n: 40, v: 80 },
        { t: 2, d: 2, n: 59, v: 80 },
      ],
      49,
    );
  const ev: Smf['ev'] = [
    { b: 0, tr: 0, ch: 0, k: CC, a: 64, v: 127 },
    { b: 0.5, tr: 0, ch: 0, k: CC, a: 64, v: 100 },
    { b: 2, tr: 0, ch: 0, k: CC, a: 64, v: 0 },
    { b: 3, tr: 0, ch: 0, k: CC, a: 64, v: 0 },
    { b: 4, tr: 1, ch: 1, k: CC, a: 64, v: 127 },
    { b: 5, tr: 0, ch: 0, k: CC, a: 7, v: 127 },
    { b: 6, tr: 0, ch: 0, k: CC, a: 64, v: 64 },
    { b: 0, tr: 0, ch: 0, k: ON, a: 72, v: 90 },
    { b: 1, tr: 0, ch: 0, k: OFF, a: 72, v: 0 },
  ];
  const starts = [0, 4, 8, 11],
    smf = smfOf(ev, starts);
  const strip = (r: ReturnType<typeof fileSong>) => ({
    piece: { ...r.piece, load: undefined },
    data: { ...r.data, notes: r.data.notes.map((x) => row(x.t, x.d, x.n, x.h, x.v ?? '-')) },
  });
  return {
    LO,
    HI,
    二パート: strip(fileSong(smf, [p1, p2], 0, '二つ.mid')),
    一パート移す: strip(fileSong(smf, [p1], -12, 'one.mid')),
    ペダルなし: strip(fileSong(smfOf([], [0]), [p2], 12, 'p.mid')),
    パートなし: strip(fileSong(smf, [], 0, 'empty.mid')),
  };
};

/* ---------- score ---------- */
const NOTES: ScoreNote[] = [
  { t: 0, d: 1, n: 72, h: 0, v: 80 },
  { t: 0, d: 4, n: 48, h: 1, v: 70 },
  { t: 0, d: 1, n: 64, h: 0, v: 60 },
  { t: 1, d: 1, n: 74, h: 0, v: 90 },
  { t: 2, d: 2, n: 76, h: 0, v: 100 },
  { t: 2, d: 2, n: 43, h: 1, v: 75 },
  { t: 4, d: 1, n: 60, h: 0, v: 50 },
  { t: 4, d: 4, n: 43, h: 1, v: 65 },
  { t: 5.25, d: 0.75, n: 67, h: 0, v: 85 },
  { t: 8, d: 2, n: 41, h: 1, v: 70 },
  { t: 8, d: 2, n: 65, h: 0, v: 70 },
  { t: 8.5, d: 1, n: 77, h: 0, v: 110 },
];
const NO_VEL: ScoreNote[] = NOTES.map(({ v: _v, ...x }) => x);
const PIECE: Piece = {
  v: 't',
  name: 't',
  by: '',
  bpm: 100,
  tempo: '',
  bar: 4,
  pickup: 0,
  lv: 0.9,
  tempoMap: [],
  load: async () => ({ notes: [], tempo: [] }),
};
scenes['score/voicing と dynamics'] = () => ({
  voicing: voicing(NOTES),
  単独の音: voicing([{ t: 0, d: 1, n: 60, h: 0 }]),
  空: voicing([]),
  dynamics: dynamics(NOTES),
  ベロシティなし: dynamics(NO_VEL),
  一つでもゼロ: dynamics([...NOTES, { t: 9, d: 1, n: 60, h: 0, v: 0 }]),
});
scenes['score/pedalPoints'] = () => ({
  既定: pedalPoints(NOTES),
  間隔小: pedalPoints(NOTES, 0.2),
  間隔大: pedalPoints(NOTES, 6),
  空: pedalPoints([]),
  同じ低音: pedalPoints([
    { t: 0, d: 4, n: 36, h: 1 },
    { t: 1, d: 1, n: 48, h: 1 },
    { t: 2, d: 1, n: 60, h: 0 },
  ]),
});
scenes['score/pieceOf と tempoOf'] = () => ({
  知らない曲は先頭: pieceOf('zzz').v === pieceOf('').v,
  先頭と同じ: pieceOf(pieceOf('zzz').v).v === pieceOf('zzz').v,
  tempoOf: [
    tempoOf(
      {
        ...PIECE,
        tempoMap: [
          [0, 1],
          [4, 0.5],
        ],
      },
      { notes: [], tempo: [] },
    ),
    tempoOf({ ...PIECE, tempoMap: [[0, 1]] }, { notes: [], tempo: [[2, 0.9]] }),
  ],
});
scenes['score/playEvents'] = () => {
  const mk = (pedal: 'auto' | 'on' | 'off', rec?: readonly (readonly [number, number])[], notes = NOTES) =>
    playEvents(PIECE, notes, 2.5, pedal, rec).map((e) =>
      e.type === 'on'
        ? `${r9(e.b)} on ${e.key} ${r9(e.v)} ${r9(e.jit)} #${e.i}`
        : e.type === 'off'
          ? `${r9(e.b)} off ${e.key}`
          : `${r9(e.b)} pedal ${e.on}`,
    );
  return {
    自動: mk('auto'),
    常に踏む: strTol(mk('on').join('; ')),
    踏まない: strTol(mk('off').join('; ')),
    記録あり: mk('auto', [
      [0, 1],
      [3, 0],
      [6, 1],
    ]).filter((e) => e.includes('pedal')),
    記録で踏みっぱなし: mk('auto', [[1, 1]]).filter((e) => e.includes('pedal')),
    ベロシティなし: strTol(mk('off', undefined, NO_VEL).join('; ')),
    速さの範囲: playEvents({ ...PIECE, lv: 1.5 }, NOTES, 4, 'off')
      .filter((e) => e.type === 'on')
      .map((e) => (e.type === 'on' ? e.v : 0)),
    下限: playEvents({ ...PIECE, lv: 0.25 }, NOTES, 1, 'off')
      .filter((e) => e.type === 'on')
      .map((e) => (e.type === 'on' ? e.v : 0)),
  };
};
scenes['score/eventsFrom'] = () => {
  const ev = playEvents(PIECE, NOTES, 2.5, 'auto'),
    text = (r: ReturnType<typeof eventsFrom>) => ({
      pedal: r.pedal,
      ev: r.ev.map((e) =>
        e.type === 'on'
          ? `${r9(e.b)} on ${e.key} ${r9(e.v)} ${r9(e.jit)}`
          : e.type === 'off'
            ? `${r9(e.b)} off ${e.key}`
            : `${r9(e.b)} pedal ${e.on}`,
      ),
    });
  /* 同じ鍵を重ねて押している列 */
  const dup = playEvents(
    PIECE,
    [
      { t: 0, d: 6, n: 60, h: 0 },
      { t: 1, d: 6, n: 60, h: 0 },
      { t: 9, d: 1, n: 62, h: 0 },
    ],
    2.5,
    'off',
  );
  return {
    頭から: strTol(text(eventsFrom(ev, 0)).ev.join('; ')),
    途中から: text(eventsFrom(ev, 6.5)),
    長い音の途中: text(eventsFrom(ev, 8.2)),
    重ねた鍵: text(eventsFrom(dup, 3)),
    終わりより後: text(eventsFrom(ev, 100)),
  };
};

/* ---------- keys ---------- */
scenes['keys/輪の大きさと時間'] = () => ({
  ripRadius: [0.3, 0.8, 1.5, 2.5, 4, 6, 7].map(ripRadius),
  ripTime: [0.3, 0.8, 1.5, 2.5, 4, 6, 7].map(ripTime),
});
scenes['keys/鍵の位置'] = () => ({
  FIG: { FIG_W, FIG_H, FIG_KY },
  keyRect: [21, 22, 23, 60, 61, 107, 108].map((k) => keyRect(k)),
  keyMid: [21, 22, 60, 61, 108].map(keyMid),
  keyAtX: [-5, 6, 7, 10, 40, 100, 500, 650.5, 900, 993.9, 994, 995, 1000].map(keyAtX),
  全鍵の往復: Array.from({ length: KEYS }, (_, i) => (keyAtX(keyMid(KEY_LO + i)) === KEY_LO + i ? 1 : 0)).join(''),
});
/** 表示用の弦: 2 つの部分音を持つ */
const view = {
  key: 60,
  L: 0.6,
  x0: 0.07,
  parts: [
    { n: 1, ar: [1e-3, 2e-4], ai: [0, 1e-4], lr: [1640, 1655], li: [1.2, 2.5], own: [60, 62] },
    { n: 2, ar: [4e-4], ai: [2e-4], lr: [3290], li: [2.8], own: [60] },
    { n: 30, ar: [1e-4], ai: [0], lr: [49000], li: [9], own: [60] },
  ],
};
scenes['keys/弦の成分'] = () => {
  const fade = (own: number) => (own === 62 ? 0.5 : 1);
  return {
    coef: [0, 0.01, 0.3].map((to) => coefOf(view, to, 0.1, fade)),
    coefに足す: coefOf(view, 0.01, 0, () => 1, new Float64Array(24).fill(1e-3)),
    env: [0, 0.1, 1, 5].map((td) => envOf(view, td, fade)),
    vel: [0, 0.1, 1, 5].map((td) => velOf(view, td, fade)),
    止まった: envOf(view, 1, () => 0),
    空: envOf({ ...view, parts: [] }, 0, () => 1),
  };
};
scenes['keys/damperFade'] = () =>
  [-1, 0, 0.5, 1, 3].map((t) => damperFade({ damp: 1, sd: 4 }, t)).concat(damperFade({ damp: Infinity, sd: 4 }, 100));
scenes['keys/DamperLog'] = () => {
  const l = new DamperLog(3);
  const log: unknown[] = [l.downTime(0, 0, 10)];
  l.set(0, false, 1);
  l.set(0, false, 1.5);
  l.set(0, true, 3);
  l.set(0, true, 3.5);
  l.set(0, false, 5);
  l.set(0, true, 8);
  log.push([
    l.downTime(0, 0, 10),
    l.downTime(0, 2, 4),
    l.downTime(0, 6, 7.5),
    l.downTime(0, 8, 100),
    l.downTime(1, 0, 10),
    l.downTime(0, 4, 4),
  ]);
  /* 古い区間は 64 を超えると捨てる */
  const m = new DamperLog(1);
  for (let i = 0; i < 100; i++) {
    m.set(0, false, i * 2);
    m.set(0, true, i * 2 + 1);
  }
  log.push([m.downTime(0, 0, 400), m.downTime(0, 150, 200)]);
  return log;
};
scenes['keys/Gliss'] = () => {
  const ev: string[] = [],
    g = new Gliss((k, down) => ev.push(`${down ? '押す' : '離す'}${k}`));
  const step = (name: string, f: () => void) => {
    f();
    ev.push(`-- ${name} (size ${g.size})`);
  };
  step('a が 60', () => g.move(1, 60));
  step('a が 60 のまま', () => g.move(1, 60));
  step('a が 62', () => g.move(1, 62));
  step('b が 62（重ねる）', () => g.move(2, 62));
  step('a が 64', () => g.move(1, 64));
  step('b が外', () => g.move(2, null));
  step('b が 64', () => g.move(2, 64));
  step('a を離す', () => g.up(1));
  step('知らないポインタ', () => g.up(9));
  step('b を離す', () => g.up(2));
  return { ev, has: [g.has(1), g.has(2)] };
};

/* ---------- kbview ---------- */
scenes['kbview/levelOf'] = () => [-1, 0, 0.04, 0.05, 0.1, 0.5, 1, 2, 5, 20, 100].map(levelOf);
scenes['kbview/pedalSpans'] = () => ({
  普通: pedalSpans(
    [
      { b: 1, on: true },
      { b: 3, on: false },
      { b: 5, on: true },
      { b: 6, on: false },
    ],
    10,
  ),
  最後まで踏む: pedalSpans(
    [
      { b: 1, on: true },
      { b: 2, on: true },
    ],
    10,
  ),
  離すだけ: pedalSpans([{ b: 1, on: false }], 10),
  空: pedalSpans([], 10),
});
scenes['kbview/rollWindow'] = () => {
  const notes: RollNote[] = Array.from({ length: 40 }, (_, i) => ({
      n: 40 + ((i * 7) % 40),
      t: i * 0.5,
      d: 0.5 + (i % 4) * 0.75,
    })),
    maxD = 3.5,
    starts = Array.from({ length: 6 }, (_, i) => i * 4),
    ped: [number, number][] = [
      [1, 3.5],
      [6, 9],
      [30, 40],
    ],
    sec = (b: number) => b * 0.5;
  const at = (beat: number, span?: number) => {
    const r = rollWindow(notes, starts, maxD, ped, beat, (b) => sec(b - beat), span);
    return { notes: r.notes.map((x) => `${x.key}:${r9(x.t0)}-${r9(x.t1)}`), ped: r.ped, bars: r.bars };
  };
  return { ROLL_S, 頭: at(0), 途中: at(7.2), 終わり: at(19.5), 先を短く: at(7.2, 1), 範囲外: at(100) };
};

/* ---------- strgraph ---------- */
scenes['strgraph/目盛り'] = () => ({
  logTicks: [
    [0.05, 2.3],
    [0.8, 1.2],
    [1, 10],
    [0.001, 1000],
    [30, 31],
  ].map(([a, b]) => logTicks(a, b)),
  linTicks: [
    [0, 1],
    [0, 1000],
    [-30, 30],
    [100, 2000],
    [0.4, 0.9],
    [-5, 5],
  ].map(([a, b]) => linTicks(a, b)),
});

export default scenes;
