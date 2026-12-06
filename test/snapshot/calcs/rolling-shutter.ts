/**
 * rolling-shutter の計算の固定。motion（題材の寸法・動き・計算結果の 4 つの値・平均の数・点滅の回数）と shader（シェーダの文字列）。
 * 題材 6 つを、走査の速さと露光の長さを変えて通す。シェーダは WebGL で動かせないので、組み立てた文字列の長さとハッシュを固定する。
 * client・paint・params・render・scenes（Canvas に描く絵）は対象外
 */
import {
  BIKE,
  BIKE_MID,
  CAR,
  CAR_MID,
  CAR_VIEW,
  fastest,
  flicker,
  G,
  GOLF,
  GOLF_BALL0,
  GOLF_V0,
  GOLF_VIEW,
  golfAngles,
  golfPoints,
  HELI,
  HELI_VIEW,
  type Inputs,
  MOTO,
  MOTO_VIEW,
  MOTO_W,
  metrics,
  motoPose,
  PROP_R,
  SUBJECTS,
  type Subject,
  T_RANGE,
  TRAIN,
  TRAIN_MID,
  TRAIN_VIEW,
} from '../../../src/tools/rolling-shutter/motion';
import { FRAG, SUBJECT_ID, VERT } from '../../../src/tools/rolling-shutter/shader';
import type { Scenes } from '../support';
import { str } from '../support';

/** 入力の基準。題材ごとに効く値だけが違う */
const BASE: Inputs = { tr: 1 / 30, te: 1 / 500, t: 0, rps: 25, nb: 2, kmh: 120, bike: 25, vs: 45, rotor: 6, dir: 0 };
const IDS = SUBJECTS.map(([id]) => id);
const CASES: [string, Partial<Inputs>][] = [
  ['基準', {}],
  ['遅い走査 長い露光', { tr: 1 / 120, te: 1 / 60 }],
  ['速い走査 露光なし', { tr: 1 / 8, te: 0 }],
  ['横向きの走査', { dir: 1, kmh: 60, bike: 20 }],
  ['追い越す', { dir: 1, tr: 1 / 8, kmh: 600, bike: 400 }],
  ['終盤の時刻', { t: 0.2, rps: 3, nb: 4, vs: 20, rotor: 1 }],
];
const inputs = (o: Partial<Inputs>): Inputs => ({ ...BASE, ...o });
const each = <T>(f: (id: Subject, p: Inputs) => T, cases = CASES) =>
  Object.fromEntries(cases.map(([n, o]) => [n, Object.fromEntries(IDS.map((id) => [id, f(id, inputs(o))]))]));

const scenes: Scenes = {
  'motion/定数': () => ({
    SUBJECTS,
    PROP_R,
    TRAIN,
    TRAIN_VIEW,
    TRAIN_MID,
    CAR,
    CAR_VIEW,
    CAR_MID,
    BIKE,
    BIKE_MID,
    GOLF,
    GOLF_VIEW,
    GOLF_V0,
    GOLF_BALL0,
    MOTO,
    MOTO_VIEW,
    MOTO_W,
    G,
    HELI,
    HELI_VIEW,
    T_RANGE,
  }),
  'motion/golfAngles golfPoints': () =>
    [-0.3, -0.12, -0.035, 0, 0.03, 0.06, 0.12, 0.25].map((tau) => ({
      tau,
      a: golfAngles(tau),
      p: golfPoints(tau),
    })),
  'motion/motoPose': () => [0, 0.4, 0.8, 1.2, 1.6].map((t) => ({ t, ...motoPose(t) })),
  'motion/metrics': () => each((id, p) => metrics(id, p)),
  'motion/metrics ゴルフとモトクロスの時刻': () => ({
    golf: [-0.3, -0.05, 0, 0.1, 0.25].map((t) => metrics('golf', inputs({ t }))),
    moto: [0, 0.8, 1.6].map((t) => metrics('moto', inputs({ t }))),
    slowGolf: metrics('golf', inputs({ vs: 20, t: 0.05 })),
    fastGolf: metrics('golf', inputs({ vs: 60, t: -0.02 })),
  }),
  'motion/fastest': () => each((id, p) => fastest(id, p)),
  'motion/flicker': () => each((id, p) => flicker(id, p)),

  'shader/SUBJECT_ID': () => ({ ...SUBJECT_ID }),
  'shader/VERT': () => VERT,
  'shader/FRAG': () => {
    const lines = FRAG.split('\n');
    return {
      all: str(FRAG),
      lines: lines.length,
      /* 数値を埋め込む行（車体・車輪・ゴルフ・モトクロス・ヘリの定数）は、そのまま固定する */
      embedded: lines.filter((l) => /vec[24]\(-?\d/.test(l) && l.includes('.')).map((l) => l.trim()),
    };
  },
};

export default scenes;
