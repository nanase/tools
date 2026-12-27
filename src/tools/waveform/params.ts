/** パートと入力の行の定義 */
import { VOL as OUT } from '@lib/audio/params';
import { noteHz } from '@lib/music/note';
import { linDef, type ParamDef, sigText, unitFormat } from '@lib/ui/param-def';

export interface PartDef {
  name: string;
  /** 地図の上の丸に表示する 1 文字 */
  mark: string;
  /** 初めの波形（form.ts の PRESETS のキー） */
  init: string;
  /** 音の大きさをそろえるときの高さ [Hz]。パートのおよその音域に合わせる */
  ref: number;
  gain: number;
}
export const PARTS: readonly PartDef[] = [
  { name: 'メロディ', mark: 'メ', init: 'square', ref: 700, gain: 0.6 },
  { name: '伴奏', mark: '伴', init: 'p25', ref: 330, gain: 0.3 },
  { name: 'ベース', mark: 'ベ', init: 'tri', ref: 160, gain: 0.62 },
];

/** 鳴らすもの。tone は 1 つの音を鳴らし続ける */
export const SOURCES = [
  ['kv331', 'トルコ行進曲'],
  ['entertainer', 'ジ・エンターテイナー'],
  ['tone', '1 つの音'],
] as const;

export const TEMPO: ParamDef = linDef({
  k: 'tempo',
  nm: 'テンポ',
  sym: '',
  name: 'テンポ',
  sub: '',
  unit: '%',
  min: 50,
  max: 150,
  v: 100,
  step: 5,
  big: 25,
  ph: '例 80',
  notation: 'plain',
  inputmode: 'decimal',
  pre: [
    [50, '50'],
    [75, '75'],
    [100, '100'],
    [125, '125'],
  ],
});
export const PITCH: ParamDef = {
  k: 'f',
  nm: '音の高さ',
  sym: '',
  name: '音の高さ',
  sub: '',
  unit: 'Hz',
  min: 55,
  max: 880,
  v: 220,
  ph: '例 220',
  /* 半音ごと（A1〜A5） */
  list: Array.from({ length: 49 }, (_, i) => Number(noteHz(33 + i).toFixed(1))),
  log: true,
  jump: 12,
  notation: 'plain',
  inputmode: 'decimal',
  format: unitFormat((v) => sigText(v, 4), 'Hz'),
  pre: [55, 110, 220, 440, 880].map((v) => [v, String(v)]),
};
export const VOL: typeof OUT = { ...OUT, sym: '', nm: '音量', sub: '', v: -11 };

/** 選んだパートの波形の段数。0 は階段にしない */
export const STEPS: ParamDef = {
  k: 'steps',
  nm: '階段の段数',
  sym: '',
  name: '階段の段数',
  sub: '',
  unit: '',
  min: 0,
  max: 16,
  v: 0,
  ph: '例 8',
  list: [0, ...Array.from({ length: 15 }, (_, i) => i + 2)],
  snap: true,
  jump: 4,
  sign: 'nonneg',
  notation: 'plain',
  inputmode: 'decimal',
  format: {
    input: String,
    view: (v) => (v ? String(v) : 'なし'),
    step: (v) => (v ? String(v) : 'なし'),
    text: (v) => (v ? `${v} 段` : 'なし'),
  },
  pre: [
    [0, 'なし'],
    [4, '4'],
    [8, '8'],
    [16, '16'],
  ],
};
