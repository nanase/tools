import { mod, P, r1 } from '../draw';

export const loop = 3;

/* オルガンの正面: 中央と左右の塔に太い管、その間に細い管が並び、下に 2 段の手鍵盤がある。
   押した鍵を青、鳴る管を黄で示す。和音は I–IV–V–I（ドミソ・ドファラ・シレソ・ドミソ）を 0.75 秒ずつ */
interface Pipe {
  x: number;
  w: number;
  y: number;
}
const PIPES: Pipe[] = (() => {
  const out: Pipe[] = [],
    W3 = [4, 1, 4],
    row = (x: number, w: number, g: number, ys: number[]): void => {
      for (const [i, y] of ys.entries()) out.push({ x: x + i * (w + g), w, y });
    };
  row(
    5,
    5,
    1.2,
    W3.map((v) => v + 5),
  );
  row(24.4, 3.2, 1.1, [9, 11, 13, 15, 13, 11]);
  row(
    50.7,
    5.4,
    1.2,
    W3.map((v) => v + 2),
  );
  row(71.2, 3.2, 1.1, [11, 13, 15, 13, 11, 9]);
  row(
    97.6,
    5,
    1.2,
    W3.map((v) => v + 5),
  );
  return out;
})();
const YB = 25;
const pipe = ({ x, w, y }: Pipe): string =>
  `M${r1(x)} ${YB - 2}V${y}h${w}V${YB - 2}L${r1(x + w * 0.7)} ${YB + 3}h${r1(-w * 0.4)}Z`;
/** 和音ごとの白鍵（左端のファからの番号）と、鳴る管の番号（低い音ほど長い管） */
const CH = [
  { k: [4, 6, 8], p: [1, 8, 15] },
  { k: [4, 7, 9], p: [1, 12, 6] },
  { k: [3, 5, 8], p: [10, 3, 15] },
  { k: [4, 6, 8], p: [1, 8, 15] },
];
export function art(t: number): string {
  const { k, p } = CH[Math.floor(mod(t, loop) / 0.75 + 1e-9) % 4];
  const off = PIPES.filter((_, i) => !p.includes(i)),
    on = p.map((i) => PIPES[i]);
  const mouth = PIPES.map(({ x, w }) => `M${r1(x + w * 0.2)} ${YB - 2}h${r1(w * 0.6)}v-2.4h${r1(-w * 0.6)}Z`).join('');
  const KX = 27,
    KW = 4.4,
    NK = 15;
  let wk = '',
    bk = '',
    pr = '';
  for (const y of [30.5, 37.5]) {
    for (let i = 1; i < NK; i++) {
      wk += `M${r1(KX + i * KW)} ${y}v7`;
      if ([1, 2, 3, 5, 6].includes(i % 7)) bk += `M${r1(KX + i * KW - 1.2)} ${y}h2.4v4h-2.4Z`;
    }
  }
  for (const i of k) pr += `M${r1(KX + i * KW)} 37.5h${KW}v7h${-KW}Z`;
  return (
    P('fc', off.map(pipe).join('')) +
    P('fa', on.map(pipe).join('')) +
    P('hd', mouth) +
    P('c', 'M4 45V28.6M116 45V28.6M4 28.6H116') +
    `<g opacity=".35">${P('fc', `M5 29.5H${KX - 1}V45H5ZM${KX + NK * KW + 1} 29.5H115V45H${KX + NK * KW + 1}Z`)}</g>` +
    P('fb', pr) +
    P('c t', wk) +
    P('fc', bk) +
    P('c', `M${KX} 30.5h${NK * KW}v14h${-NK * KW}ZM${KX} 37.5h${NK * KW}`)
  );
}
