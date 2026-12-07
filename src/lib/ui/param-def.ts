import type { Series } from '../num/eseries';
import type { Unit } from '../num/parse';

/** 一様な刻み。Shift・PgUp/PgDn で big ずつ */
export interface Lin {
  step: number;
  big: number;
  /** 使わない（目盛りをなくした。2026-10-07） */
  major?: number;
  /** 使わない（目盛りをなくした。2026-10-07） */
  minor?: number;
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
  /** 使わない（目盛りの数字をなくした。2026-10-07） */
  tk?: [number, string][];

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
  /** 受け付ける値。pos: 正（既定）、nonneg: 0 以上、any: 負も可（入力の符号を読む） */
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
  /** 読めないときのメッセージ（既定は「読めない値です（例 4.7k・4k7・100n・1e3）」） */
  bad?: string;
  /** 入力欄の title のうち、範囲より後ろ（操作の説明）を差し替える */
  hint?: string;
  /** ‹ › の読み上げ「R1 を{stepLabel}1 つ上の …」。既定は E 系列「E12 で」、一様「0.1 V」、list なし */
  stepLabel?: string;

  /* ---------- 描画 ---------- */
  /** 使わない（欄そのものがスライダになった。2026-10-07） */
  slider?: boolean;
  /** 入力欄の inputmode（既定 text） */
  inputmode?: 'text' | 'decimal';
}

/** ParamGroup.update で変えられる項目 */
export type ParamPatch = Partial<Omit<ParamDef, 'k' | 'pre' | 'slider' | 'inputmode'>>;
