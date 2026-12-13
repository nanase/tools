/**
 * 候補の探し方と、最良の候補の選び方。書き出しと測り方（measure）は呼び出し側が渡すので、
 * Worker・メインスレッド・テストで同じ順に探す。
 *
 * 探す順（早いうちに良い候補が出るように、軽いものから）
 * 1. 可逆の PNG を、使える色の型ごとに 1 つずつ（行ごとのフィルタ、圧縮レベル 6）
 * 2. JPEG の品質を、色差の間引き 4:2:0 と 4:4:4 のそれぞれで二分探索（下限を満たす最も低い品質）
 * 3. WebP の品質を二分探索（書き出せるときだけ）
 * 4. 減色した PNG を 256 色から半分ずつ減らし、下限を割ったらやめる
 * 5. 最も小さい可逆の PNG と減色の PNG で、5 種のフィルタと行ごとの選択を圧縮レベル 9 で試す
 */
import { FILTER_NAMES, type FilterMode } from '@lib/imgfmt/png/filter';
import type { ColorType } from '@lib/imgfmt/png/png';
import type { Info } from './metrics';
import { paletteDepth } from './metrics';
import type { FormatSel, Kind } from './params';

export type Sub = '420' | '444';
/** 候補の書き出し方 */
export type Spec =
  | { f: 'png'; ct: ColorType; depth: 1 | 2 | 4 | 8; filter: FilterMode; level: number }
  | { f: 'pq'; colors: number; filter: FilterMode; level: number }
  | { f: 'jpeg'; q: number; sub: Sub }
  | { f: 'webp'; q: number };

/** 測った候補（バイト列を除く） */
export interface Meta {
  key: string;
  spec: Spec;
  size: number;
  psnrRgb: number;
  psnrY: number;
  /** チャンネルの差の絶対値の最大 */
  maxErr: number;
}
/** 測った候補 */
export interface Cand extends Meta {
  bytes: Uint8Array;
}

export const keyOf = (s: Spec): string => {
  switch (s.f) {
    case 'png':
      return `png:${s.ct}:${s.depth}:${s.filter}:${s.level}`;
    case 'pq':
      return `pq:${s.colors}:${s.filter}:${s.level}`;
    case 'jpeg':
      return `jpeg:${s.q}:${s.sub}`;
    case 'webp':
      return `webp:${s.q}`;
  }
};

/** 形式の表示名 */
export const formatName = (s: Spec): string => (s.f === 'jpeg' ? 'JPEG' : s.f === 'webp' ? 'WebP' : 'PNG');
export const mimeOf = (s: Spec): string =>
  s.f === 'jpeg' ? 'image/jpeg' : s.f === 'webp' ? 'image/webp' : 'image/png';
export const extOf = (s: Spec): string => (s.f === 'jpeg' ? 'jpg' : s.f === 'webp' ? 'webp' : 'png');

const CT_NAME: Record<ColorType, string> = { 0: 'グレー', 2: 'RGB', 3: 'パレット', 4: 'グレーと α', 6: 'RGBA' };
const SUB_NAME: Record<Sub, string> = { '420': '4:2:0', '444': '4:4:4' };
const filterName = (f: FilterMode): string => (f === 'adaptive' ? '行ごと' : FILTER_NAMES[f]);

/** 設定の表示（表の「設定」の欄と計算結果） */
export function labelOf(s: Spec): string {
  switch (s.f) {
    case 'png':
      return `${CT_NAME[s.ct]}${s.depth < 8 ? ` ${s.depth} bit` : ''} · ${filterName(s.filter)} · レベル ${s.level}`;
    case 'pq':
      return `${s.colors} 色に減色 · ${filterName(s.filter)} · レベル ${s.level}`;
    case 'jpeg':
      return `品質 ${s.q} · ${SUB_NAME[s.sub]}`;
    case 'webp':
      return `品質 ${s.q}`;
  }
}

/** 保存するファイル名の後ろに付ける設定 */
export function fileTag(s: Spec): string {
  switch (s.f) {
    case 'png':
      return 'lossless';
    case 'pq':
      return `${s.colors}c`;
    case 'jpeg':
      return `q${s.q}-${s.sub}`;
    case 'webp':
      return `q${s.q}`;
  }
}

/* ---------- 選び方 ---------- */

export interface PickOpts {
  formats: FormatSel;
  /** 減色した PNG を候補に入れる */
  quant: boolean;
  limit: number;
  kind: Kind;
}

export const psnrOf = (m: Meta, kind: Kind): number => (kind === 'y' ? m.psnrY : m.psnrRgb);

/** 今の設定で候補に入れる形式か */
export function allowed(s: Spec, o: Pick<PickOpts, 'formats' | 'quant'>): boolean {
  if (s.f === 'pq' && !o.quant) return false;
  switch (o.formats) {
    case 'auto':
      return true;
    case 'jpeg':
      return s.f === 'jpeg';
    case 'png':
      return s.f === 'png' || s.f === 'pq';
    case 'webp':
      return s.f === 'webp';
  }
}

/**
 * 最良の候補: 下限以上の候補のうち最も小さいもの（同じ大きさなら PSNR の高いもの）。
 * 下限に届く候補がなければ、PSNR の最も高いもの（同じなら小さいもの）を under: true で返す
 */
export function pick<M extends Meta>(cands: Iterable<M>, o: PickOpts): { best: M | null; under: boolean } {
  let ok: M | null = null,
    top: M | null = null;
  for (const c of cands) {
    if (!allowed(c.spec, o)) continue;
    const p = psnrOf(c, o.kind);
    if (p >= o.limit && (!ok || c.size < ok.size || (c.size === ok.size && p > psnrOf(ok, o.kind)))) ok = c;
    if (!top || p > psnrOf(top, o.kind) || (p === psnrOf(top, o.kind) && c.size < top.size)) top = c;
  }
  return ok ? { best: ok, under: false } : { best: top, under: top !== null };
}

/* ---------- 探し方 ---------- */

/** 可逆の PNG で試す色の型と深度（使える見込みの高い順）。使えないものは measure が null を返す */
export function losslessModes(info: Info): { ct: ColorType; depth: 1 | 2 | 4 | 8 }[] {
  const m: { ct: ColorType; depth: 1 | 2 | 4 | 8 }[] = [];
  if (info.colors <= 256) m.push({ ct: 3, depth: paletteDepth(info.colors) });
  if (info.gray) {
    if (info.opaque || info.binaryAlpha) m.push({ ct: 0, depth: info.grayDepth });
    if (!info.opaque) m.push({ ct: 4, depth: 8 });
  } else {
    if (info.opaque || info.binaryAlpha) m.push({ ct: 2, depth: 8 });
    if (!info.opaque) m.push({ ct: 6, depth: 8 });
  }
  return m;
}

export interface SearchOpts extends PickOpts {
  info: Info;
  /** WebP を書き出せる */
  webp: boolean;
}

export interface SearchIO {
  /** 書き出して測る。使えない組み合わせ（色の型が合わないなど）は null。すでに測った候補は呼び出し側が覚えて返す */
  measure: (s: Spec) => Promise<Meta | null>;
  /** 試した数と、全体の見込みの数 */
  progress?: (done: number, total: number) => void;
  /** true を返したら、次の候補を試さずに終える */
  stopped?: () => boolean;
}

const FILTERS: readonly FilterMode[] = [0, 1, 2, 3, 4, 'adaptive'];
const QUANT_COLORS = [256, 128, 64, 32, 16, 8, 4, 2];
/** 二分探索 1 回で試す数の見込み（品質 100 と、1〜100 の二分） */
const BISECT_EST = 8;

/** 探す。終わるか止められるまで、見つけた候補を measure を通して返す */
export async function search(io: SearchIO, o: SearchOpts): Promise<void> {
  const usePng = o.formats === 'auto' || o.formats === 'png',
    useJpeg = o.formats === 'auto' || o.formats === 'jpeg',
    useWebp = (o.formats === 'auto' || o.formats === 'webp') && o.webp,
    useQuant = usePng && o.quant && o.info.colors > 256,
    modes = usePng ? losslessModes(o.info) : [];
  /* 段ごとの試す数の見込み。段を終えたら実際の数に置き換える */
  const est = [
    modes.length,
    useJpeg ? BISECT_EST * 2 : 0,
    useWebp ? BISECT_EST : 0,
    useQuant ? QUANT_COLORS.length : 0,
    (usePng ? FILTERS.length : 0) + (useQuant ? FILTERS.length : 0),
  ];
  let stage = 0,
    inStage = 0,
    done = 0;
  const total = () => done + Math.max(0, est[stage] - inStage) + est.slice(stage + 1).reduce((a, b) => a + b, 0);
  const endStage = () => {
    est[stage] = inStage;
    stage++;
    inStage = 0;
  };
  const halt = () => io.stopped?.() ?? false;
  const get = async (s: Spec): Promise<Meta | null> => {
    const m = await io.measure(s);
    done++;
    inStage++;
    io.progress?.(done, total());
    return m;
  };
  const pass = (m: Meta | null): m is Meta => m !== null && psnrOf(m, o.kind) >= o.limit;
  io.progress?.(0, total());

  /* 1. 可逆の PNG */
  const lossless: Meta[] = [];
  for (const { ct, depth } of modes) {
    if (halt()) return;
    const m = await get({ f: 'png', ct, depth, filter: 'adaptive', level: 6 });
    if (m) lossless.push(m);
  }
  endStage();

  /* 2・3. 品質の二分探索: 下限を満たす最も低い品質（品質を上げると PSNR も上がるとみなす） */
  const bisect = async (make: (q: number) => Spec): Promise<void> => {
    if (halt() || !pass(await get(make(100)))) return;
    let lo = 0,
      hi = 100;
    while (hi - lo > 1) {
      if (halt()) return;
      const mid = (lo + hi) >> 1;
      if (pass(await get(make(mid)))) hi = mid;
      else lo = mid;
    }
  };
  if (useJpeg) for (const sub of ['420', '444'] as const) await bisect((q) => ({ f: 'jpeg', q, sub }));
  if (halt()) return;
  endStage();
  if (useWebp) await bisect((q) => ({ f: 'webp', q }));
  if (halt()) return;
  endStage();

  /* 4. 減色: 色を減らすほど PSNR は下がるので、下限を割ったらやめる */
  let quant: Meta | null = null;
  if (useQuant)
    for (const colors of QUANT_COLORS) {
      if (halt()) return;
      const m = await get({ f: 'pq', colors, filter: 0, level: 6 });
      if (!pass(m)) break;
      quant = m;
    }
  endStage();

  /* 5. フィルタと圧縮レベル 9 */
  const smallest = lossless.reduce<Meta | null>((a, b) => (!a || b.size < a.size ? b : a), null);
  if (smallest?.spec.f === 'png') {
    const { ct, depth } = smallest.spec;
    for (const filter of FILTERS) {
      if (halt()) return;
      await get({ f: 'png', ct, depth, filter, level: 9 });
    }
  }
  if (quant?.spec.f === 'pq') {
    const { colors } = quant.spec;
    for (const filter of FILTERS) {
      if (halt()) return;
      await get({ f: 'pq', colors, filter, level: 9 });
    }
  }
  endStage();
  io.progress?.(done, done);
}
