/**
 * 回路図の部品（配線・抵抗器・コンデンサ・つながる点・記号と値のラベル）を SVG の文字列にする。水晶発振と 555 のページで共有する。
 * 配線と極板は data-n（電圧の名前）で色を、部品の地は両端の電圧のグラデーションで塗る（色は lib/circuit/flow.ts の NetColors）。
 * クラス名と id の接頭辞・つながる点の大きさ・値のラベルの間隔はページごとに違うので、PartsStyle で渡す
 */

/** 図の上の点 */
export type Pt = [number, number];

/** ページごとに違う、クラス名・id の接頭辞と寸法 */
export interface PartsStyle {
  /** クラス名の接頭辞。w（配線）・pl（極板）・b（抵抗器の地）・j（つながる点）がつく */
  cls: string;
  /** グラデーションの id の接頭辞 */
  gid: string;
  /** つながる点の半径 */
  jr: number;
  /** 値のラベルの、記号のラベルからの下がり */
  vy: number;
}

/** 部品の SVG の文字列を作る関数の組を、ページの PartsStyle で作る */
export function schematicParts(o: PartsStyle) {
  const wire = (n: string, d: string) => `<path class="${o.cls}-w" data-n="${n}" d="${d}"/>`;
  const grad = (id: string, x1: number, y1: number, x2: number, y2: number, a: string, b: string) =>
    `<linearGradient id="${o.gid}-${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0" data-n="${a}"/><stop offset="1" data-n="${b}"/></linearGradient>`;
  /** 横の抵抗器（左 a・右 b） */
  const resH = (id: string, x1: number, x2: number, y: number, a: string, b: string) =>
    `${grad(id, x1, y, x2, y, a, b)}<rect class="${o.cls}-b" x="${x1}" y="${y - 6}" width="${x2 - x1}" height="12" fill="url(#${o.gid}-${id})"/>`;
  /** 縦の抵抗器（上 a・下 b） */
  const resV = (id: string, x: number, y1: number, y2: number, a: string, b: string) =>
    `${grad(id, x, y1, x, y2, a, b)}<rect class="${o.cls}-b" x="${x - 6}" y="${y1}" width="12" height="${y2 - y1}" fill="url(#${o.gid}-${id})"/>`;
  /** コンデンサ（上の極板 y・下の極板 y + 8）。極板は各電圧の色、間は電位差のグラデーション */
  const cap = (id: string, x: number, y: number, a: string, b: string) =>
    `${grad(id, x, y, x, y + 8, a, b)}<rect x="${x - 12}" y="${y}" width="24" height="8" fill="url(#${o.gid}-${id})" opacity=".55"/><path class="${o.cls}-w ${o.cls}-pl" data-n="${a}" d="M${x - 13} ${y}H${x + 13}"/><path class="${o.cls}-w ${o.cls}-pl" data-n="${b}" d="M${x - 13} ${y + 8}H${x + 13}"/>`;
  const jn = (...p: Pt[]) => p.map(([x, y]) => `<circle class="${o.cls}-j" cx="${x}" cy="${y}" r="${o.jr}"/>`).join('');
  const sub = (s: string) => `<tspan font-size="9" dy="3">${s}</tspan>`;
  /** 記号と値（値は client.ts が入れる） */
  const lbl = (x: number, y: number, sym: string, id: string, anchor = 'end') =>
    `<text class="s-l" x="${x}" y="${y}" text-anchor="${anchor}">${sym}</text><text class="s-v" id="${id}" x="${x}" y="${y + o.vy}" text-anchor="${anchor}"></text>`;
  return { wire, grad, resH, resV, cap, jn, sub, lbl };
}
