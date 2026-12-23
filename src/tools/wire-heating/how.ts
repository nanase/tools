/**
 * 発熱のしくみ（電線の図は how-art.ts、グラフの 2 段はここ）: [見出し, 小さな図（SVG）, 1 行の説明, 押したときの動きの 1 周の秒数]。押すと動く部品には wh-k-* を付ける
 * （動きは style.css の keyframes、決まりは styles/how.css）
 */
import { ART } from './how-art';

const s = (inner: string) => `<svg class="wh-mini" viewBox="0 0 150 66" aria-hidden="true">${inner}</svg>`;
const T = (x: number, y: number, t: string, c = '') => `<text${c ? ` class="${c}"` : ''} x="${x}" y="${y}">${t}</text>`;
/** 始めから順に引かれる線（長さを 1 にして破線で隠す） */
const draw = (c: string, d: string) => `<path class="${c} wh-k-draw" pathLength="1" d="${d}"/>`;
export const HOW: readonly (readonly [string, string, string, number])[] = [
  ['ジュール熱', ART.joule, '抵抗に電流が流れると、1 秒あたりに出る熱は電流の 2 乗と抵抗に比例します。', 4],
  [
    '温度で増える抵抗',
    s(`<path class="k t" d="M14 56H140M14 56V8"/>${draw('h', 'M18 48L136 18')}${T(130, 50, 'T')}${T(24, 16, 'R')}`),
    '電流が同じなら、線が熱くなるほど抵抗が増えて発熱も増えます。',
    4,
  ],
  ['表皮効果', ART.skin, '交流では周波数が高いほど電流が表面へ集中し、中ほどにはあまり流れません。', 4],
  ['対流', ART.conv, '線で温まった空気が上へ昇って表面から熱を運び去ります。', 4],
  ['放射', ART.rad, '線の表面から赤外線で熱が出て、その量は高温ほど急に増えます。', 4],
  ['端子への伝導', ART.cond, '熱は線を伝わって端子へも逃げるので、短い線ほど冷えやすくなります。', 4],
  [
    '熱の釣り合い',
    s(
      `<path class="k t" d="M14 56H140M14 56V8"/>${draw('h wh-k-time', 'M16 54C40 20 70 16 138 15')}<path class="k dd t" d="M14 15H140"/>${T(120, 28, '定常', 'wh-k-late')}${T(24, 28, 'T')}${T(130, 50, 't')}`,
    ),
    '線の温度は発熱と放熱が等しくなる温度まで上がって一定になります。',
    4,
  ],
  ['基板への広がり', ART.board, '銅箔の熱は基板へ広がって両面から逃げていきます。', 4],
  ['溶断', ART.fuse, '線のいちばん熱い所が融点に達すると、そこで線が溶けて切れます。', 4.5],
];
