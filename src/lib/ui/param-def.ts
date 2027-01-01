import type { Series } from '../num/eseries';
import { fmt, minus, parts } from '../num/format';
import type { Unit } from '../num/parse';

/** 一様な刻み。Shift・PgUp/PgDn で big ずつ */
export interface Lin {
  step: number;
  big: number;
}

/** 表記の差し替え。省略した項目は notation に従う */
export interface ParamFormat {
  /** 欄と入力欄に出す値（単位なし） */
  input?: (v: number) => string;
  /** 欄（ドラッグする数値欄）にだけ出す値。省略時は input（例 ×2・I 1.5 のように記号を添える） */
  view?: (v: number) => string;
  /** 短い値（単位なし） */
  step?: (v: number) => string;
  /** メッセージ・読み上げ・範囲の表記（単位つき） */
  text?: (v: number) => string;
}

/**
 * 数値入力 1 項目の定義。.astro での描画とブラウザでの動作の両方で使う。
 *
 * 値の並び（ドラッグ・‹ ›・矢印キーで移る値）は次のどれか 1 つ:
 * - lin: 一様な刻み
 * - list: 並びを直接与える（2 の累乗など）
 * - どちらもなければ E 系列。series を省略するとグループの E 系列の切替（SeriesSwitch）に従う
 */
export interface ParamDef {
  k: string;
  /** 読み上げ・ラベル用の短い名前（R1） */
  nm: string;
  /** 記号の HTML（<i>R</i><sub>1</sub>）。'' なら空欄 */
  sym: string;
  name: string;
  sub: string;
  unit: Unit;
  min: number;
  max: number;
  /** 初期値で、既定値（行末の ↺ で戻す値）。ParamGroup.update で変えられる */
  v: number;
  ph: string;
  /** プリセット [値, 表示, title]（小さい順）。欄の下端に刻みを置き、押して入力するときの吹き出しに並べる */
  pre: [number, string, string?][];

  /* ---------- 値の並び ---------- */
  lin?: Lin;
  /** 並びを直接与える（小さい順）。min〜max の外の値は使わない。関数なら並びを作り直すたびに呼ぶ */
  list?: readonly number[] | (() => readonly number[]);
  /** list の近さ・欄の地の位置を対数で見るか */
  log?: boolean;
  /** list で Shift・PgUp/PgDn のとき動く個数（省略時 1） */
  jump?: number;
  /** list にない値を、確定時に最も近い並びの値にする */
  snap?: boolean;
  /** E 系列を固定する（lin・list がなければ E 系列の行になる） */
  series?: Series;
  /** E 系列の行で min を 0 にするとき、0 の次に来る最小の値（並びは 0, floor 以上の E 系列） */
  floor?: number;
  /** E 系列の行で、並びの端に min・max がなければ足す（ドラッグと ‹ › で min・max まで届く） */
  ends?: boolean;

  /* ---------- 受け付ける値と表記 ---------- */
  /**
   * 受け付ける値。pos: 正、nonneg: 0 以上、any: 負も可（入力の符号を読む）。
   * 省略すると min で決まる（正なら pos、0 なら nonneg、負なら any）
   */
  sign?: 'pos' | 'nonneg' | 'any';
  /** 表記。si: SI 接頭辞つき（既定）、plain: 接頭辞なし */
  notation?: 'si' | 'plain';
  /** 入力欄の有効数字（si の E 系列・対数の並びは既定 4、一様な並びは 4、plain は 6） */
  sig?: number;
  format?: ParamFormat;
  /**
   * 確定する値の補正。[確定する値, 理由（「〜にしました」で終わる。空なら何も出さない）] を返す。
   * null・undefined なら既定（範囲への丸め、snap）に任せる
   */
  fix?: (v: number) => readonly [number, string] | null | undefined;
  /** 数値として読み取れないときのメッセージ（既定は「数値を入力してください（例: 4.7k・4k7・100n・1e3）。」） */
  bad?: string;
  /** 入力欄の title のうち、範囲より後ろ（操作の説明）を差し替える */
  hint?: string;
  /** ‹ › の読み上げ「R1 を{stepLabel}1 つ上の …」。既定は E 系列「E12 で」、一様「0.1 V」、list なし */
  stepLabel?: string;

  /* ---------- 描画 ---------- */
  /** 入力欄の inputmode（既定 text） */
  inputmode?: 'text' | 'decimal';
}

/** ParamGroup.update で変えられる項目 */
export type ParamPatch = Partial<Omit<ParamDef, 'k' | 'pre' | 'inputmode'>>;

/* ---------- 表記と丸めの部品（定義を作る側で使う） ---------- */

/** 有効数字 s 桁、末尾の 0 は付けない。負は ASCII のハイフンのまま */
export const sigText = (v: number, s: number): string => String(Number(v.toPrecision(s)));

/** 有効数字 s 桁、負はマイナス記号。keep なら末尾の 0 を残す（指数表記になる値を除く） */
export const sigMinus = (v: number, s = 4, keep = false): string => {
  const t = v.toPrecision(s);
  return minus(keep && !t.includes('e') ? t : String(Number(t)));
};

/** 小数点以下 digits 桁に丸め、末尾の 0 は付けない。負はマイナス記号 */
export const fixedMinus = (v: number, digits: number): string => minus(String(Number(v.toFixed(digits))));

/** 整数に丸める。負はマイナス記号 */
export const intMinus = (v: number): string => minus(String(Math.round(v)));

/** 有効数字 3 桁、正は + を付ける。負はマイナス記号 */
export const signedSig3 = (v: number): string => (v > 0 ? `+${sigText(v, 3)}` : sigText(v, 3).replace('-', '−'));

/** 周波数の入力欄の値（有効数字 5 桁、SI 接頭辞つき、単位なし） */
export const hzInput = (v: number): string => {
  const [n, x] = parts(v, '', 5);
  return x ? `${n} ${x}` : n;
};

/** 周波数の単位つきの表記（有効数字 5 桁） */
export const hzText = (v: number): string => fmt(v, 'Hz', 5);

/**
 * 単位なしの表記 num に単位 u を添える ParamFormat。step は短い値（省略時は num）。
 * keepSpace は、u が空でも区切りの空白を残す
 */
export const unitFormat = (
  num: (v: number) => string,
  u: string,
  { step = num, keepSpace = false }: { step?: (v: number) => string; keepSpace?: boolean } = {},
): ParamFormat => ({
  input: num,
  step,
  text: (v) => `${num(v)}${u || keepSpace ? ` ${u}` : ''}`,
});

/** sigMinus で表す unitFormat */
export const sigFormat = (u: string, s = 4, keepSpace = false): ParamFormat =>
  unitFormat((v) => sigMinus(v, s), u, { keepSpace });

/** 刻み step の倍数に丸める（浮動小数の端数は小数点以下 6 桁で落とす） */
export const snapStep = (v: number, step: number): number => Number((Math.round(v / step) * step).toFixed(6));

/** ParamDef.fix: step があれば刻みにそろえ、範囲の外は端にする。NaN はそのまま返す */
export const rangeFix =
  (min: number, max: number, text: (v: number) => string, step?: number) =>
  (v: number): readonly [number, string] => {
    const w = step ? snapStep(v, step) : v;
    if (w < min) return [min, `${text(v)} は範囲外のため下限 ${text(min)} にしました。`];
    if (w > max) return [max, `${text(v)} は範囲外のため上限 ${text(max)} にしました。`];
    return [w, ''];
  };

/** ParamDef.fix: 範囲に丸める。rangeFix と違い、NaN にも理由が付く */
export const clampFix =
  (min: number, max: number, text: (v: number) => string) =>
  (v: number): readonly [number, string] => {
    const w = Math.min(max, Math.max(min, v));
    return [w, w === v ? '' : `${text(v)} は範囲外のため${w === max ? '上限' : '下限'} ${text(w)} にしました。`];
  };

/** 一様な刻みの数値の行。表記は sigFormat で、確定する値は rangeFix */
export function linDef(
  d: Omit<ParamDef, 'list' | 'lin' | 'format' | 'fix' | 'pre'> & {
    step: number;
    big: number;
    s?: number;
    pre?: ParamDef['pre'];
  },
  keepSpace = false,
): ParamDef {
  const f = sigFormat(d.unit, d.s, keepSpace);
  return {
    ...d,
    lin: { step: d.step, big: d.big },
    format: f,
    fix: rangeFix(d.min, d.max, f.text as (v: number) => string, d.step),
    pre: d.pre ?? [],
  };
}
