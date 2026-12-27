/** 音の高さの数値の行（ParamRow と ParamGroup で使う）: 基準ピッチ（チューナー・音律とうなり）と移調（FMシンセサイザ・FM音源） */
import { linList } from '@lib/num/eseries';
import type { ParamDef } from '@lib/ui/param-def';

/** 基準ピッチ（A4）。0.5 Hz 刻みで 390〜490 Hz（市販機の広いもの Peterson StroboStomp HD と同じ範囲） */
export const REF: ParamDef & { k: 'ref' } = {
  k: 'ref',
  nm: 'fA4',
  sym: '<i>f</i><sub>A4</sub>',
  name: '基準ピッチ',
  sub: 'A4 の周波数。ISO 16 は 440 Hz',
  unit: 'Hz',
  min: 390,
  max: 490,
  v: 440,
  list: linList(390, 490, 0.5),
  jump: 10,
  snap: true,
  notation: 'plain',
  inputmode: 'decimal',
  ph: '例 442',
  bad: '数値を入力してください（例: 440・442・415）。',
  pre: [
    [415, '415'],
    [440, '440'],
    [442, '442'],
    [443, '443'],
  ],
};

const semIn = (v: number) => {
  const r = Math.round(v);
  return r > 0 ? `+${r}` : r < 0 ? `−${-r}` : '0';
};
const semT = (v: number) => `${semIn(v)} 半音`;

export const TRANSPOSE: ParamDef & { k: 'tr' } = {
  k: 'tr',
  nm: 'トランスポーズ',
  sym: '',
  name: 'トランスポーズ',
  sub: '曲と MIDI 機器の音を半音単位で上げ下げ（パーカッションは対象外）',
  unit: '半音',
  min: -12,
  max: 12,
  v: 0,
  ph: '例 −2',
  list: linList(-12, 12, 1),
  jump: 12,
  sign: 'any',
  notation: 'plain',
  format: { input: semIn, step: semIn, text: semT },
  fix: (v) => {
    const c = Math.min(12, Math.max(-12, v)),
      w = Math.round(c);
    return [w, c !== v ? `${semT(v)} は範囲外のため${w === 12 ? '上限' : '下限'} ${semT(w)} にしました。` : ''];
  },
  bad: '数値を入力してください（例: −2・+5）。',
  pre: [
    [-12, '−12'],
    [0, '0'],
    [12, '+12'],
  ],
};
