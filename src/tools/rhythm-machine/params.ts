/**
 * リズムマシンの「演奏」パネルの数値の行（ParamRow と ParamGroup）: テンポ。音量は楽器のページと同じ outVol（lib/music/play-params.ts）。
 * テンポは曲の値で、保存は曲と一緒にする（ParamGroup では保存しない）。既定値（↺ で戻す値）は開いているプリセットのテンポ
 */
import { linList } from '@lib/num/eseries';
import type { ParamDef } from '@lib/ui/param-def';
import { PRESETS } from './presets';
import { BPM_MAX, BPM_MIN } from './song';

const bpmIn = (v: number) => String(Math.round(v));
const bpmT = (v: number) => `${bpmIn(v)} BPM`;

export const BPM: ParamDef & { k: 'bpm' } = {
  k: 'bpm',
  nm: 'テンポ',
  sym: '',
  name: 'テンポ',
  sub: '1 分間の拍の数。6/8 は付点 4 分音符で数える（演奏中も変更可）',
  unit: 'BPM',
  min: BPM_MIN,
  max: BPM_MAX,
  v: PRESETS[0].bpm,
  ph: '例 120',
  list: linList(BPM_MIN, BPM_MAX, 1),
  jump: 5,
  notation: 'plain',
  format: { input: bpmIn, step: bpmIn, text: bpmT },
  /* 整数に丸めてから範囲と比べる（240.4 は 240 で、範囲内） */
  fix: (v) => {
    const r = Math.round(v),
      w = Math.min(BPM_MAX, Math.max(BPM_MIN, r));
    return [w, w !== r ? `${bpmT(r)} は範囲外のため${w === BPM_MAX ? '上限' : '下限'} ${bpmT(w)} にしました。` : ''];
  },
  bad: '数値を入力してください（例: 96・120）。',
  pre: [
    [80, '80'],
    [100, '100'],
    [120, '120'],
    [140, '140'],
  ],
};
