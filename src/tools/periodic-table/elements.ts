/**
 * 元素の並び: 発見済みの 118 元素と、拡張周期表に置く未発見の 50 元素（119〜168 番）
 */
import { type AnyElem, ELEMENT_DATA, type Elem, GHOST_DATA, type Ghost, placeOf, sysSym } from './data';
import { tBoil, tMelt } from './phase';

/**
 * 融点・沸点（1 atm）を、状態の判定と同じ曲線の値にそろえる。一覧の値と 0.005 K より離れていれば置き換え、元の値を mOrig・bpOrig に残す。
 * ヘリウムの沸点はモデルの 1 atm の沸点。1 atm で昇華する元素（炭素・ヒ素）はそのまま
 */
export function alignMeltBoil(e: Elem): void {
  const ph = e.ph;
  if (ph.kind === 'he') {
    e.bp = ph.tb ?? e.bp;
    return;
  }
  if (ph.kind !== 'std' || e.sb) return;
  const tm = tMelt(ph, 1),
    tb = tBoil(ph, 1);
  if (e.m != null && tm != null && Math.abs(tm - e.m) > 0.005) {
    e.mOrig = e.m;
    e.m = +tm.toFixed(3);
  }
  if (e.bp != null && tb != null && Math.abs(tb - e.bp) > 0.005) {
    e.bpOrig = e.bp;
    e.bp = +tb.toFixed(3);
  }
}

/** 発見済みの元素（原子番号の順） */
export const REAL: readonly Elem[] = ELEMENT_DATA.map((d) => {
  const e: Elem = {
    ...d,
    ph: d.ph,
    ...placeOf(d.z),
    s: d.s,
    ghost: false,
    wn: Number.parseFloat(d.w.replace(/[[\]]/g, '')),
  };
  alignMeltBoil(e);
  return e;
});

/** 未発見の元素（119〜168 番） */
export const GHOSTS: readonly Ghost[] = Array.from({ length: 50 }, (_, i) => {
  const z = 119 + i;
  return { ...GHOST_DATA[z], ...placeOf(z), s: sysSym(z), ghost: true };
});

export const ALL: readonly AnyElem[] = [...REAL, ...GHOSTS];
const BY_Z = new Map<number, AnyElem>(ALL.map((e) => [e.z, e]));
/** 原子番号で引く */
export function byZ(z: number): AnyElem {
  const e = BY_Z.get(z);
  if (!e) throw new Error(`元素がない: ${z}`);
  return e;
}
/** 発見済みの元素を原子番号で引く */
export function realZ(z: number): Elem {
  const e = byZ(z);
  if (e.ghost) throw new Error(`未発見の元素: ${z}`);
  return e;
}
/** 元素記号で引く（テストと場面の名前で使う） */
export function bySym(s: string): Elem {
  const e = REAL.find((x) => x.s === s);
  if (!e) throw new Error(`元素がない: ${s}`);
  return e;
}
/** 電子配置（殻の数を数えるときに [貴ガス] を展開する） */
export const cfgOf = (z: number): string => byZ(z).c;
