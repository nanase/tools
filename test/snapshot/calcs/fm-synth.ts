/**
 * fm-synth の計算の固定。synth（アルゴリズム表・波形・エンベロープ・強さ・Voice の音の計算・表示用の波形と音の時間変化）・
 * presets（音色の例の値）・diagram（結線図の SVG と読み上げの文）。
 * audio・worklet（音を出す部分）・file・score・scores（曲の解析とデータ）と、DOM の client・tone・view・play・midi・params は対象外
 */
import {
  ALGS,
  ENV0,
  type Env,
  envAt,
  FB,
  FB_LABEL,
  isCarrier,
  normGain,
  noteOf,
  type Patch,
  PTS,
  VEL_SENS,
  Voice,
  velGain,
  WAVES,
  waveAt,
  waveIndex,
  waveOf,
} from '../../../src/lib/acoustics/fm/synth';
import { algH, algSvg, algText, BOX_H, DW, fbW, fillOf, modW } from '../../../src/tools/fm-synth/diagram';
import { INIT, PRESETS, type Preset } from '../../../src/tools/fm-synth/presets';
import { roundNums, type Scenes, str } from '../support';

/** 音色の例から音の計算に渡す値へ（キャリアは出力レベル dB を振幅へ、モジュレータは変調指数のまま） */
function patchOf(p: Preset, norm = true): Patch {
  const car = ALGS[p.alg].c;
  return {
    alg: p.alg,
    fb: p.fb,
    w: p.ops.map((o) => o.w),
    r: p.ops.map((o) => o.r),
    a: p.ops.map((o, k) => (car.includes(k) ? 10 ** (o.l / 20) : o.i)),
    norm,
    dt: p.ops.map((o) => o.dt),
    env: p.ops.map((o) => ({ ar: o.ar, dr: o.dr, sl: o.sl, rr: o.rr })),
  };
}
/** 全オペレータが正弦波の素の音色 */
const plain = (alg: number, fb: number, extra: Partial<Patch> = {}): Patch => ({
  alg,
  fb,
  w: [0, 0, 0, 0],
  r: [1, 2, 3, 0.5],
  a: [1.5, 1, 0.8, 0.7],
  norm: false,
  ...extra,
});
const notes = ['×1 · I 1.5', '×2 · −3 dB', '×3.141 · I 0.25 · 長い値の例', '×0.5'];
const amps = [1.5, 0.7, 0, 1.2];

const scenes: Scenes = {
  'synth/アルゴリズムと帰還の表': () => ({
    algs: ALGS,
    fb: [...FB],
    label: [...FB_LABEL],
    carriers: ALGS.map((_, a) => [0, 1, 2, 3].filter((k) => isCarrier(a, k))),
    waves: WAVES,
    velSens: VEL_SENS,
    env0: ENV0,
    pts: PTS,
  }),
  'synth/waveIndex': () => ['sin', 'tri', 'saw', 'sq', 'half', 'abs', 'qtr', 'nope', ''].map((w) => waveIndex(w)),
  'synth/waveAt 全波形': () =>
    [0, 1, 2, 3, 4, 5, 6, 7, -1].map((w) => ({
      w,
      v: [-7, -1.5, -0.1, 0, 0.3, Math.PI / 2, 2, Math.PI, 4, 5.5, 2 * Math.PI, 13].map((x) => waveAt(w, x)),
    })),
  'synth/velGain': () => [-0.5, 0, 0.25, 0.5, 0.75, 1, 1.5].map((v) => velGain(v)),
  'synth/envAt': () => {
    const es: Env[] = [
      ENV0,
      { ar: 0.01, dr: 0.3, sl: 0.4, rr: 0.2 },
      { ar: 0, dr: 0.5, sl: 0, rr: 0.1 },
      { ar: 0.05, dr: 0, sl: 1, rr: 0 },
    ];
    const ts = [0, 0.001, 0.01, 0.05, 0.2, 0.5, 1, 3];
    return es.map((e) => ({
      attackHold: ts.map((t) => envAt(e, t)),
      hold: ts.map((t) => envAt(e, t, 0.1)),
      holdAtZero: ts.map((t) => envAt(e, t, 0)),
    }));
  },
  'synth/normGain': () => [
    normGain(plain(4, 0, { norm: true, a: [1, 0.3, 1, 0.4] })),
    normGain(plain(7, 0, { norm: true, a: [1, 1, 1, 1] })),
    normGain(plain(7, 0, { norm: true, a: [0.1, 0.1, 0.1, 0.1] })),
    normGain(plain(7, 0, { norm: false, a: [1, 1, 1, 1] })),
    normGain(plain(5, 0, { norm: true, a: [9, -1, -1, -0.5] })),
  ],

  'synth/Voice 全アルゴリズム 帰還あり': () =>
    ALGS.map((_, alg) => {
      const v = new Voice(),
        out = new Float64Array(300);
      v.set(plain(alg, alg));
      v.render(out, out.length, 0.02);
      return { alg, out };
    }),
  'synth/Voice 全波形': () =>
    [0, 1, 2, 3, 4, 5, 6].map((w) => {
      const v = new Voice(),
        out = new Float64Array(200);
      v.set(plain(7, 0, { w: [w, w, w, w], a: [1, 0.5, 0.4, 0.3] }));
      v.render(out, out.length, 0.013);
      return { w, out };
    }),
  'synth/Voice 続けて 2 回': () => {
    const v = new Voice(),
      a = new Float64Array(100),
      b = new Float64Array(100);
    v.set(plain(0, 4));
    v.render(a, 100, 0.03);
    v.render(b, 100, 0.03);
    v.reset();
    const c = new Float64Array(100);
    v.render(c, 100, 0.03);
    return { a, b, c };
  },
  'synth/Voice 滑らかな変化とデチューンと強さ': () => {
    const out: Record<string, Float64Array> = {};
    const p = plain(4, 2, { dt: [0, 3, -2, 5] });
    for (const [name, glide, ts, vel] of [
      ['すぐ', 1, 0, 1],
      ['滑らか', 0.05, 0, 1],
      ['デチューン', 1, 1 / 8000, 1],
      ['弱い強さ', 1, 0, 0.3],
      ['範囲外の強さ', 1, 0, 9],
    ] as const) {
      const v = new Voice(),
        o = new Float64Array(250);
      v.setVel(vel);
      v.set(p);
      v.render(o, o.length, 0.03, glide, ts);
      out[name] = o;
    }
    return out;
  },
  'synth/Voice 音色を替える': () => {
    const v = new Voice(),
      a = new Float64Array(120),
      b = new Float64Array(120);
    v.set(plain(1, 0));
    v.render(a, 120, 0.04, 0.1);
    v.set(plain(6, 3, { a: [0.2, 0.5, 0.9, 0.4] }));
    v.render(b, 120, 0.04, 0.1);
    return { a, b };
  },
  'synth/Voice 音色なし': () => {
    const v = new Voice(),
      out = new Float64Array(8).fill(5);
    v.render(out, 5, 0.1);
    return { out: Array.from(out), done: v.done, released: v.released, level: v.level(0) };
  },
  'synth/Voice エンベロープ 鳴らして離す': () => {
    const sr = 4000,
      p = patchOf(PRESETS[4]),
      v = new Voice();
    v.set(p);
    v.start(sr, 0.8);
    const seq: unknown[] = [];
    for (let i = 0; i < 6; i++) {
      const out = new Float64Array(200);
      v.render(out, 200, 220 / sr, 1, 1 / sr);
      seq.push({ i, out, lv: [0, 1, 2, 3].map((k) => v.level(k)), done: v.done });
    }
    v.release();
    for (let i = 0; i < 12; i++) {
      const out = new Float64Array(200);
      v.render(out, 200, 220 / sr, 1, 1 / sr);
      seq.push({
        i: 6 + i,
        rms: Math.hypot(...out) / Math.sqrt(200),
        lv: [0, 1, 2, 3].map((k) => v.level(k)),
        done: v.done,
        released: v.released,
      });
    }
    return seq;
  },
  'synth/Voice サステインなしが減衰して done': () => {
    const sr = 2000,
      v = new Voice();
    v.set(patchOf(PRESETS[1]));
    v.start(sr);
    const dones: boolean[] = [];
    const out = new Float64Array(500);
    for (let i = 0; i < 12; i++) {
      v.render(out, out.length, 0.1, 1, 1 / sr);
      dones.push(v.done);
    }
    return { dones, tail: out };
  },
  'synth/Voice アタック 0 の始まり': () => {
    const v = new Voice(),
      out = new Float64Array(64);
    v.set(plain(7, 0, { env: [0, 1, 2, 3].map(() => ({ ar: 0, dr: 0.2, sl: 0.5, rr: 0.1 })) }));
    v.start(1000);
    const lv0 = [0, 1, 2, 3].map((k) => v.level(k));
    v.render(out, 64, 0.05, 1, 0.001);
    return { lv0, out, lv: [0, 1, 2, 3].map((k) => v.level(k)) };
  },

  'synth/waveOf 音色の例': () =>
    Object.fromEntries(PRESETS.map((p) => [p.v, [waveOf(patchOf(p), 2), waveOf(patchOf(p, false), 1, 0.4, 440)]])),
  'synth/waveOf 周期の数': () => [0, 1, 3].map((n) => waveOf(plain(0, 0), n).length),
  'synth/noteOf 音色の例': () =>
    Object.fromEntries(PRESETS.map((p) => [p.v, noteOf(patchOf(p), 220, 4000, 1200, 0.8, 0.15)])),
  'synth/noteOf 離す時刻の境目': () =>
    [0, 0.0005, 0.1, 0.3, 5, -1].map((h) => ({ h, out: noteOf(patchOf(PRESETS[2]), 110, 2000, 400, 1, h) })),
  'synth/noteOf 長さ 0': () => noteOf(plain(0, 0), 100, 1000, 0, 1, 0),

  'presets/音色の例': () => ({
    init: INIT,
    list: PRESETS.map(
      (p) =>
        `${p.v} ${p.name} gm${p.gm ?? '-'} alg${p.alg} fb${p.fb} ${p.ops.map((o) => `[w${o.w} r${o.r} i${o.i} l${o.l} dt${o.dt} a${o.ar} d${o.dr} s${o.sl} r${o.rr}]`).join('')}`,
    ),
  }),

  'diagram/定数と線の太さ': () => ({
    DW,
    BOX_H,
    modW: [-1, 0, 0.1, 0.5, 1, 2, 5, 10, 100].map((i) => modW(i)),
    fbW: [0, 1, 4, 7].map((f) => fbW(f)),
    fill: [-0.5, 0, 0.3, 1, 2].map((a) => fillOf(a)),
    h: ALGS.map((_, a) => algH(a)),
  }),
  'diagram/algSvg 値なし': () =>
    Object.fromEntries(ALGS.flatMap((_, a) => [0, 7].map((fb) => [`alg${a} fb${fb}`, str(roundNums(algSvg(a, fb)))]))),
  'diagram/algSvg 値あり': () =>
    Object.fromEntries(
      ALGS.flatMap((_, a) => [0, 3, 7].map((fb) => [`alg${a} fb${fb}`, str(roundNums(algSvg(a, fb, notes, amps)))])),
    ),
  'diagram/algSvg 全文': () => ({
    plain: roundNums(algSvg(4, 0)),
    full: roundNums(algSvg(5, 3, notes, amps)),
  }),
  'diagram/algText': () => ALGS.map((_, a) => algText(a)),
};

export default scenes;
