/** 送る電圧のつまみの溝。今の条件で電圧だけを変えたときの損失を、左から右へ塗る */
import type { Line } from './grid';
import { tint } from './show';

/** 溝を塗る点の数。両端を含めると 1 つ多い */
const STEPS = 48;
/** つまみの幅の分だけ、溝の端から内側にずらす */
const at = (u: number): string => `calc(8px + (100% - 16px) * ${u.toFixed(4)})`;
const HATCH = 'repeating-linear-gradient(120deg,#000a 0 3px,#0000 3px 8px)';

export interface Track {
  dc: boolean;
  /** 位置 u（0〜1）の電圧で送ったときの計算。電圧を変えられないときは null */
  line: ((u: number) => Line) | null;
}
/** 交流の損失が最小になる位置。右の端まで減り続けるときと、損失が大きすぎるときは null */
export function lowest(rs: readonly Line[]): number | null {
  const from = rs.findIndex((r) => r.enough);
  if (from < 0) return null;
  let m = from;
  for (let i = from; i < rs.length; i++) if (rs[i].lost < rs[m].lost) m = i;
  const end = rs[rs.length - 1];
  return m < rs.length - 1 && rs[m].lost < 0.5 && end.lost > rs[m].lost * 1.1 ? m / (rs.length - 1) : null;
}
/** 溝の HTML。比べるときは、上に交流、下に直流を塗る。short は電力が足りない範囲があるか、best は最小のマークを出したか */
export function drawTrack(ts: readonly Track[]): { html: string; short: boolean; best: boolean } {
  let short = false,
    best: number | null = null;
  const rows = ts.map(({ dc, line }, k) => {
    const place = `top:${(k * 100) / ts.length}%;height:${100 / ts.length}%`;
    if (!line) return `<span class="pwr-fix" style="${place}"></span>`;
    const rs = Array.from({ length: STEPS + 1 }, (_, i) => line(i / STEPS)),
      from = rs.findIndex((r) => r.enough),
      to = from < 0 ? '100%' : from ? at(from / STEPS) : '';
    if (to) short = true;
    if (!dc) best = lowest(rs);
    /* 色だけに頼らず、電力が足りない範囲には斜めの線を入れる */
    const mask = to ? `${HATCH} 0 0/${to} 100% no-repeat,` : '',
      stops = rs.map((r, i) => `${tint(r.enough ? r.lost : 1)} ${at(i / STEPS)}`).join(',');
    return `<span style="${place};background:${mask}linear-gradient(90deg,${stops})"></span>`;
  });
  const mark = best === null ? '' : `<u style="left:${at(best)}"></u>`;
  return { html: rows.join('') + mark, short, best: best !== null };
}
