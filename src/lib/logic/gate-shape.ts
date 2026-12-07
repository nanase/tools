/**
 * 論理ゲートの記号（MIL 記号と JIS 記号）の SVG と、その寸法。論理ゲート・カルノー図のページで共有する
 */

export type GateType = 'not' | 'and' | 'or' | 'nand' | 'nor' | 'xor' | 'xnor';

export type SymStyle = 'mil' | 'jis';

/** 出力に反転の丸が付くゲート */
export const NEG: Partial<Record<GateType, true>> = { not: true, nand: true, nor: true, xnor: true };
/** OR の形（背が反る）のゲート */
export const ORT: Partial<Record<GateType, true>> = { or: true, nor: true, xor: true, xnor: true };
export const XT: Partial<Record<GateType, true>> = { xor: true, xnor: true };
/** 入力どうしの間隔 */
export const PITCH = 16;
/** OR の背の反り */
export const BACK = 9;
export const gh = (n: number): number => (n <= 1 ? 28 : Math.max(32, PITCH * n));
export const gw = (t: GateType): number => (t === 'not' ? 32 : XT[t] ? 50 : 44);

const JIS_LB: Record<GateType, string> = {
  and: '&amp;',
  nand: '&amp;',
  or: '≥1',
  nor: '≥1',
  xor: '=1',
  xnor: '=1',
  not: '1',
};
export const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rd = (v: number): number => Math.round(v * 10) / 10;

/** ゲート 1 個の記号（原点は左端・中央）。n は入力の数 */
export function gateShape(t: GateType, n: number, style: SymStyle): string {
  const h = gh(n),
    h2 = h / 2,
    W = gw(t);
  let s = '';
  if (style === 'jis') {
    s += `<rect class="gb" x="0" y="${-h2}" width="${W}" height="${h}"/><text class="lg-gl" x="${W / 2}" y="5" text-anchor="middle">${JIS_LB[t]}</text>`;
  } else if (t === 'and' || t === 'nand') {
    s += `<path class="gb" d="M0 ${-h2}H${W - h2}A${h2} ${h2} 0 0 1 ${W - h2} ${h2}H0Z"/>`;
  } else if (ORT[t]) {
    const ox = XT[t] ? 6 : 0,
      w = 44;
    s += `<path class="gb" d="M${ox} ${-h2}Q${rd(ox + w * 0.58)} ${-h2} ${ox + w} 0Q${rd(ox + w * 0.58)} ${h2} ${ox} ${h2}Q${ox + BACK} 0 ${ox} ${-h2}Z"/>`;
    if (XT[t]) s += `<path class="gb2" d="M0 ${-h2}Q${BACK} 0 0 ${h2}"/>`;
  } else s += `<path class="gb" d="M0 -14L${W} 0L0 14Z"/>`;
  if (NEG[t]) s += `<circle class="gb" cx="${W + 3.5}" cy="0" r="3.5"/>`;
  return s;
}
