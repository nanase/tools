/** ビートとフィルの譜面の書き方と、打への変換。譜面のデータは patterns.ts */
import type { PieceId } from './pieces';
import type { SoundId } from './syn/kit';

/** 譜面で使う打ち方: 楽器と場所（中心からの割合）。ハイハットは開き具合も決まる。foot はペダルで閉じた音 */
const NOTES = {
  kick: { id: 'kick', r: 0.06 },
  snare: { id: 'snare', r: 0.1 },
  rim: { id: 'snare', r: 0.6 },
  edge: { id: 'snare', r: 0.84 },
  high: { id: 'tom1', r: 0.1 },
  low: { id: 'tom2', r: 0.1 },
  floor: { id: 'floor', r: 0.12 },
  floorRim: { id: 'floor', r: 0.55 },
  shut: { id: 'hat', r: 0.88, open: 0 },
  half: { id: 'hat', r: 0.9, open: 1 },
  open: { id: 'hat', r: 0.9, open: 2 },
  foot: { id: 'hat', r: 0.7, open: 0, foot: true },
  crash: { id: 'crash', r: 0.93 },
  ride: { id: 'ride', r: 0.62 },
  cup: { id: 'ride', r: 0.2 },
} as const satisfies Record<string, { id: PieceId; r: number; open?: number; foot?: boolean }>;
export type NoteId = keyof typeof NOTES;
/** 1 マスに 1 文字。「.」は休み、1〜9 は強さ。空白は読みやすくするための区切り */
export type Rows = Partial<Record<NoteId, string>>;
/** 譜面の強さ 1〜9 の、叩く強さ（0〜1） */
const FORCE = [0.12, 0.18, 0.25, 0.35, 0.48, 0.6, 0.72, 0.82, 0.92];

/** ハイハットの開き具合ごとの音: クローズ・ハーフオープン・オープン */
export const HATS: readonly SoundId[] = ['hc', 'hh', 'ho'];

/** 左右の手（0 は左、1 は右）。null は交互 */
type Hands = Partial<Record<NoteId, 0 | 1 | null>>;
const HANDS: Hands = { snare: 0, rim: 0, edge: 0, shut: 1, half: 1, open: 1, ride: 1, cup: 1, crash: 1 };

/** 1 拍を分けるマスの数。フィルは、ビートと分け方が合うものだけを使う */
export type Cut = 2 | 3 | 4 | 6;
export interface Beat {
  /** 保存に使う名前。変えると、選んだ種類が元に戻る */
  k: string;
  name: string;
  /** 1 分の拍の数 */
  bpm: number;
  cut: Cut;
  /** 1 小節の拍の数 */
  beats: number;
  bars: readonly Rows[];
  hands?: Hands;
  /** 始めるときに、1 拍目でクラッシュを叩く */
  crash?: boolean;
  /** フィルの強さに掛ける値。無ければ 1 */
  soft?: number;
  /** 静かに叩くビートに加える音量 [dB]。どのビートも同じくらいの大きさで聞こえるようにする */
  db?: number;
}
export interface Fill {
  cut: Cut;
  /** 長さ [拍] */
  beats: number;
  rows: Rows;
}

export interface Stroke {
  id: PieceId;
  r: number;
  /** 強さ（0〜1） */
  v: number;
  /** ハイハットの開き具合 */
  open?: number;
  /** ハイハットのペダル */
  foot?: boolean;
  /** 使う手（0 は左、1 は右）。無ければ交互に叩く */
  hand?: number;
  /** 波形を変えずに加える音量 [dB] */
  db?: number;
}
/** 時刻 t [拍] の打 */
export interface Timed {
  t: number;
  s: Stroke;
}

/** 譜面を時刻の順に並べる。同じ時刻に 2 つ叩くときは、手の決まっていない方を、空いている手で叩く */
export function read(rows: Rows, cut: Cut, hands: Hands = HANDS, gain = 1): Timed[] {
  const out: Timed[] = [];
  for (const [k, row] of Object.entries(rows) as [NoteId, string][])
    [...row.replaceAll(' ', '')].forEach((c, i) => {
      if (c === '.') return;
      const { id, r, ...more }: { id: PieceId; r: number; open?: number; foot?: boolean } = NOTES[k];
      out.push({
        t: i / cut,
        s: { id, r, v: FORCE[Number(c) - 1] * gain, ...more, hand: hands[k] ?? undefined },
      });
    });
  out.sort((a, b) => a.t - b.t);
  for (const { t, s } of out) {
    if (s.hand !== undefined || s.foot || s.id === 'kick') continue;
    const pair = out.find((x) => x.t === t && x.s !== s && x.s.hand !== undefined);
    if (pair) s.hand = 1 - (pair.s.hand ?? 0);
  }
  return out;
}
/** ビートの小節ごとの打 */
export const barsOf = (b: Beat): Timed[][] =>
  b.bars.map((r) => louder(read(r, b.cut, { ...HANDS, ...b.hands }), () => b.db ?? 0));
/** フィルで下げる音量 [dB]。続けて叩くとビートより大きく聞こえ、タムでは特に大きい */
const FILL_DB = { tom: -7, other: -4 };
/** ビート b に入れるフィルの打。左右の手で交互に叩く */
export const fillOf = (f: Fill, b: Beat): Timed[] =>
  louder(read(f.rows, f.cut, {}, b.soft), ({ id }) =>
    Math.min(b.db ?? 0, id.startsWith('tom') || id === 'floor' ? FILL_DB.tom : FILL_DB.other),
  );
function louder(list: Timed[], db: (s: Stroke) => number): Timed[] {
  return list.map(({ t, s }) => ({ t, s: { ...s, db: db(s) } }));
}

/** 1 小節に使うマスの数 */
export const cells = (rows: Rows): Set<number> => new Set(Object.values(rows).map((r) => r.replaceAll(' ', '').length));
/** ビートに合うフィル。8 分音符のフィルは、16 分音符のビートにも使う */
export const fits = (b: Beat, f: Fill): boolean =>
  f.beats <= b.beats && (f.cut === b.cut || (b.cut === 4 && f.cut === 2));
