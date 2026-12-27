import { gbDot, mod, P } from '../draw';

/* ブロックプログラム「音の橋」（Codex の案、2026-12-18）。上に目標の 4 拍、下に 6 つのブロック。
 * 開始 → ド → ミ → 分かれ目（左、右）→ ソ → 終了。ミだけを 2 回鳴らす。
 * 1 拍を 4 分割し、ミの後半は分かれ目に使う。ソの半拍後に旗に着く。 */
const route = [1, 1, 1, 1, 2, 2, 3, 3, 2, 2, 3, 3, 4, 4];
const colors = ['', 's0', 's3', '', 's4', ''];
const xs = [11, 30, 49, 69, 89, 108];
/* 時間は ms。旗で 650 ms 静止し、300 ms で開始に戻る。 */
const tick = 150;
const goal = route.length * tick;
const fade = goal + 650;
const start = fade + 300;
const period = start + tick;
export const loop = period / 1000;

/* 音の色は線用の class なので、平行な線を重ねてブロックの面を薄く塗る。 */
const face = Array.from({ length: 11 }, (_, j) => {
  const y = j - 5,
    w = Math.abs(y) === 5 ? 4 : 5;
  return `M-${w} ${y}H${w}`;
}).join('');

function score(count: number, opacity: number): string {
  let grid = '',
    dots = '',
    s = '';
  [1, 2, 2, 4].forEach((tile, i) => {
    const x = 24 + 24 * i,
      y = tile === 1 ? 20 : tile === 2 ? 13.25 : 6.5,
      color = colors[tile];
    for (const row of [6.5, 13.25, 20]) {
      if (row !== y) grid += `<rect class="fc" x="${x - 10}" y="${row - 3}" width="20" height="6" rx="2"/>`;
    }
    s += `<rect class="${color} t" x="${x - 10}" y="${y - 3}" width="20" height="6" rx="2"/>`;
    /* 小さな円の線で中心まで塗り、目標の囲みと色をそろえる。 */
    if (i < count) dots += gbDot(color, x, y, 0.8);
  });
  return `<g opacity=".15">${grid}</g>${s}<g opacity="${opacity}">${dots}</g>`;
}

function fork(right: boolean, live: boolean): string {
  /* 大矢印は次の向き。通過中だけ、反対側（今回の出口）に橙の三角を出す。 */
  let s = P('c', right ? 'M-4-2H4M1-5L4-2L1 1' : 'M4-2H-4M-1-5L-4-2L-1 1');
  s += P(right ? 'c t' : 'fc', 'M-1.5 2.5L-5 4.5L-1.5 6.5Z');
  s += P(right ? 'fc' : 'c t', 'M1.5 2.5L5 4.5L1.5 6.5Z');
  if (live) s += P('ka', right ? 'M-8-3L-12 0L-8 3Z' : 'M8-3L12 0L8 3Z');
  return s;
}

export function art(t: number): string {
  const ms = mod(Math.floor(t * 1000 + 1e-7) + 6 * tick, period),
    step = Math.floor(ms / tick),
    active = ms >= start ? 0 : ms >= goal ? 5 : route[step],
    back = Math.max(0, Math.min(1, (ms - fade) / (start - fade)));
  let s = score(active === 0 ? 0 : Math.min(4, 1 + Math.floor(step / 4)), 1 - back);
  xs.forEach((x, i) => {
    const on = i === active,
      color = colors[i];
    s += `<g transform="translate(${x} 35)">`;
    const frame = i === 0 ? back : on ? 1 - back : 0;
    if (frame) s += `<rect class="kr" opacity="${frame}" x="-9.5" y="-9.5" width="19" height="19" rx="5"/>`;
    if (i === 3) {
      s += '<rect class="c t" x="-7.5" y="-8" width="15" height="16" rx="3"/>';
      s += fork(step >= 6 && step < 10, on);
    } else {
      s += `<rect class="${color || 'c t'}" x="-6.5" y="-6.5" width="13" height="13" rx="3"/>`;
      if (color) {
        s += P(color, face, ' opacity=".24"');
        s += P(on ? 'ka' : 'fc', 'M0-3.5L4.5 0L0 3.5Z');
      } else if (i === 0) {
        s += gbDot('b', 0, 0, 3.8) + gbDot('fb', 0, 0, 1.6) + P('fc', 'M7.5-3L11.5 0L7.5 3Z');
      } else {
        s += P(on ? 'kr t' : 'c t', 'M-4.5 5V-4.5h9v6h-9');
        s += P(on ? 'ka' : 'fc', 'M-4.5-4.5h3v3h-3ZM1.5-4.5h3v3h-3ZM-1.5-1.5h3v3h-3Z');
      }
    }
    s += '</g>';
  });
  return s;
}
