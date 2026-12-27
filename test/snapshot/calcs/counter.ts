/**
 * counter の計算の固定。model（分周の段・波形の窓・時刻の桁・表記）・how（しくみのパネルの図）・audio の純粋な式（A 特性の重みと音の大きさ）。
 * 音を鳴らす StageAudio（Web Audio）・fig・params は対象外。fromDate は引数の日時を渡して固定する
 */
import { aWeight, TONE_HZ, toneGain } from '../../../src/tools/counter/audio';
import { HOW } from '../../../src/tools/counter/how';
import {
  beforeMidnight,
  DAY,
  digits,
  edges,
  F32,
  fmtDur,
  fmtHz,
  fmtSpeed,
  fromDate,
  halfT,
  inSecond,
  MIN_CYCLE_PX,
  qv,
  ROWS,
  SEE_HZ,
  SP_MAX,
  SP_MIN,
  STAGES,
  stF,
  winSec,
  winTop,
  wrapDay,
} from '../../../src/tools/counter/model';
import type { Scenes } from '../support';

const scenes: Scenes = {};

scenes['model/定数'] = () => ({ F32, STAGES, DAY, ROWS, SEE_HZ, SP_MIN, SP_MAX, MIN_CYCLE_PX, TONE_HZ });
scenes['model/段の周波数と反転の間隔'] = () => ({
  stF: Array.from({ length: STAGES + 1 }, (_, k) => stF(k)),
  halfT: Array.from({ length: STAGES + 1 }, (_, k) => halfT(k)),
});
scenes['model/qv 段の出力'] = () => {
  const out: Record<string, number[]> = {};
  for (const k of [0, 1, 2, 3, 5]) out[`段${k}`] = Array.from({ length: 24 }, (_, i) => qv(k, i * 0.75 + 0.1));
  out['負の時刻 段2'] = Array.from({ length: 12 }, (_, i) => qv(2, -i - 0.5));
  out['大きい時刻 段15'] = [DAY - 1, DAY, DAY + 16384, DAY + 16383].map((t) => qv(15, t));
  return out;
};
scenes['model/edges 反転の回数'] = () =>
  [0, 1, 5, 15].map((k) => ({
    k,
    区間: [edges(k, 0, 100), edges(k, 100, 100), edges(k, 100, 0), edges(k, 7.5, 40000), edges(k, 0, F32)],
  }));
scenes['model/winTop 波形の先頭'] = () =>
  Object.fromEntries(
    Array.from({ length: SP_MAX - SP_MIN + 1 }, (_, i) => [`2^${SP_MIN + i}`, winTop(2 ** (SP_MIN + i))]),
  );
scenes['model/digits と inSecond'] = () => {
  const ts = [
    0,
    1,
    F32 - 1,
    F32,
    59 * F32,
    60 * F32,
    3600 * F32 + 5 * F32,
    (9 * 3600 + 59 * 60 + 59) * F32 + 100,
    (23 * 3600 + 59 * 60 + 59) * F32 + 32767,
    DAY - 1,
  ];
  return ts.map((t) => ({ t, digits: digits(t), inSecond: inSecond(t) }));
};
scenes['model/fromDate'] = () =>
  [new Date(2026, 11, 6, 0, 0, 0, 0), new Date(2026, 11, 6, 9, 5, 7, 250), new Date(2026, 11, 6, 23, 59, 59, 999)].map(
    fromDate,
  );
scenes['model/beforeMidnight と wrapDay'] = () => ({
  beforeMidnight: [1, 2 ** -3, 2 ** 5, 2 ** 12, 2 ** 20].map((sp) => beforeMidnight(sp)),
  秒を指定: beforeMidnight(1, 10),
  下限: beforeMidnight(2 ** 20, 10),
  wrapDay: [0, 5, DAY, DAY + 7, -1, -DAY - 3, 3 * DAY + 100].map(wrapDay),
});
scenes['model/表記'] = () => ({
  fmtSpeed: [2 ** -15, 2 ** -10, 2 ** -1, 1, 2, 8, 2 ** 12].map(fmtSpeed),
  fmtHz: [32768, 16, 1, 0.5, 0.0153, 9.87654, 12.34, 0.25, 4096.5].map(fmtHz),
  fmtDur: [4, 1, 0.5, 0.25, 0.001, 0.00025, 0.000015, 12.34].map(fmtDur),
});
scenes['model/winSec 波形の長さ'] = () => {
  const out: Record<string, number[]> = {};
  for (const sp of [2 ** -10, 1, 2 ** 6])
    out[`速さ ${sp}`] = [200, 400, 800, 1600].map((ww) => winSec(sp, winTop(sp), ww));
  return out;
};

/* how */
scenes['how/しくみの札'] = () => HOW;

/* audio の式 */
scenes['audio/aWeight'] = () => [10, 20, 31.5, 100, 500, 1000, 2000, 4000, 8000, 12000, 20000].map(aWeight);
scenes['audio/toneGain'] = () => [0.5, 1, 20, 100, 500, 1000, 4000, 12000, 20000, 32768].map(toneGain);

export default scenes;
