/** 振り子時計の音のパネルの数値の行（ParamRow と ParamGroup で使う）と、開いたときの音のオン・オフ */
import { linList } from '@lib/num/eseries';
import { minus } from '@lib/num/format';
import type { ParamDef } from '@lib/ui/param-def';

/** 開いたときに音を入れておくか。保存した値（「音」で切ったときだけ false を保存する）が切なら切、ほかは入 */
export const sndAtOpen = (saved: unknown): boolean => saved !== false;

const dbIn = (v: number) => minus(`${v > 0 ? '+' : ''}${Math.round(v)}`);
const dbT = (v: number) => `${dbIn(v)} dB`;
/** 音量 [dB]。0 dB でほかの音の出るページと同じ大きさ（−26 LUFS） */
export const VOL: ParamDef = {
  k: 'vol',
  nm: '音量',
  sym: '',
  name: '音量',
  sub: '0 dB で、音の出るほかのページと同じ音量。0 dB より上げると、音割れを防ぐため出力時に制限する',
  unit: 'dB',
  min: -40,
  max: 12,
  v: 0,
  ph: '例 −6',
  list: linList(-40, 12, 1),
  jump: 6,
  sign: 'any',
  format: { input: dbIn, step: dbIn, text: dbT },
  fix: (v) => {
    const c = Math.min(12, Math.max(-40, v)),
      w = Math.round(c);
    return [w, c !== v ? `${dbT(v)} は範囲外のため${w === 12 ? '上限' : '下限'} ${dbT(w)} にしました。` : ''];
  },
  bad: '数値を入力してください（例: −6・+3）。',
  pre: [],
};
