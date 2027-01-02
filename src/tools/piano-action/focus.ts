/** 整調の行と段階ごとに、目立たせる部品の対応。部品の id は solid-*.ts が build.ts の一覧へ登録する */
import { partOf } from './build';
import type { RegKey } from './params';
import type { Emph } from './scene';
import type { StageId } from './stages';
import { DAMPERS, forDamper } from './world';

const KEY = ['key', 'keytop', 'keyfront', 'keyblack', 'kbutton', 'kbush', 'klead', 'kblock', 'kcush', 'caps'],
  HAMMER = ['shank', 'roller', 'hwood', 'hunder', 'hfelt', 'hstaple'],
  JACK = ['jack', 'jtoe', 'jscrew', 'jbutton', 'jbcloth'],
  REP = ['rep', 'repskin', 'jstop', 'rscrew', 'rbutton'],
  CHECK = ['bcwire', 'bcheck', 'bcfelt', 'bcskin'],
  BUTTON = ['lbutton', 'lcloth', 'lscrew'],
  SPRING = ['spring', 'cord'];
/** ウィッペンの本体のうち、ばねを除いたもの */
const WHIPPEN = ['whip', 'repflange', 'heel', 'spoon', 'rbcloth', 'wp-c', 'wp-j', 'wp-r'];
const DAMPER = [
  ...['dlever', 'dlead', 'dl-c'],
  ...['dblock', 'dbscrew', 'tab', 'db-c', 'dwire', 'dfelt', 'dunder', 'dwood'],
];

/** 整調の行 */
export const REG_PARTS: Record<RegKey, readonly string[]> = {
  dip: [...KEY, 'fpunch', 'ppunch'],
  blow: [...HAMMER, 'string'],
  letoff: [...JACK, ...BUTTON],
  drop: [...REP, 'drop'],
  check: [...CHECK, ...HAMMER],
  spring: [...SPRING, ...REP],
};
/** 段階。空なら、どの部品も薄くしない */
export const STAGE_PARTS: Record<StageId, readonly string[]> = {
  rest: [],
  acc: [...KEY, ...WHIPPEN, ...JACK, ...HAMMER],
  let: [...JACK, ...HAMMER, ...BUTTON],
  hit: [...HAMMER, 'string'],
  hit2: [...HAMMER, ...REP, 'string'],
  block: [...JACK, ...HAMMER, 'string'],
  miss: [...JACK, ...HAMMER],
  jam: [...HAMMER, ...CHECK],
  chk: [...HAMMER, ...CHECK],
  half: [...REP, ...SPRING, ...HAMMER, ...JACK],
  rep: [...JACK, ...HAMMER, ...REP],
  fail: [...JACK, ...REP],
  ret: [...KEY, ...JACK, ...REP, ...DAMPER],
  rest2: [],
};
/** ほかの部品を薄くする濃さ */
const FADE = { reg: 1, stage: 0.6 };

/** 部品の番号のビットの集まり。ダンパーのない鍵では、ダンパーの部品を除く */
function bits(ids: readonly string[], n: number): Uint32Array {
  const o = new Uint32Array(4);
  for (const id of ids) {
    const d = partOf(id);
    if (!d || (n >= DAMPERS && forDamper(d.id, d.body))) continue;
    o[d.no >> 5] |= 1 << (d.no & 31);
  }
  return o;
}
/** 鍵 n で、整調の行 reg か段階 stage のために目立たせる部品。行を先にみる。なければ null */
export function emphOf(n: number, reg: RegKey | null, stage: StageId | null): Emph | null {
  if (reg) return { keep: bits(REG_PARTS[reg], n), n, fade: FADE.reg };
  if (!stage || !STAGE_PARTS[stage].length) return null;
  return { keep: bits(STAGE_PARTS[stage], n), n, fade: FADE.stage };
}
