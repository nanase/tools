/** 受信の様子の数値（絵の左上の並び） */
import { minus } from '@lib/num/format';
import { $, setText } from '@lib/ui/dom';
import { echoQuality, GRADES, gradeOf, intfQuality } from './quality';
import type { Ray, Reading } from './reception';
import type { Setup } from './scenes';

/** この SINAD を下回る反射波・混信は、警告の色にする [dB] */
const BAD = 30;
/** FM のしきい値。これより低い CNR は警告の色にする [dB] */
const THRESHOLD = 10;

const whole = (v: number) => minus(String(Math.round(v) || 0));
const warn = (id: string, on: boolean) => $(id).classList.toggle('w', on);

/** 強さの差。null は出さない */
function relative(id: string, v: number | null, bad: boolean): void {
  const r = v === null ? 0 : Math.round(v);
  setText(id, v === null ? '–' : String(Math.abs(r)));
  setText(`${id}u`, v === null ? '' : !r ? 'dB 同じ' : r < 0 ? 'dB 弱い' : 'dB 強い');
  warn(id, v !== null && bad);
}

/**
 * 反射波のうち最も強いものの、直接波（山の陰では回り込んだ電波）と比べた強さ [dB]。なければ null。
 * bad は、最も強い経路とその次の経路の組み合わせで音が悪くなること。どちらが反射波でも同じ
 */
export function echoOf({ rays, best }: Pick<Reading, 'rays' | 'best'>): { db: number; bad: boolean } | null {
  const top = (list: readonly Ray[]) => list.reduce<Ray | null>((m, p) => (m && m.R >= p.R ? m : p), null),
    echo = top(rays.slice(1)),
    next = top(rays.filter((p) => p !== best));
  if (!echo || !next || echo.R <= best.R - 40) return null;
  return { db: echo.R - rays[0].R, bad: echoQuality(next.R - best.R, Math.abs(next.us - best.us)) < BAD };
}

export function showReading(s: Setup, o: Reading): void {
  setText('#fr-r-n', o.own ? 'B 局' : 'A 局');
  $('#fr-r-n').classList.toggle('b', o.own);
  setText('#fr-r-e', minus(Number(o.shownE.toFixed(1)).toFixed(1)));
  setText('#fr-r-c', whole(o.shownCnr));
  warn('#fr-r-c', o.shownCnr < THRESHOLD);

  const echo = o.own ? null : echoOf(o);
  relative('#fr-r-r', echo?.db ?? null, !!echo?.bad);

  const other = o.b ? (o.own ? -o.b.du : o.b.du) : Number.NEGATIVE_INFINITY,
    mode = s.mode === 'mono' || !s.stereo ? 'mono' : s.mode;
  relative('#fr-r-i', other > -60 ? other : null, !!o.b && intfQuality(mode, -other, s.tx2.off / 1000) < BAD);
}

export function showSinad(v: number | null): void {
  const grade = v === null ? null : gradeOf(v);
  setText('#fr-r-s', v === null ? '–' : whole(v));
  setText('#fr-r-g', grade === null ? '' : GRADES[grade]);
  warn('#fr-r-s', grade === 2);
  warn('#fr-r-g', grade === 2);
}

/** ステレオのランプ。パイロット信号に同期し、左右を分けて出している */
export function showStereo({ lock, blend }: { lock: number; blend: number }): void {
  $('#fr-r-st').classList.toggle('on', lock > 0.5 && blend > 0.25);
}
