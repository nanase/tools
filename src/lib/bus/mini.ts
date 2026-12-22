/** 「しくみ」の小さな図（ビルド時に SVG にする）の部品。1 文字が 1 単位の時間で、'1' が High */

/** 1 本の線の path の d。u は 1 文字の幅、h は High と Low の高さの差、y0 は High の y */
export function stepPath(s: string, y0: number, u: number, h: number): string {
  let d = '';
  for (let k = 0; k < s.length; k++) {
    const x = 4 + k * u,
      y = y0 + (s[k] === '1' ? 0 : h);
    d += `${k ? 'L' : 'M'}${x} ${y}L${x + u} ${y}`;
  }
  return d;
}

/** しくみの小さな図の幅。どの図も同じ幅にして、線の太さと文字の大きさをそろえる */
const MINI_W = 152;
/** 幅 w・高さ h に描いた中身を、同じ幅の図の中央に置く */
export function miniSvg(cls: string, w: number, h: number, body: string): string {
  const dx = (MINI_W - w) / 2;
  return `<svg class="${cls}" viewBox="0 0 ${MINI_W} ${h}" aria-hidden="true">${dx ? `<g transform="translate(${dx} 0)">${body}</g>` : body}</svg>`;
}
