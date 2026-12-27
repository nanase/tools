import { P, r1 } from '../draw';
import { fanPath } from '../shared/jjy-fan';

/** 1 周は 14 s と長いので 2 s で区切る。絵がとびとびに変わるので、余りへ移ったときの飛びは目立たない */
export const loop = 2;

/* JJY: 秒の扇と、1・0・マーカで塗り分けたタイムコード。扇はページと同じく、
     偶数の秒で 12 時から時計回りに開き、奇数の秒で同じ向きに閉じる。今の秒の囲みが進む */
export function art(t: number): string {
  const u = t + 0.55,
    sec = Math.floor(u),
    fan = fanPath(u * 1000);
  let s = `<g transform="translate(16 24) scale(1.1)"><circle class="c" r="9"/>${fan ? `<path class="fa" d="${fan}"/>` : ''}</g>`;
  const C = 'P0110100M01001';
  for (let i = 0; i < C.length; i++) {
    const x = 33 + i * 6,
      c = C[i];
    if (c === 'P' || c === 'M')
      s +=
        `<rect class="c t" x="${x + 0.5}" y="11.5" width="3" height="25"/>` +
        P('c t', `M${x} 19L${x + 4} 15M${x} 27L${x + 4} 23M${x} 35L${x + 4} 31`);
    else s += `<rect class="${c === '1' ? 'fa' : 'fb'}" x="${x}" y="11" width="4" height="26"/>`;
    if (i === sec % C.length) s += `<rect class="c" x="${r1(x - 1.6)}" y="8" width="7.2" height="32" rx="1"/>`;
  }
  return s;
}
