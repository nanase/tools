/**
 * organ の計算の固定。tuning（調律法のずれと音名・周波数）・stops（ストップの表とスケール・管 1 本ごとの設定）・
 * pipes（管のモデル。短く鳴らした音圧・損失・弁の開閉）・tune・voice（周波数の測定と調律・倍音の解析）・tuned（調律の表の集計）・
 * tuner・model（表を当てはめた管と図の値・定位）・file（MIDI の鍵盤割り当て）・score（小節と曲の見出しの検査）。
 * 対象外は engine.ts の Engine（音を作るクラスなので定数の CHESTS だけ通す）・worklet.ts・worker.ts・audio.ts・
 * score.ts の曲のデータ・scores/・client・view・play・midi・valves・registration と keys・params（描画と状態）
 */

import { barStarts } from '../../../src/lib/music/bars';
import { cents } from '../../../src/lib/music/cents';
import type { FilePart } from '../../../src/lib/music/midi-file';
import { isBlack, noteName } from '../../../src/lib/music/note';
import type { Smf } from '../../../src/lib/music/smf';
import { CHESTS } from '../../../src/tools/organ/engine';
import { fileDefaults, fileSong } from '../../../src/tools/organ/file';
import {
  flueView,
  geoOf,
  type OrganSpec,
  panOf,
  pipeId,
  pipeMsg,
  reedView,
  type Tuned,
} from '../../../src/tools/organ/model';
import {
  AIR,
  ALPHA_VC,
  AMP_MAX,
  AMP_ONSET,
  CP,
  END_CORR,
  FluePipe,
  type FlueSpec,
  flueF1,
  HC,
  KC,
  MOUTH,
  ONSET_Q,
  R_MIC,
  ReedPipe,
  type ReedSpec,
  radMag,
  resF1,
  tanhP,
  WALL,
} from '../../../src/tools/organ/pipes';
import { barOf, type Div, PIECES, pieceOf, TempoMap } from '../../../src/tools/organ/score';
import {
  DIVS,
  dataResRatio,
  divOf,
  f8,
  OPT0,
  type PipeDef,
  type PipeOpt,
  pipesOf,
  REED,
  type ReedStop,
  resLength,
  STOPS,
  type Stop,
  shownStop,
  stopName,
  stopOf,
  THETA_MIN,
  topfer,
  VIEW0,
  WIND0,
} from '../../../src/tools/organ/stops';
import {
  BLOCK,
  FR_MAX,
  FR_MIN,
  measSec,
  measureF0,
  sound,
  tuneFlue,
  tuneReed,
  tuneSec,
} from '../../../src/tools/organ/tune';
import { TUNED } from '../../../src/tools/organ/tuned';
import { tuneStop } from '../../../src/tools/organ/tuner';
import { deviations, pitchHz, TEMPERAMENTS, temperamentOf } from '../../../src/tools/organ/tuning';
import { analyze, applyRow, HARM, measure, rowOf, type TunedRow, voice, windOf } from '../../../src/tools/organ/voice';
import { cleaned } from '../calc-util';
import type { Scenes } from '../support';

const FS = 48000;
const FS_LO = 24000;
const SPEC0: OrganSpec = { temp: 'equal', a4: 440, voicing: {} };

/** 管 1 本の定義を取る */
const def = (id: string, midi: number, o: PipeOpt = OPT0, rank = 0): PipeDef => pipesOf(stopOf(id), midi, o)[rank];
/** 設定の数値と真偽を、キー順の数の列にする */
const nums = (s: object): number[] =>
  Object.values(s)
    .filter((v) => typeof v === 'number' || typeof v === 'boolean')
    .map((v) => Number(v));
const pipeOf = (d: PipeDef, fs = FS): FluePipe | ReedPipe =>
  d.kind === 'flue' ? new FluePipe(d.spec, fs) : new ReedPipe(d.spec, fs);
/** 管の設定から fit（往復の損失）を外して返す */
const noFit = <S extends object>(s: S): Omit<S, 'fit'> => {
  const { fit: _fit, ...r } = s as S & { fit?: unknown };
  return r;
};
/** 調律した管を鍵ごとに要約する */
const lineOf = (rows: Tuned[][]): number[] =>
  rows.flatMap((r) => [
    r.length,
    ...r.flatMap((t) => [t.f, t.fMeas, 'l' in t.spec ? t.spec.l : t.spec.L, t.rise, t.rms]),
  ]);

/* 全部の場面で同じ表を当てはめるので、1 度だけ作って読むだけにする */
const tunedCache = new Map<string, Tuned[][]>();
const tunedOf = (id: string): Tuned[][] => {
  let r = tunedCache.get(id);
  if (!r) {
    r = tuneStop(id, SPEC0, FS, TUNED);
    tunedCache.set(id, r);
  }
  return r;
};

const scenes: Scenes = {};

/* tuning */
scenes['tuning/TEMPERAMENTS'] = () => ({
  表: TEMPERAMENTS.map((t) => ({ v: t.v, name: t.name, narrow: t.narrow })),
  未知の名前: temperamentOf('nothing').v,
  各調律: Object.fromEntries(TEMPERAMENTS.map((t) => [t.v, temperamentOf(t.v).name])),
});
scenes['tuning/deviations'] = () => Object.fromEntries(TEMPERAMENTS.map((t) => [t.v, deviations(t)]));
scenes['tuning/noteName・isBlack'] = () => ({
  名前: [-13, -1, 0, 11, 12, 21, 60, 61, 69, 96, 127].map((n) => noteName(n)),
  黒鍵: Array.from({ length: 12 }, (_, n) => (isBlack(n) ? 1 : 0)).join(''),
  黒鍵の負数: [-1, -2, -12, 13].map((n) => isBlack(n)),
});
scenes['tuning/pitchHz'] = () =>
  Object.fromEntries(
    TEMPERAMENTS.map((t) => {
      const dev = deviations(t);
      return [
        t.v,
        {
          a440: Array.from({ length: 61 }, (_, i) => pitchHz(36 + i, 440, dev)),
          a415: [36, 48, 60, 69, 72, 96].map((m) => pitchHz(m, 415, dev)),
        },
      ];
    }),
  );

/* stops */
scenes['stops/定数と小関数'] = () => ({
  DIVS,
  divOf: (['I', 'II', 'P'] as const).map((v) => divOf(v).name),
  WIND0,
  THETA_MIN,
  REED,
  f8: [0, 36, 60, 69, 96, 127].map(f8),
  VIEW0,
  topfer: [30, 65.406, 130.81, 261.63, 523.25, 1046.5, 2093].map((f) => topfer(f)),
  topferの偏差: [-2, -1, 0, 2, 6].map((d) => topfer(130.81, d)),
});
scenes['stops/stopOf・stopName・shownStop'] = () => ({
  stopOf: ['p8', 'tr8', 'mix', 'sb16', 'nothing', ''].map((id) => stopOf(id).id),
  stopName: ['p8', 'tr8', 'nothing'].map(stopName),
  shown: [
    shownStop('I', 'p4', new Set(['p8', 'p4'])),
    shownStop('I', 'p8', new Set(['g8', 'p2', 'p4'])),
    shownStop('I', 'p8', new Set(['g8', 'sb16'])),
    shownStop('II', 'g8', new Set()),
    shownStop('P', 'sb16', new Set(['sb16', 'p8'])),
    shownStop('P', 'p8', new Set(['sb16', 'pb16'])),
  ],
});
scenes['stops/STOPS の表'] = () => {
  const row = (s: Stop): string => {
    const head = `${s.name} ${s.div} ${s.kind} 注${s.note.length}`;
    if (s.kind === 'reed')
      return `${head} ${s.bore} ratio${s.ratio} n0 ${s.n0} wK${s.wK} top${s.top} side${s.side} d1[${s.d1}] d0[${s.d0}] L[${s.L}] e[${s.e}]`;
    const fl = [s.alpha, s.beta, s.gamma, s.y0, s.noise, s.theta, s.scale].join(' ');
    return `${head} ${s.stopped ? '閉' : '開'} ${fl} from${s.from ?? '-'} 列閉[${s.stoppedRanks ?? ''}] 倍[${s.harmonic ?? ''}]`;
  };
  return {
    数: STOPS.length,
    一意: new Set(STOPS.map((s) => s.id)).size,
    表: Object.fromEntries(STOPS.map((s) => [s.id, row(s)])),
    列の比: Object.fromEntries(
      STOPS.filter((s) => s.kind === 'flue').map((s) => [
        s.id,
        [36, 47, 48, 59, 60, 71, 72, 96].flatMap((m) => s.ranks(m)),
      ]),
    ),
    ずれ: Object.fromEntries(
      STOPS.filter((s) => s.kind === 'flue' && s.cents).map((s) => [
        s.id,
        [36, 48, 60, 72, 96].map((m) => (s.kind === 'flue' ? s.cents?.(m) : 0)),
      ]),
    ),
  };
};
scenes['stops/resLength・dataResRatio'] = () => ({
  円筒: [65.4, 130.8, 261.6, 523.2].map((f) => resLength('cyl', f, 0.02, 0.03)),
  円錐: [65.4, 130.8, 261.6, 523.2].map((f) => resLength('cone', f, 0.012, 0.06)),
  資料の比: Object.fromEntries(
    STOPS.filter((s): s is ReedStop => s.kind === 'reed').map((s) => [
      s.id,
      [36, 48, 60, 72].map((m) => dataResRatio(s, m)),
    ]),
  ),
});
scenes['stops/pipesOf 全ストップ'] = () =>
  Object.fromEntries(
    STOPS.map((s) => [
      s.id,
      [30, 36, 48, 60, 72, 96, 110].flatMap((m) => {
        const p = pipesOf(s, m, OPT0);
        return [p.length, ...p.flatMap((d) => [d.kind === 'flue' ? 0 : 1, d.f, ...nums(d.spec)])];
      }),
    ]),
  );
scenes['stops/pipesOf 設定の中身'] = () => ({
  フルー開管: def('p8', 60),
  フルー閉管: def('bd16', 48),
  ハーモニック: def('fh8', 72),
  コルネットの列: pipesOf(stopOf('cor'), 60, OPT0).map((d) => [d.f, ...nums(d.spec)]),
  ミクスチュア: pipesOf(stopOf('mix'), 60, OPT0).map((d) => [d.f, ...nums(d.spec)]),
  リード円錐: def('tr8', 60),
  リード円筒: def('kr8', 48),
  リードの上限の外: def('tr8', 100),
  コルネットの下限の外: pipesOf(stopOf('cor'), 59, OPT0).length,
});
scenes['stops/pipesOf 条件を変える'] = () => {
  const dev = deviations(temperamentOf('werck3'));
  const hz = (m: number) => 415 * 2 ** ((m - 69 + dev[m % 12] / 100) / 12);
  const out: Record<string, unknown> = {};
  for (const [name, o] of [
    ['ヴェルクマイスターと A4 415', { wind: WIND0, hz }],
    ['風圧 1200', { wind: 1200, hz: f8 }],
    ['風圧 300', { wind: 300, hz: f8 }],
    ['スケール +3', { wind: WIND0, hz: f8, scale: 3 }],
    ['カットアップ 0.5', { wind: WIND0, hz: f8, cut: 0.5 }],
    ['リードの整音', { wind: WIND0, hz: f8, reed: { frK: 1.05, Q: 60, pcK: 2, resK: 1.03 } }],
  ] as [string, PipeOpt][])
    out[name] = [
      [def('p8', 60, o).f, def('tr8', 60, o).f],
      nums(def('p8', 60, o).spec),
      nums(def('p8', 84, o).spec),
      nums(def('pb16', 40, o).spec),
      nums(def('tr8', 60, o).spec),
    ];
  return out;
};
scenes['stops/PipeOpt の既定'] = () => ({ wind: OPT0.wind, hz: [36, 69, 96].map((m) => OPT0.hz(m)) });

/* pipes */
scenes['pipes/定数'] = () => ({ AIR, R_MIC, END_CORR, WALL, CP, ALPHA_VC, MOUTH, AMP_MAX, AMP_ONSET, ONSET_Q, KC, HC });
scenes['pipes/radMag・tanhP'] = () => ({
  radMag: [0, 0.05, 0.2, 0.5, 1, 2, 3, 6].map(radMag),
  tanhP: [-8, -4.97, -3, -1, -0.1, 0, 0.1, 1, 3, 4.96, 4.97, 8].map(tanhP),
});
scenes['pipes/flueF1・resF1'] = () => ({
  flue: [
    ['p8', 36],
    ['p8', 60],
    ['bd16', 48],
    ['fh8', 72],
    ['wf4', 84],
  ].map(([id, m]) => flueF1(def(id as string, m as number).spec as FlueSpec)),
  reed: [
    ['tr8', 36],
    ['tr8', 60],
    ['kr8', 48],
    ['hb8', 48],
    ['ptr8', 40],
  ].map(([id, m]) => resF1(def(id as string, m as number).spec as ReedSpec)),
});
scenes['pipes/FluePipe の設計値'] = () =>
  Object.fromEntries(
    (
      [
        ['p8', 36],
        ['p8', 60],
        ['p8', 96],
        ['bd16', 36],
        ['bd16', 60],
        ['fh8', 72],
        ['mix', 60],
        ['sal8', 60],
      ] as [string, number][]
    ).map(([id, m]) => {
      const d = def(id, m),
        p = new FluePipe(d.spec as FlueSpec, FS);
      return [`${id}:${m}`, { info: p.info, fit: p.fit, 開閉: [p.open, p.foot] }];
    }),
  );
scenes['pipes/ReedPipe の設計値'] = () =>
  Object.fromEntries(
    (
      [
        ['tr8', 36],
        ['tr8', 60],
        ['kr8', 48],
        ['hb8', 60],
        ['ptr8', 40],
        ['hb8', 36],
      ] as [string, number][]
    ).map(([id, m]) => {
      const d = def(id, m),
        p = new ReedPipe(d.spec as ReedSpec, FS);
      return [
        `${id}:${m}`,
        {
          kind: d.kind,
          info: d.kind === 'reed' ? p.info : null,
          fit: p.fit,
          開閉: [p.open, p.foot, d.kind === 'reed' ? p.gap : null],
        },
      ];
    }),
  );
scenes['pipes/鳴らした音 フルー'] = () => {
  const out: Record<string, unknown> = {};
  for (const [id, m] of [
    ['p8', 60],
    ['bd16', 48],
    ['fh8', 72],
    ['wf4', 84],
  ] as [string, number][]) {
    const d = def(id, m),
      p = pipeOf(d),
      x = sound(p, FS, 0.3, 800, 0.2);
    out[`${id}:${m}`] = { x, 閉じた後: [p.open, p.foot] };
  }
  return out;
};
scenes['pipes/鳴らした音 リード'] = () => {
  const out: Record<string, unknown> = {};
  for (const [id, m] of [
    ['tr8', 60],
    ['kr8', 48],
    ['hb8', 60],
  ] as [string, number][]) {
    const d = def(id, m),
      p = pipeOf(d) as ReedPipe,
      x = sound(p, FS, 0.3, 800, 0.2);
    out[`${id}:${m}`] = { x, 閉じた後: [p.open, p.foot, p.gap] };
  }
  return out;
};
scenes['pipes/設定の追加の項目'] = () => {
  const s = def('p8', 60).spec as FlueSpec,
    r = def('tr8', 60).spec as ReedSpec,
    run = (p: FluePipe | ReedPipe) => sound(p, FS, 0.2, 800);
  return {
    onset1: run(new FluePipe({ ...s, onset: 1 }, FS)),
    ampMax: run(new FluePipe({ ...s, ampMax: 5 }, FS)),
    sign: run(new FluePipe({ ...s, sign: -1 }, FS)),
    厳密なtanh: run(new FluePipe({ ...s, fastTanh: false }, FS)),
    風が弱い: sound(new FluePipe(s, FS), FS, 0.2, 200),
    風が止まる: sound(new FluePipe(s, FS), FS, 0.2, 0),
    fitを付ける: run(new FluePipe({ ...s, fit: new FluePipe(s, FS).fit }, FS)),
    長さが違うfit: new FluePipe({ ...s, l: s.l * 0.9, fit: new FluePipe(s, FS).fit }, FS).fit,
    リードのKc: run(new ReedPipe({ ...r, Kc: 3, hc: 0.4 }, FS)),
    リードのfit: new ReedPipe({ ...r, fit: new ReedPipe(r, FS).fit }, FS).fit,
    低い標本化: [12000, 16000, 24000].map((fs) =>
      sound(new FluePipe(def('p8', 72).spec as FlueSpec, fs), fs, 0.1, 800),
    ),
  };
};
scenes['pipes/render は足す'] = () => {
  const d = def('p8', 60),
    p = new FluePipe(d.spec as FlueSpec, FS),
    out = new Float64Array(1024).fill(0.5),
    w = new Float64Array(BLOCK).fill(800);
  p.on();
  for (let i = 0; i < out.length; i += BLOCK) p.render(out, i, BLOCK, w);
  return {
    先頭: Array.from(out.slice(0, 6)),
    末尾: Array.from(out.slice(-6)),
    最小: Math.min(...out),
    最大: Math.max(...out),
  };
};

/* tune */
scenes['tune/定数と時間'] = () => ({
  BLOCK,
  FR_MIN,
  FR_MAX,
  measSec: [30, 65, 130, 261, 523, 1046, 2093].map(measSec),
  tuneSec: [30, 65, 130, 261, 523, 1046, 2093].map(tuneSec),
  cents: [cents(440, 440), cents(880, 440), cents(220, 440), cents(441, 440), cents(439, 440)],
});
scenes['tune/measureF0 正弦波'] = () => {
  const sine = (f: number, n: number, h = 0) =>
    Float64Array.from(
      { length: n },
      (_, i) => Math.sin((2 * Math.PI * f * i) / FS) + h * Math.sin((4 * Math.PI * f * i) / FS),
    );
  const out: Record<string, unknown> = {};
  for (const f of [82.41, 220, 440.5, 1000.3, 2093])
    out[`${f}`] = measureF0(sine(f, 8000), FS, f / 2, f * 2, measSec(f));
  out.倍音あり = measureF0(sine(300, 12000, 0.6), FS, 150, 600, measSec(300));
  out.短い窓 = measureF0(sine(440, 4000), FS, 220, 880, 0.05);
  out.無音 = measureF0(new Float64Array(8000), FS, 100, 400, 0.1);
  return out;
};
scenes['tune/measureF0 管の音'] = () => {
  const out: Record<string, unknown> = {};
  for (const [id, m] of [
    ['p8', 72],
    ['bd16', 60],
    ['tr8', 72],
  ] as [string, number][]) {
    const d = def(id, m),
      x = sound(pipeOf(d), FS, tuneSec(d.f), 800),
      r = measureF0(x, FS, d.f / 2, d.f * 2, measSec(d.f));
    out[`${id}:${m}`] = { f目標: d.f, ...r, セント: cents(r.f, d.f) };
  }
  return out;
};
scenes['tune/tuneFlue'] = () => {
  const out: Record<string, unknown> = {};
  for (const [id, m] of [
    ['p8', 72],
    ['bd16', 60],
  ] as [string, number][]) {
    const d = def(id, m),
      r = tuneFlue(d.spec as FlueSpec, d.f, FS_LO, 800);
    out[`${id}:${m}`] = {
      f0: r.f0,
      f: r.f,
      runs: r.runs,
      ok: r.ok,
      l: (r.spec as FlueSpec).l,
      元の長さ: (d.spec as FlueSpec).l,
    };
  }
  const d = def('p8', 72);
  out.許容を厳しく = (({ spec, ...r }) => ({ ...r, l: spec.l }))(tuneFlue(d.spec as FlueSpec, d.f, FS_LO, 800, 0.5, 4));
  return out;
};
scenes['tune/tuneReed'] = () => {
  const d = def('tr8', 60),
    r = tuneReed(d.spec as ReedSpec, d.f, FS_LO, 800);
  return {
    f0: r.f0,
    f: r.f,
    runs: r.runs,
    ok: r.ok,
    res: r.res,
    fr: r.spec.fr,
    元のfr: (d.spec as ReedSpec).fr,
    L: r.spec.L,
  };
};

/* voice */
scenes['voice/定数と windOf'] = () => ({
  HARM,
  windOf: STOPS.map((s) => [s.id, windOf(s, OPT0)]),
  風圧を変える: [windOf(stopOf('p8'), { ...OPT0, wind: 1000 }), windOf(stopOf('pb16'), { ...OPT0, wind: 1000 })],
});
scenes['voice/analyze 合成'] = () => {
  const f = 440,
    n = 24000;
  const mk = (a: number[], ph: number[], env: (t: number) => number) =>
    Float64Array.from({ length: n }, (_, i) => {
      const t = i / FS;
      let s = 0;
      for (let k = 0; k < a.length; k++) s += a[k] * Math.sin(2 * Math.PI * f * (k + 1) * t + ph[k]);
      return s * env(t);
    });
  const flat = mk([1, 0.5, 0.25, 0.125], [0, 0.5, 1, 1.5], () => 1),
    rise = mk([1, 0.3], [0, 0], (t) => Math.min(1, t / 0.1)),
    quiet = mk([0.01], [0], () => 1);
  /* 倍音がほぼ 0 のところの位相は丸め誤差で決まるので 0 にそろえる */
  const run = (x: Float64Array, kind: 'flue' | 'reed', stopped: boolean) => {
    const r = analyze(x, f, FS, kind, stopped);
    return { ...r, ph: r.ph.map((p, k) => (r.amp[k] < 1e-6 ? 0 : p)) };
  };
  return {
    定常: run(flat, 'flue', false),
    立ち上がり: run(rise, 'reed', true),
    小さい音: run(quiet, 'flue', false),
    無音: run(new Float64Array(n), 'flue', false),
  };
};
scenes['voice/measure と voice'] = () => {
  const out: Record<string, unknown> = {};
  for (const [id, m] of [
    ['p8', 72],
    ['tr8', 72],
  ] as [string, number][]) {
    const d = def(id, m);
    const w = windOf(stopOf(id), OPT0);
    out[`${id}:${m} measure`] = measure(d, FS_LO, w);
    const v = voice(d, FS_LO, w);
    out[`${id}:${m} voice`] = {
      kind: v.kind,
      f: v.f,
      fMeas: v.fMeas,
      amp: v.amp,
      ph: v.ph,
      rise: v.rise,
      rms: v.rms,
      spec: nums(noFit(v.spec)),
    };
  }
  return out;
};
scenes['voice/applyRow・rowOf'] = () => {
  const out: Record<string, unknown> = {};
  for (const [id, m] of [
    ['p8', 48],
    ['bd16', 40],
    ['tr8', 60],
  ] as [string, number][]) {
    const d = def(id, m),
      s = stopOf(id),
      rows = TUNED[id][m - divOf(s.div).lo],
      row: TunedRow = {
        k: rows[0][0],
        res: rows[0][1],
        fr: rows[0][2],
        rise: rows[0][3],
        rms: rows[0][4],
        db: rows[0].slice(5, 13),
        ph: rows[0].slice(13, 21),
      },
      v = applyRow(d, row),
      back = rowOf(d, v);
    out[`${id}:${m}`] = {
      表: rows[0],
      v: { f: v.f, fMeas: v.fMeas, amp: v.amp, ph: v.ph, rise: v.rise, rms: v.rms, spec: nums(v.spec) },
      戻す: back,
    };
  }
  return out;
};
scenes['voice/rowOf の端'] = () => {
  const d = def('p8', 60);
  const v = {
    kind: 'flue' as const,
    spec: d.spec,
    f: d.f,
    fMeas: d.f * 1.001,
    amp: [1, 0.5, 0, 1e-12, 0.1, 0.01, 0.001, 0.0001],
    ph: [0, 1, 2, 3, 4, 5, 6, -3],
    rise: 0.05,
    rms: 0.3,
  };
  return rowOf(d, v);
};

/* tuned */
scenes['tuned/TUNED の集計'] = () => {
  const out: Record<string, number[]> = {},
    all: number[] = [];
  for (const s of STOPS) {
    const t = TUNED[s.id],
      d = divOf(s.div),
      rows = t.flat(),
      cols = Array.from({ length: 21 }, (_, c) => rows.reduce((a, r) => a + r[c], 0)),
      widths = new Set(rows.map((r) => r.length));
    all.push(...cols);
    out[s.id] = [t.length, d.hi - d.lo + 1, rows.length, ...widths, ...cols.slice(0, 5)];
  }
  return {
    ストップの数: Object.keys(TUNED).length,
    並びが同じ: Object.keys(TUNED).join() === STOPS.map((s) => s.id).join(),
    '鍵の数・鍵盤の幅・管の数・列の数・和（k res fr rise rms）': out,
    全列の和: all,
    先頭の管: ['bd16', 'p8', 'tr8'].map((id) => TUNED[id][0][0]),
  };
};
scenes['tuned/表と pipesOf の数'] = () =>
  Object.fromEntries(
    STOPS.map((s) => {
      const d = divOf(s.div);
      const ns = TUNED[s.id].map((r, i) => [r.length, pipesOf(s, d.lo + i, OPT0).length]);
      return [s.id, ns.filter(([a, b]) => a !== b).length];
    }),
  );

/* tuner・model */
scenes['tuner/tuneStop 表を当てはめる'] = () =>
  Object.fromEntries(['p8', 'mix', 'cor', 'tr8', 'sb16'].map((id) => [id, lineOf(tunedOf(id))]));
scenes['tuner/tuneStop 調律法と A4'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, spec] of [
    ['ヴェルクマイスターと A4 415', { temp: 'werck3', a4: 415, voicing: {} }],
    ['ヴァロッティ', { temp: 'vallotti', a4: 440, voicing: {} }],
    ['整音の上書きなし空', { temp: 'equal', a4: 442, voicing: { g8: {} } }],
  ] as [string, OrganSpec][])
    out[name] = Object.fromEntries(['p8', 'tr8'].map((id) => [id, lineOf(tuneStop(id, spec, FS, TUNED))]));
  return out;
};
scenes['tuner/tuneStop の構造'] = () => {
  const r = tunedOf('mix'),
    k = r[24][0];
  return {
    鍵の数: r.length,
    列の数: r.map((x) => x.length).join(''),
    先頭: { id: k.id, stop: k.stop, key: k.key, rank: k.rank, kind: k.kind, f: k.f, fMeas: k.fMeas },
    fit付き: { fit: (k.spec as FlueSpec).fit, 倍音: k.amp, 位相: k.ph },
    id一覧: r
      .flat()
      .map((t) => t.id)
      .slice(0, 12),
  };
};
scenes['model/pipeId・pipeMsg・geoOf'] = () => {
  const out: Record<string, unknown> = { pipeId: [pipeId('p8', 60, 0), pipeId('mix', 36, 2)] };
  for (const [id, key] of [
    ['p8', 60],
    ['bd16', 48],
    ['fh8', 72],
    ['tr8', 60],
    ['kr8', 48],
    ['pb16', 40],
    ['g8', 60],
  ] as [string, number][]) {
    const t = tunedOf(id)[key - divOf(stopOf(id).div).lo][0];
    const m = pipeMsg(t, panOf(stopOf(id), key, 0));
    out[`${id}:${key}`] = {
      msg: { id: m.id, chest: m.chest, kind: m.kind, pan: m.pan, spec: nums(noFit(m.spec)) },
      geo: geoOf(t),
    };
  }
  return out;
};
scenes['model/flueView・reedView'] = () => {
  const out: Record<string, unknown> = {};
  for (const [id, key, chest] of [
    ['p8', 60, 800],
    ['p8', 36, 800],
    ['bd16', 48, 800],
    ['g8', 72, 720],
    ['pb16', 40, 920],
  ] as [string, number, number][]) {
    const t = tunedOf(id)[key - divOf(stopOf(id).div).lo][0],
      v = flueView(t, chest);
    out[`${id}:${key}`] = { ...v, s: nums(noFit(v.s)) };
  }
  for (const [id, key] of [
    ['tr8', 60],
    ['kr8', 48],
    ['hb8', 60],
  ] as [string, number][]) {
    const t = tunedOf(id)[key - divOf(stopOf(id).div).lo][0],
      v = reedView(t);
    out[`${id}:${key}`] = { fRes: v.fRes, pc: v.pc, s: nums(noFit(v.s)) };
  }
  return out;
};
scenes['model/panOf'] = () =>
  Object.fromEntries(
    (['p8', 'g8', 'sb16', 'mix', 'tr8'] as const).map((id) => {
      const s = stopOf(id),
        d = divOf(s.div);
      return [
        id,
        {
          鍵: Array.from({ length: d.hi - d.lo + 1 }, (_, i) => panOf(s, d.lo + i, 0)),
          rank2: [d.lo, d.lo + 1, d.hi].map((k) => panOf(s, k, 2)),
        },
      ];
    }),
  );
scenes['engine/CHESTS'] = () => ({ CHESTS, 鍵盤の風箱: DIVS.map((d) => d.chest) });

/* file */
const part = (id: string, ns: number[], drum = false, step = 1): FilePart => ({
  id,
  tr: Number(id.split(':')[0] ?? 0),
  ch: drum ? 9 : 0,
  name: id,
  drum,
  notes: ns.map((n, i) => ({ t: i * step, d: 1 + (i % 2), n, v: 80 })),
  lo: Math.min(...ns),
  hi: Math.max(...ns),
  mean: ns.reduce((s, n) => s + n, 0) / ns.length,
});
const SMF: Smf = {
  ev: [],
  bpm: 96,
  tempo: [
    [0, 1],
    [8, 0.5],
  ],
  starts: [0, 4, 8, 12, 14],
  end: 16,
  chans: [0],
  names: [''],
  sig: [],
};
scenes['file/fileDefaults'] = () => {
  const run = (ps: FilePart[]) => [...fileDefaults(ps)];
  return {
    ペダルあり: run([part('0', [67, 84]), part('1', [55, 76]), part('2', [36, 64]), part('9', [36, 38], true)]),
    ペダルにならない: run([part('0', [67, 84]), part('1', [30, 64])]),
    ペダルの上端: run([part('0', [70, 80]), part('1', [60, 67])]),
    パート一つ: run([part('0', [40, 50])]),
    打楽器だけ: run([part('9', [36, 38], true)]),
    空: run([]),
  };
};
scenes['file/fileSong'] = () => {
  const ps = [
      part('0', [72, 74, 76, 100], false, 2),
      part('1', [60, 62], false, 2),
      part('2', [36, 72, 30, 40], false, 1),
    ],
    ch = new Map<string, Div>([
      ['0', 'I'],
      ['1', 'II'],
      ['2', 'P'],
    ]);
  const run = (parts: FilePart[], c: Map<string, Div>, shift: number) => {
    const { piece, data } = fileSong(SMF, parts, c, shift, 'x.mid');
    return {
      piece: {
        v: piece.v,
        name: piece.name,
        by: piece.by,
        bpm: piece.bpm,
        tempo: piece.tempo,
        bar: piece.bar,
        pickup: piece.pickup,
        hands: piece.hands,
        stops: piece.stops,
        couplers: piece.couplers,
        tempoMap: piece.tempoMap,
      },
      notes: data.notes.map((x) => `${x.t}:${x.d}:${x.n}:${x.h}`).join(' '),
      tempo: data.tempo,
      meter: data.meter,
    };
  };
  return {
    三つの鍵盤: run(ps, ch, 0),
    オクターブ上: run(ps, ch, 12),
    オクターブ下: run(ps, ch, -12),
    同じ高さを束ねる: run(
      [part('0', [72, 72]), part('1', [72, 72])],
      new Map<string, Div>([
        ['0', 'I'],
        ['1', 'I'],
      ]),
      0,
    ),
    選ばないパート: run(ps, new Map<string, Div>([['1', 'II']]), 0),
    拍子が一つ: ((p) => ({
      bar: fileSong({ ...SMF, starts: [0] }, [p], new Map<string, Div>([['0', 'I']]), 0, 'y').piece.bar,
    }))(ps[0]),
    空の曲: run([], new Map<string, Div>(), 0),
  };
};

/* score */
scenes['score/barOf・barStarts'] = () => {
  const m1: [number, number][] = [[0, 4]],
    m2: [number, number][] = [
      [0, 4],
      [16, 3],
      [31, 6],
    ],
    m3: [number, number][] = [
      [0, 2],
      [3, 4],
    ];
  return {
    barOf: {
      単一: [0, 3.9, 4, 7.99, 8, 40].map((b) => barOf(m1, 0, b)),
      変化: [0, 15, 16, 18.9, 19, 30.9, 31, 36.9, 37, 100].map((b) => barOf(m2, 0, b)),
      弱起: [0, 0.9, 1, 4.9, 5, 9].map((b) => barOf(m1, 1, b)),
      拍子が途中から: [0, 2, 3, 6, 7, 9].map((b) => barOf(m3, 0, b)),
      空の拍子: barOf([], 0, 5),
    },
    barStarts: {
      単一: barStarts(m1, 0, 18),
      変化: barStarts(m2, 0, 50),
      弱起: barStarts(m1, 1, 14),
      終わりが先: barStarts(m1, 0, 0),
      空の拍子: barStarts([], 0, 10),
    },
  };
};
scenes['score/PIECES の見出し'] = () => ({
  数: PIECES.length,
  一覧: PIECES.map((p) =>
    [
      p.v,
      p.bpm,
      p.bar,
      p.pickup,
      p.hands.join(''),
      p.stops.length,
      p.couplers.join(),
      p.regs ? Object.keys(p.regs).join() : '',
      p.tempoMap.length,
      [...p.stops, ...Object.values(p.regs ?? {}).flatMap((r) => r.stops)].filter((id) => stopOf(id).id !== id).join(),
    ].join(' '),
  ),
  pieceOf: ['bwv565', 'nothing', ''].map((v) => pieceOf(v).v),
});
scenes['score/TempoMap'] = () => {
  const t = new TempoMap([
    [0, 1],
    [8, 2],
    [16, 0.5],
  ]);
  const t2 = new TempoMap([[4, 0.5]]);
  return {
    tau: [0, 4, 8, 12, 16, 20, 100].map((b) => t.tau(b)),
    beat: [0, 4, 8, 10, 12, 20, 100].map((x) => t.beat(x)),
    先頭の比なし: [0, 2, 4, 6, 10].map((b) => t2.tau(b)),
    戻す: [0, 3.3, 9.5, 17.2].map((b) => t.beat(t.tau(b))),
    空: [t.tau(0), new TempoMap([]).tau(5), new TempoMap([]).beat(5)],
  };
};

/* 理論上 0 の誤差（sin π の 1e-16 など）は、固定する前に 0 へ寄せる */
cleaned(scenes, ['tune/measureF0 正弦波']);

export default scenes;
