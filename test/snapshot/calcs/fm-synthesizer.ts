/**
 * fm-synthesizer の計算の固定。gm（音色名・打楽器の表）・tones（128 音色と打楽器の音色の組み立て）・tones-picked・tones-sens（音色の表）と、
 * engine の計算の関数（周波数・時間・エンベロープ・帰還・パートの左右の大きさ・表示用の波形）。
 * 音を作る Synth・Voice のクラスと audio.ts・worklet.ts・曲（songs）は別の担当で、DOM の client・parts・view・side・fold・play・midi・draw・icons・params も対象外。
 * 音色の表は大きいので、1 音色ごとの値のハッシュと、代表の音色の全部の値で固定する
 */
import { createHash } from 'node:crypto';
import {
  BEND_RANGE,
  DRUM_PART,
  envAt,
  fbBeta,
  isCarrier,
  keyScale,
  MAX_VOICES,
  newPart,
  opTimes,
  PARTS,
  type PartState,
  partGains,
  REV0,
  snapshot,
  type Tone,
  VOL0,
  velGain,
} from '../../../src/lib/acoustics/fm/engine';
import { DRUM_DEFAULT, DRUM_TONES, GM_TONES, PIANO } from '../../../src/lib/acoustics/fm/tones';
import { PICKED_DRUM, PICKED_GM } from '../../../src/lib/acoustics/fm/tones-picked';
import { SENS_GM } from '../../../src/lib/acoustics/fm/tones-sens';
import { DRUM_HI, DRUM_LO, DRUM_NAMES, familyOf, GM_FAMILIES, GM_NAMES, PADS, padOf } from '../../../src/lib/music/gm';
import { noteHz } from '../../../src/lib/music/note';
import type { Scenes } from '../support';

/** 値を丸めずにそのまま文字にしてハッシュにする（表の定数なので、1 桁でも変われば変わる） */
const sha = (v: unknown): string => createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 10);
/** 音色 1 つの要約: アルゴリズム・帰還・音量・音の高さ・ハッシュ */
const line = (t: Tone): string => `${t.alg}/${t.fb} ${t.gain} ${t.key ?? '-'} ${sha(t)}`;

const scenes: Scenes = {};

/* gm */
scenes['gm/名前と系統'] = () => ({
  GM_FAMILIES,
  names: GM_NAMES,
  count: GM_NAMES.length,
  families: [0, 7, 8, 63, 64, 127].map((p) => [p, familyOf(p)]),
});
scenes['gm/打楽器の表'] = () => ({ DRUM_LO, DRUM_HI, DRUM_NAMES, PADS });
scenes['gm/padOf'] = () => [DRUM_LO - 1, DRUM_LO, 38, 42, 46, 60, DRUM_HI, DRUM_HI + 1, -1].map((n) => [n, padOf(n)]);

/* tones */
scenes['tones/GM_TONES 全音色'] = () => GM_TONES.map((t, p) => `${p} ${line(t)}`);
scenes['tones/DRUM_TONES 全打楽器'] = () => Object.entries(DRUM_TONES).map(([n, t]) => `${n} ${line(t)}`);
scenes['tones/代表の音色'] = () => ({
  piano: PIANO,
  same: PIANO === GM_TONES[0],
  kick: DRUM_TONES[36],
  fallback: DRUM_DEFAULT,
  count: [GM_TONES.length, Object.keys(DRUM_TONES).length],
});
scenes['tones/アルゴリズムごとの組み立て'] = () => {
  const out: Record<number, number[]> = {};
  for (const t of GM_TONES) {
    if (!out[t.alg]) out[t.alg] = [];
    out[t.alg].push(t.fb);
  }
  return Object.fromEntries(Object.entries(out).map(([alg, fbs]) => [alg, { n: fbs.length, fb: fbs }]));
};

/* tones-picked・tones-sens */
scenes['tones-picked/選んだ音色'] = () => ({
  gm: Object.entries(PICKED_GM).map(([p, t]) => `${p} ${line(t)}`),
  drum: Object.entries(PICKED_DRUM).map(([n, t]) => `${n} ${line(t)}`),
});
scenes['tones-sens/効きの表'] = () => SENS_GM;
scenes['tones-sens/音色へ重ねた結果'] = () =>
  Object.keys(SENS_GM).map((p) => {
    const t = GM_TONES[Number(p)];
    return `${p} fbv ${t.fbv ?? '-'} fbk ${t.fbk ?? '-'} dt ${t.ops.map((o) => o.dt ?? 0).join(',')}`;
  });

/* engine の計算の関数 */
const tone = GM_TONES[4];
const NOTES = [21, 36, 60, 72, 96, 108];
scenes['engine/定数'] = () => ({ PARTS, DRUM_PART, MAX_VOICES, VOL0, REV0, BEND_RANGE });
scenes['engine/isCarrier'] = () => [0, 1, 2, 3, 4, 5, 6, 7].map((a) => [0, 1, 2, 3].map((k) => isCarrier(a, k)));
scenes['engine/noteHz・keyScale・velGain'] = () => ({
  hz: NOTES.map(noteHz),
  ks: NOTES.map((n) => keyScale(tone.ops[0], n)),
  vel: [0, 0.25, 0.5, 1].map((v) => [velGain(0, v), velGain(0.5, v), velGain(1, v)]),
});
scenes['engine/opTimes'] = () =>
  [GM_TONES[0], GM_TONES[24]].map((t) =>
    [36, 60, 96].map((n) => [0.2, 1].map((v) => t.ops.map((o) => opTimes(o, n, v)))),
  );
scenes['engine/opTimes ベロシティの範囲外'] = () => [-1, 0, 1, 2].map((v) => opTimes(GM_TONES[0].ops[0], 60, v));
scenes['engine/fbBeta'] = () =>
  [GM_TONES[0], GM_TONES[7], GM_TONES[30], GM_TONES[80]].map((t) =>
    NOTES.map((n) => [0.2, 1].map((v) => fbBeta(t, n, v))),
  );
scenes['engine/envAt'] = () => {
  const ts = [0, 0.001, 0.01, 0.05, 0.2, 0.5, 1, 2, 5];
  return GM_TONES[0].ops.map((o) => ({
    held: ts.map((t) => envAt(o, t)),
    released: ts.map((t) => envAt(o, t, 0.3)),
    high: ts.map((t) => envAt(o, t, 0.3, 96, 0.3)),
  }));
};
scenes['engine/envAt 時間 0 の境目'] = () => {
  const o = { ...GM_TONES[0].ops[0], ar: 0, dr: 0, rr: 0 };
  return [0, 0.0001, 1].map((t) => [envAt(o, t), envAt(o, t, 0)]);
};
scenes['engine/newPart・partGains'] = () => {
  const p = newPart(PIANO);
  const gains = (patch: Partial<PartState>) => partGains({ ...p, ...patch });
  return {
    p: { ...p, tone: 'PIANO' },
    init: partGains(p),
    left: gains({ pan: -1 }),
    right: gains({ pan: 1 }),
    midiPan: gains({ cc10: 0 }),
    over: gains({ pan: 1, cc10: 127 }),
    quiet: gains({ vol: -12, cc7: 64, cc11: 32 }),
    mute: gains({ mute: true }),
  };
};
scenes['engine/snapshot 表示用の波形'] = () => ({
  piano: snapshot(PIANO, 0.05, Number.POSITIVE_INFINITY, 0.8, 60),
  released: snapshot(PIANO, 0.5, 0.2, 0.8, 60),
  strings: snapshot(GM_TONES[48], 0.3, Number.POSITIVE_INFINITY, 1, 72, 3, 128),
  weak: snapshot(GM_TONES[4], 0.1, Number.POSITIVE_INFINITY, 0.2, 48, 1, 64),
  drum: snapshot(DRUM_TONES[38], 0.02, Number.POSITIVE_INFINITY, 1, 38),
});

export default scenes;
