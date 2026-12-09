import { mod, P } from '../draw';

export const loop = 3.6;

/* ホワイトバランス: 光（▼・電球）は止めたまま、カメラの設定（△）が青い側から 1 段ずつ寄る。重なると左の紙が白になる */
export function art(t: number): string {
  const pos = [4, 4, 3, 3, 2, 2, 1, 1, 1, 1, 1, 1],
    si = pos[Math.floor((mod(t, 3.6) / 3.6) * 12)] as number,
    paper = si >= 4 ? 'w0' : si >= 2 ? 'w1' : 'w2',
    x0 = 44,
    bw = 14,
    lx = x0 + 1.5 * bw,
    sx = x0 + (si + 0.5) * bw;
  let s = `<rect class="${paper}" x="8" y="9" width="26" height="30" rx="2"/><rect class="c t" x="8" y="9" width="26" height="30" rx="2"/>`;
  for (let i = 0; i < 5; i++) s += `<rect class="w${i}" x="${x0 + i * bw}" y="19" width="${bw}" height="10"/>`;
  return `${s}<rect class="c t" x="${x0}" y="19" width="${bw * 5}" height="10"/>${P('fc', `M${lx} 17L${lx - 4.5} 10H${lx + 4.5}Z`)}${P('c', `M${sx} 31L${sx - 4.5} 38H${sx + 4.5}Z`)}`;
}
